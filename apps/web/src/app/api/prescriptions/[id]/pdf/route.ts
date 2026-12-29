import { createReadStream } from "fs";
import { Readable } from "stream";
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@apnutri/db";
import { getAuthenticatedApiUser } from "@/lib/session";
import { isSecretaryRole } from "@/lib/rbac";
import { getSettings } from "@/lib/settings";
import { getClientIp, rateLimit } from "@/lib/rate-limit";
import { getOrRenderPrescriptionPdf } from "@/lib/prescription-pdf";
import {
  canAccessPrescription,
  normalizeComposition,
  recordPrescriptionAuditLog,
} from "@/lib/prescriptions";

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
          dateOfBirth: true,
          profile: { select: { biologicalSex: true } },
        },
      },
    },
  });

  if (!rx) {
    return NextResponse.json({ error: "Prescrição não encontrada" }, { status: 404 });
  }

  if (!canAccessPrescription(auth.user, rx)) {
    return NextResponse.json({ error: "Sem permissão" }, { status: 403 });
  }

  const settings = await getSettings();

  const cachedPdf = await getOrRenderPrescriptionPdf({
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

  await recordPrescriptionAuditLog({
    userId: auth.user.id,
    actorRole: auth.user.role,
    ip: getClientIp(req),
    userAgent: req.headers.get("user-agent"),
    action: "prescription.pdf_download",
    entity: "Prescription",
    entityId: rx.id,
    meta: { patientId: rx.patientId },
  });

  const safeSlug =
    rx.title
      .toLowerCase()
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 44) || "receituario";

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
