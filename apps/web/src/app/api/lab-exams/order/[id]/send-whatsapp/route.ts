import { NextRequest, NextResponse } from "next/server";
import { prisma, signFileAccessToken } from "@apnutri/db";
import {
  getConfigFromEnv,
  sendDocumentByLink,
  sendDocumentByMediaId,
  sendText,
  uploadMetaMedia,
} from "@apnutri/whatsapp";
import { getAuthenticatedApiUser } from "@/lib/session";
import { isStaffRole } from "@/lib/admin-labels";
import { getSettings } from "@/lib/settings";
import { getClientIp } from "@/lib/rate-limit";
import { renderLabExamOrderPdfBuffer } from "@/lib/lab-exam-order-pdf";
import { saveBufferUpload } from "@/lib/uploads";
import { sendPushToUser } from "@/lib/push";
import {
  LAB_EXAM_UPLOAD_FOLDER,
  normalizeOrderItems,
  recordLabAuditLog,
} from "@/lib/lab-exams";

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ id: string }> },
) {
  const auth = await getAuthenticatedApiUser();
  if (!auth) {
    return NextResponse.json({ error: "Não autenticado" }, { status: 401 });
  }
  if (!isStaffRole(auth.user.role)) {
    return NextResponse.json({ error: "Acesso restrito à equipe clínica" }, { status: 403 });
  }

  const { id } = await context.params;
  const order = await prisma.labExamOrder.findUnique({
    where: { id },
    include: {
      patient: {
        select: {
          id: true,
          name: true,
          email: true,
          phone: true,
          dateOfBirth: true,
          profile: { select: { biologicalSex: true } },
        },
      },
    },
  });

  if (!order || !order.patient) {
    return NextResponse.json({ error: "Pedido de exames não encontrado" }, { status: 404 });
  }

  const settings = await getSettings();
  const items = normalizeOrderItems(order.itemsJson);
  const pdfBuffer = await renderLabExamOrderPdfBuffer({
    orderId: order.id,
    clinicName: settings.branding.clinicName,
    tagline: settings.branding.tagline,
    primaryColor: settings.branding.primaryColor,
    accentColor: settings.branding.accentColor,
    clinicAddress: settings.content.address,
    clinicCity: settings.content.city,
    clinicPhone: settings.content.whatsappDisplay,
    patientName: order.patient.name,
    patientEmail: order.patient.email,
    patientDateOfBirth: order.patient.dateOfBirth,
    patientSex: order.patient.profile?.biologicalSex || null,
    title: order.title,
    clinicalIndication: order.clinicalIndication,
    items,
    professionalName: order.professionalName,
    professionalCrn: order.professionalCrn,
    issuedAt: order.issuedAt,
  });

  let whatsappSent = false;
  const wa = getConfigFromEnv();
  const appUrl = (process.env.APP_URL || "http://localhost:3000").replace(/\/$/, "");
  const safeFilename = `${order.title.slice(0, 40)}.pdf`;

  if (wa && order.patient.phone) {
    const caption = `Seu pedido de exames "${order.title}" também está disponível no portal (${appUrl}/conta/exames).`;
    try {
      if ((wa.provider || "meta") === "meta") {
        const mediaId = await uploadMetaMedia(wa, pdfBuffer, "application/pdf", safeFilename);
        await sendDocumentByMediaId(wa, order.patient.phone, mediaId, safeFilename, caption);
      } else {
        const filePath = await saveBufferUpload(pdfBuffer, "pdf", LAB_EXAM_UPLOAD_FOLDER);
        const relativePath = filePath.replace(/^\/api\/files\//, "");
        const token = signFileAccessToken(relativePath, 300);
        await sendDocumentByLink(
          wa,
          order.patient.phone,
          `${appUrl}${filePath}?token=${encodeURIComponent(token)}`,
          safeFilename,
          caption,
        );
      }
      whatsappSent = true;
    } catch (err) {
      console.error("[lab-exams/send-whatsapp] falha ao enviar PDF, tentando texto:", err);
      await sendText(
        wa,
        order.patient.phone,
        `Seu pedido de exames "${order.title}" foi emitido! Baixe o PDF no app: ${appUrl}/conta/exames`,
      ).catch((textErr) => {
        console.error("[lab-exams/send-whatsapp] falha ao enviar texto de fallback:", textErr);
      });
    }
  }

  const now = new Date();
  await prisma.labExamOrder.update({
    where: { id: order.id },
    data: { sentWhatsappAt: now },
  });

  await sendPushToUser(
    order.patient.id,
    "Novo pedido de exames",
    `"${order.title}" está disponível em PDF no seu portal.`,
    "/conta/exames",
  );

  await recordLabAuditLog({
    userId: auth.user.id,
    actorRole: auth.user.role,
    ip: getClientIp(req),
    userAgent: req.headers.get("user-agent"),
    action: "lab_order.send_whatsapp",
    entity: "LabExamOrder",
    entityId: order.id,
    meta: {
      patientId: order.patient.id,
      whatsappSent,
    },
  });

  return NextResponse.json({
    ok: true,
    whatsappSent,
    sentWhatsappAt: now.toISOString(),
  });
}
