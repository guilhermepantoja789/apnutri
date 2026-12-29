import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@apnutri/db";
import { getAuthenticatedApiUser } from "@/lib/session";
import { isSecretaryRole, isStaffRole } from "@/lib/admin-labels";
import { getClientIp, rateLimit } from "@/lib/rate-limit";
import {
  createLabExamOrderSchema,
  normalizeOrderItems,
  recordLabAuditLog,
} from "@/lib/lab-exams";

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

  if (!isStaff && requestedPatientId && requestedPatientId !== auth.user.id) {
    return NextResponse.json({ error: "Sem permissão" }, { status: 403 });
  }

  const targetPatientId = isStaff ? requestedPatientId : auth.user.id;
  if (!targetPatientId) {
    return NextResponse.json({ error: "Parâmetro patientId obrigatório" }, { status: 400 });
  }

  const orders = await prisma.labExamOrder.findMany({
    where: { patientId: targetPatientId },
    orderBy: [{ issuedAt: "desc" }, { createdAt: "desc" }],
    take: 40,
  });

  return NextResponse.json({
    orders: orders.map((order) => ({
      ...order,
      items: normalizeOrderItems(order.itemsJson),
    })),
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

  if (!(await rateLimit(`lab-orders:${auth.user.id}`, 25, 60))) {
    return NextResponse.json({ error: "Muitas requisições. Aguarde alguns instantes." }, { status: 429 });
  }

  const body = await req.json().catch(() => ({}));
  const parsed = createLabExamOrderSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message || "Dados inválidos para o pedido de exames" },
      { status: 400 },
    );
  }

  const patient = await prisma.user.findUnique({
    where: { id: parsed.data.patientId },
    select: { id: true, name: true },
  });
  if (!patient) {
    return NextResponse.json({ error: "Paciente não encontrado" }, { status: 404 });
  }

  const professionalName =
    parsed.data.professionalName?.trim() || auth.session.user.name || "Nutricionista";
  const professionalCrn = parsed.data.professionalCrn?.trim() || null;

  const order = await prisma.labExamOrder.create({
    data: {
      patientId: patient.id,
      authorId: auth.user.id,
      title: parsed.data.title,
      presetKey: parsed.data.presetKey || null,
      clinicalIndication: parsed.data.clinicalIndication || null,
      itemsJson: parsed.data.items,
      professionalName,
      professionalCrn,
    },
  });

  await recordLabAuditLog({
    userId: auth.user.id,
    actorRole: auth.user.role,
    ip: getClientIp(req),
    userAgent: req.headers.get("user-agent"),
    action: "lab_order.create",
    entity: "LabExamOrder",
    entityId: order.id,
    meta: {
      patientId: patient.id,
      presetKey: order.presetKey,
      itemsCount: parsed.data.items.length,
    },
  });

  return NextResponse.json(
    {
      order: {
        ...order,
        items: normalizeOrderItems(order.itemsJson),
      },
    },
    { status: 201 },
  );
}
