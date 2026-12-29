import { NextRequest, NextResponse } from "next/server";
import { Prisma, prisma } from "@apnutri/db";
import { getAuthenticatedApiUser } from "@/lib/session";
import { isSecretaryRole, isStaffRole } from "@/lib/admin-labels";
import { getClientIp } from "@/lib/rate-limit";
import {
  computeValidUntilDate,
  createPrescriptionSchema,
  normalizeComposition,
  recordPrescriptionAuditLog,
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

export async function GET(req: NextRequest) {
  const auth = await getAuthenticatedApiUser();
  if (!auth) {
    return NextResponse.json({ error: "Não autenticado" }, { status: 401 });
  }
  if (isSecretaryRole(auth.user.role)) {
    return NextResponse.json({ error: "Acesso restrito à equipe clínica" }, { status: 403 });
  }

  const isStaff = isStaffRole(auth.user.role);
  const requestedPatientId = req.nextUrl.searchParams.get("patientId")?.trim() || null;
  const activeOnly = req.nextUrl.searchParams.get("activeOnly") === "1";

  if (!isStaff && requestedPatientId && requestedPatientId !== auth.user.id) {
    return NextResponse.json({ error: "Sem permissão" }, { status: 403 });
  }

  const targetPatientId = isStaff ? requestedPatientId : auth.user.id;
  const where: Prisma.PrescriptionWhereInput = {
    ...(targetPatientId ? { patientId: targetPatientId } : {}),
    ...(activeOnly ? { isActive: true } : {}),
  };

  const prescriptions = await prisma.prescription.findMany({
    where,
    include: {
      items: {
        orderBy: { sortOrder: "asc" },
      },
    },
    orderBy: [{ isActive: "desc" }, { issuedAt: "desc" }, { createdAt: "desc" }],
    take: 60,
  });

  return NextResponse.json({
    prescriptions: prescriptions.map(serializePrescription),
  });
}

export async function POST(req: NextRequest) {
  const auth = await getAuthenticatedApiUser();
  if (!auth) {
    return NextResponse.json({ error: "Não autenticado" }, { status: 401 });
  }
  if (!isStaffRole(auth.user.role)) {
    return NextResponse.json({ error: "Acesso restrito à equipe clínica" }, { status: 403 });
  }

  const body = await req.json().catch(() => null);
  const parsed = createPrescriptionSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message || "Dados inválidos" },
      { status: 400 },
    );
  }

  const data = parsed.data;
  const patient = await prisma.user.findUnique({
    where: { id: data.patientId },
    select: { id: true },
  });
  if (!patient) {
    return NextResponse.json({ error: "Paciente não encontrado" }, { status: 404 });
  }

  const issuedAt = new Date();
  const validUntil = computeValidUntilDate(issuedAt, data.validityDays, data.validUntil);

  const created = await prisma.prescription.create({
    data: {
      patientId: data.patientId,
      authorId: auth.user.id,
      appointmentId: data.appointmentId?.trim() || null,
      title: data.title,
      validityDays: data.validityDays ?? null,
      validUntil,
      durationLabel: data.durationLabel?.trim() || null,
      generalNotes: data.generalNotes?.trim() || null,
      professionalName: data.professionalName?.trim() || auth.session.user.name || null,
      professionalCrn: data.professionalCrn?.trim() || null,
      isActive: data.isActive ?? true,
      issuedAt,
      items: {
        create: data.items.map((item, idx) => ({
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
      },
    },
    include: {
      items: {
        orderBy: { sortOrder: "asc" },
      },
    },
  });

  await recordPrescriptionAuditLog({
    userId: auth.user.id,
    actorRole: auth.user.role,
    ip: getClientIp(req),
    userAgent: req.headers.get("user-agent"),
    action: "prescription.create",
    entity: "Prescription",
    entityId: created.id,
    meta: {
      patientId: created.patientId,
      itemCount: created.items.length,
      title: created.title,
    },
  });

  return NextResponse.json({ prescription: serializePrescription(created) }, { status: 201 });
}
