import { NextRequest, NextResponse } from "next/server";
import { Prisma, prisma } from "@apnutri/db";
import { getAuthenticatedApiUser } from "@/lib/session";
import { isSecretaryRole, isStaffRole } from "@/lib/admin-labels";
import { getClientIp } from "@/lib/rate-limit";
import {
  canAccessPrescription,
  computeValidUntilDate,
  normalizeComposition,
  recordPrescriptionAuditLog,
  updatePrescriptionSchema,
} from "@/lib/prescriptions";

function serializePrescription(rx: {
  id: string;
  patientId: string;
  authorId: string;
  appointmentId: string | null;
  title: string;
  validityDays: number | null;
  validUntil: Date | null;
  durationLabel: string | null;
  generalNotes: string | null;
  professionalName: string | null;
  professionalCrn: string | null;
  isActive: boolean;
  issuedAt: Date;
  sentWhatsappAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
  items: Array<{
    id: string;
    type: "SUPPLEMENT" | "COMPOUNDED" | "PHYTOTHERAPIC" | "OTHER";
    name: string;
    compositionJson: unknown;
    dose: string | null;
    posology: string;
    timingLabel: string | null;
    route: string | null;
    quantityLabel: string | null;
    duration: string | null;
    suggestedBrand: string | null;
    recommendationItemId: string | null;
    notes: string | null;
    sortOrder: number;
  }>;
}) {
  return {
    id: rx.id,
    patientId: rx.patientId,
    authorId: rx.authorId,
    appointmentId: rx.appointmentId,
    title: rx.title,
    validityDays: rx.validityDays,
    validUntil: rx.validUntil ? rx.validUntil.toISOString() : null,
    validUntilLabel: rx.validUntil ? rx.validUntil.toLocaleDateString("pt-BR") : null,
    durationLabel: rx.durationLabel,
    generalNotes: rx.generalNotes,
    professionalName: rx.professionalName,
    professionalCrn: rx.professionalCrn,
    isActive: rx.isActive,
    issuedAt: rx.issuedAt.toISOString(),
    issuedAtLabel: rx.issuedAt.toLocaleDateString("pt-BR"),
    sentWhatsappAt: rx.sentWhatsappAt ? rx.sentWhatsappAt.toISOString() : null,
    sentWhatsappAtLabel: rx.sentWhatsappAt ? rx.sentWhatsappAt.toLocaleDateString("pt-BR") : null,
    createdAt: rx.createdAt.toISOString(),
    updatedAt: rx.updatedAt.toISOString(),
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
  };
}

export async function GET(
  _req: NextRequest,
  context: { params: Promise<{ id: string }> },
) {
  const auth = await getAuthenticatedApiUser();
  if (!auth) {
    return NextResponse.json({ error: "Não autenticado" }, { status: 401 });
  }
  if (isSecretaryRole(auth.user.role)) {
    return NextResponse.json({ error: "Acesso restrito à equipe clínica" }, { status: 403 });
  }

  const { id } = await context.params;
  const rx = await prisma.prescription.findUnique({
    where: { id },
    include: {
      items: {
        orderBy: { sortOrder: "asc" },
      },
    },
  });

  if (!rx) {
    return NextResponse.json({ error: "Prescrição não encontrada" }, { status: 404 });
  }
  if (!canAccessPrescription(auth.user, rx)) {
    return NextResponse.json({ error: "Sem permissão" }, { status: 403 });
  }

  return NextResponse.json({ prescription: serializePrescription(rx) });
}

export async function PATCH(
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
  const existing = await prisma.prescription.findUnique({
    where: { id },
    select: { id: true, patientId: true, issuedAt: true, validityDays: true },
  });
  if (!existing) {
    return NextResponse.json({ error: "Prescrição não encontrada" }, { status: 404 });
  }

  const body = await req.json().catch(() => null);
  const parsed = updatePrescriptionSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message || "Dados inválidos" },
      { status: 400 },
    );
  }

  const data = parsed.data;
  const updateData: Prisma.PrescriptionUncheckedUpdateInput = {};
  if (data.title !== undefined) updateData.title = data.title;
  if (data.appointmentId !== undefined) updateData.appointmentId = data.appointmentId?.trim() || null;
  if (data.durationLabel !== undefined) updateData.durationLabel = data.durationLabel?.trim() || null;
  if (data.generalNotes !== undefined) updateData.generalNotes = data.generalNotes?.trim() || null;
  if (data.professionalName !== undefined) {
    updateData.professionalName = data.professionalName?.trim() || null;
  }
  if (data.professionalCrn !== undefined) {
    updateData.professionalCrn = data.professionalCrn?.trim() || null;
  }
  if (data.isActive !== undefined) updateData.isActive = data.isActive;
  if (data.validityDays !== undefined || data.validUntil !== undefined) {
    const nextValidityDays = data.validityDays !== undefined ? data.validityDays : existing.validityDays;
    updateData.validityDays = nextValidityDays ?? null;
    updateData.validUntil = computeValidUntilDate(
      existing.issuedAt,
      nextValidityDays,
      data.validUntil,
    );
  }

  const updated = await prisma.$transaction(async (tx) => {
    if (data.items) {
      await tx.prescriptionItem.deleteMany({ where: { prescriptionId: id } });
      await tx.prescriptionItem.createMany({
        data: data.items.map((item, idx) => ({
          prescriptionId: id,
          type: item.type,
          name: item.name,
          compositionJson:
            item.type === "COMPOUNDED" && item.composition
              ? (item.composition as unknown as Prisma.InputJsonValue)
              : Prisma.JsonNull,
          dose: item.dose?.trim() || null,
          posology: item.posology,
          timingLabel: item.timingLabel?.trim() || null,
          route: item.route?.trim() || "Oral",
          quantityLabel: item.quantityLabel?.trim() || null,
          duration: item.duration?.trim() || null,
          suggestedBrand: item.suggestedBrand?.trim() || null,
          recommendationItemId: item.recommendationItemId?.trim() || null,
          notes: item.notes?.trim() || null,
          sortOrder: item.sortOrder ?? idx,
        })),
      });
    }

    return tx.prescription.update({
      where: { id },
      data: updateData,
      include: {
        items: {
          orderBy: { sortOrder: "asc" },
        },
      },
    });
  });

  await recordPrescriptionAuditLog({
    userId: auth.user.id,
    actorRole: auth.user.role,
    ip: getClientIp(req),
    userAgent: req.headers.get("user-agent"),
    action: "prescription.update",
    entity: "Prescription",
    entityId: updated.id,
    meta: {
      patientId: updated.patientId,
      isActive: updated.isActive,
      itemsReplaced: Boolean(data.items),
    },
  });

  return NextResponse.json({ prescription: serializePrescription(updated) });
}

export async function DELETE(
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
  const existing = await prisma.prescription.findUnique({
    where: { id },
    select: { id: true, patientId: true, title: true },
  });
  if (!existing) {
    return NextResponse.json({ error: "Prescrição não encontrada" }, { status: 404 });
  }

  await prisma.prescription.delete({ where: { id } });

  await recordPrescriptionAuditLog({
    userId: auth.user.id,
    actorRole: auth.user.role,
    ip: getClientIp(req),
    userAgent: req.headers.get("user-agent"),
    action: "prescription.delete",
    entity: "Prescription",
    entityId: existing.id,
    meta: {
      patientId: existing.patientId,
      title: existing.title,
    },
  });

  return NextResponse.json({ ok: true });
}
