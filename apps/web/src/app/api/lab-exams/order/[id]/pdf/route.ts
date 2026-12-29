import { createReadStream } from "fs";
import { Readable } from "stream";
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@apnutri/db";
import { getAuthenticatedApiUser } from "@/lib/session";
import { isSecretaryRole } from "@/lib/rbac";
import { getSettings } from "@/lib/settings";
import { getClientIp, rateLimit } from "@/lib/rate-limit";
import { getOrRenderLabOrderPdf } from "@/lib/lab-exam-order-pdf";
import {
  canAccessLabExamOrder,
  normalizeOrderItems,
  recordLabAuditLog,
} from "@/lib/lab-exams";

export async function GET(
  req: NextRequest,
  context: { params: Promise<{ id: string }> },
) {
  const auth = await getAuthenticatedApiUser();
  if (!auth) {
    return NextResponse.json({ error: "Não autenticado" }, { status: 401 });
  }
  if (isSecretaryRole(auth.user.role)) {
    return NextResponse.json({ error: "Acesso restrito à equipe clínica" }, { status: 403 });
  }

  if (!(await rateLimit(`pdf:${auth.user.id}`, 20, 60))) {
    return NextResponse.json(
      { error: "Muitas gerações de PDF. Aguarde alguns segundos." },
      { status: 429 },
    );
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
          dateOfBirth: true,
          profile: { select: { biologicalSex: true } },
        },
      },
    },
  });

  if (!order) {
    return NextResponse.json({ error: "Pedido de exames não encontrado" }, { status: 404 });
  }

  if (!canAccessLabExamOrder(auth.user, order)) {
    return NextResponse.json({ error: "Sem permissão" }, { status: 403 });
  }

  const settings = await getSettings();
  const items = normalizeOrderItems(order.itemsJson);

  const cachedPdf = await getOrRenderLabOrderPdf({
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

  await recordLabAuditLog({
    userId: auth.user.id,
    actorRole: auth.user.role,
    ip: getClientIp(req),
    userAgent: req.headers.get("user-agent"),
    action: "lab_order.pdf_download",
    entity: "LabExamOrder",
    entityId: order.id,
    meta: { patientId: order.patientId },
  });

  const safeSlug =
    order.title
      .toLowerCase()
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 44) || "pedido-exames";

  const forceDownload = req.nextUrl.searchParams.get("download") === "1";
  const disposition = forceDownload ? "attachment" : "inline";
  const stream = Readable.toWeb(createReadStream(cachedPdf.filePath)) as unknown as ReadableStream<Uint8Array>;

  return new NextResponse(stream, {
    status: 200,
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `${disposition}; filename="${safeSlug}.pdf"`,
      "Content-Length": String(cachedPdf.size),
      "X-Content-Type-Options": "nosniff",
      "Cache-Control": "private, no-store",
      ETag: cachedPdf.etag,
      "X-Pdf-Cache": cachedPdf.fromCache ? "HIT" : "MISS",
    },
  });
}
