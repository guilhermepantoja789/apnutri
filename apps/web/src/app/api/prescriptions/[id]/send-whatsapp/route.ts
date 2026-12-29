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
import { renderPrescriptionPdfBuffer } from "@/lib/prescription-pdf";
import { saveBufferUpload } from "@/lib/uploads";
import { sendPushToUser } from "@/lib/push";
import {
  PRESCRIPTION_UPLOAD_FOLDER,
  normalizeComposition,
  recordPrescriptionAuditLog,
} from "@/lib/prescriptions";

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
  const rx = await prisma.prescription.findUnique({
    where: { id },
    include: {
      items: {
        orderBy: { sortOrder: "asc" },
      },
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

  if (!rx || !rx.patient) {
    return NextResponse.json({ error: "Prescrição não encontrada" }, { status: 404 });
  }

  const settings = await getSettings();
  const pdfBuffer = await renderPrescriptionPdfBuffer({
    prescriptionId: rx.id,
    clinicName: settings.branding.clinicName,
    tagline: settings.branding.tagline,
    primaryColor: settings.branding.primaryColor,
    accentColor: settings.branding.accentColor,
    clinicAddress: settings.content.address,
    clinicCity: settings.content.city,
    clinicPhone: settings.content.whatsappDisplay,
    patientName: rx.patient.name,
    patientEmail: rx.patient.email,
    patientDateOfBirth: rx.patient.dateOfBirth,
    patientSex: rx.patient.profile?.biologicalSex || null,
    title: rx.title,
    validityDays: rx.validityDays,
    validUntil: rx.validUntil,
    durationLabel: rx.durationLabel,
    generalNotes: rx.generalNotes,
    items: rx.items.map((item) => ({
      id: item.id,
      type: item.type,
      name: item.name,
      composition: normalizeComposition(item.compositionJson),
      dose: item.dose,
      posology: item.posology,
      timingLabel: item.timingLabel,
      route: item.route,
      quantityLabel: item.quantityLabel,
      duration: item.duration,
      suggestedBrand: item.suggestedBrand,
      recommendationItemId: item.recommendationItemId,
      notes: item.notes,
      sortOrder: item.sortOrder,
    })),
    professionalName: rx.professionalName,
    professionalCrn: rx.professionalCrn,
    issuedAt: rx.issuedAt,
  });

  let whatsappSent = false;
  const wa = getConfigFromEnv();
  const appUrl = (process.env.APP_URL || "http://localhost:3000").replace(/\/$/, "");
  const safeFilename = `${rx.title.slice(0, 40)}.pdf`;

  if (wa && rx.patient.phone) {
    const caption = `Seu receituário nutricional "${rx.title}" também está disponível no portal (${appUrl}/conta/prescricoes).`;
    try {
      if ((wa.provider || "meta") === "meta") {
        const mediaId = await uploadMetaMedia(wa, pdfBuffer, "application/pdf", safeFilename);
        await sendDocumentByMediaId(wa, rx.patient.phone, mediaId, safeFilename, caption);
      } else {
        const filePath = await saveBufferUpload(pdfBuffer, "pdf", PRESCRIPTION_UPLOAD_FOLDER);
        const relativePath = filePath.replace(/^\/api\/files\//, "");
        const token = signFileAccessToken(relativePath, 300);
        await sendDocumentByLink(
          wa,
          rx.patient.phone,
          `${appUrl}${filePath}?token=${encodeURIComponent(token)}`,
          safeFilename,
          caption,
        );
      }
      whatsappSent = true;
    } catch (err) {
      console.error("[prescriptions/send-whatsapp] falha ao enviar PDF, tentando texto:", err);
      await sendText(
        wa,
        rx.patient.phone,
        `Seu receituário nutricional "${rx.title}" foi emitido! Baixe o PDF no app: ${appUrl}/conta/prescricoes`,
      ).catch((textErr) => {
        console.error("[prescriptions/send-whatsapp] falha ao enviar texto de fallback:", textErr);
      });
    }
  }

  const now = new Date();
  await prisma.prescription.update({
    where: { id: rx.id },
    data: { sentWhatsappAt: now },
  });

  await sendPushToUser(
    rx.patient.id,
    "Novo receituário nutricional",
    `"${rx.title}" está disponível com posologia e PDF no seu portal.`,
    "/conta/prescricoes",
  );

  await recordPrescriptionAuditLog({
    userId: auth.user.id,
    actorRole: auth.user.role,
    ip: getClientIp(req),
    userAgent: req.headers.get("user-agent"),
    action: "prescription.send_whatsapp",
    entity: "Prescription",
    entityId: rx.id,
    meta: {
      patientId: rx.patient.id,
      whatsappSent,
    },
  });

  return NextResponse.json({
    ok: true,
    whatsappSent,
    sentWhatsappAt: now.toISOString(),
  });
}
