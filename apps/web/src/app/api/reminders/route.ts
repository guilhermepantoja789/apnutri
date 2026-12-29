import { NextRequest, NextResponse } from "next/server";
import { PatientReminderKind, prisma } from "@apnutri/db";
import { getAuthenticatedApiUser } from "@/lib/session";
import { isSecretaryRole, isStaffRole } from "@/lib/admin-labels";
import { CreateReminderSchema, normalizeReminderTimes } from "@/lib/behavioral-diary";

export async function GET(req: NextRequest) {
  const auth = await getAuthenticatedApiUser();
  if (!auth) {
    return NextResponse.json({ error: "Não autenticado" }, { status: 401 });
  }
  if (isSecretaryRole(auth.user.role)) {
    return NextResponse.json({ error: "Acesso restrito à equipe clínica" }, { status: 403 });
  }

  const staff = isStaffRole(auth.user.role);
  const requestedPatientId = req.nextUrl.searchParams.get("patientId")?.trim() || null;

  let targetPatientId = auth.user.id;
  if (requestedPatientId) {
    if (!staff && requestedPatientId !== auth.user.id) {
      return NextResponse.json({ error: "Acesso negado" }, { status: 403 });
    }
    targetPatientId = requestedPatientId;
  }

  const [reminders, user] = await Promise.all([
    prisma.patientReminder.findMany({
      where: { patientId: targetPatientId },
      orderBy: [{ active: "desc" }, { createdAt: "desc" }],
    }),
    prisma.user.findUnique({
      where: { id: targetPatientId },
      select: { timezone: true },
    }),
  ]);

  return NextResponse.json({
    reminders,
    timezone: user?.timezone || "America/Sao_Paulo",
  });
}

export async function POST(req: NextRequest) {
  const auth = await getAuthenticatedApiUser();
  if (!auth) {
    return NextResponse.json({ error: "Não autenticado" }, { status: 401 });
  }
  if (isSecretaryRole(auth.user.role)) {
    return NextResponse.json({ error: "Acesso restrito à equipe clínica" }, { status: 403 });
  }

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "JSON inválido" }, { status: 400 });
  }

  const parsed = CreateReminderSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Dados inválidos", details: parsed.error.flatten() },
      { status: 400 },
    );
  }

  const d = parsed.data;
  const staff = isStaffRole(auth.user.role);
  let targetPatientId = auth.user.id;

  if (d.patientId) {
    if (!staff && d.patientId !== auth.user.id) {
      return NextResponse.json({ error: "Acesso negado" }, { status: 403 });
    }
    targetPatientId = d.patientId;
  }

  if (staff && targetPatientId !== auth.user.id) {
    const patient = await prisma.user.findUnique({
      where: { id: targetPatientId },
      select: { id: true, deletedAt: true },
    });
    if (!patient || patient.deletedAt) {
      return NextResponse.json({ error: "Paciente não encontrado" }, { status: 404 });
    }
  }

  const times = normalizeReminderTimes(d.times);
  const intervalMin = d.intervalMin ?? null;

  if (times.length === 0 && intervalMin === null) {
    return NextResponse.json(
      { error: "Defina pelo menos um horário fixo (HH:mm) ou um intervalo em minutos." },
      { status: 400 },
    );
  }

  const reminder = await prisma.patientReminder.create({
    data: {
      patientId: targetPatientId,
      kind: d.kind as PatientReminderKind,
      label: d.label.trim(),
      times,
      intervalMin,
      windowStart: d.windowStart ?? null,
      windowEnd: d.windowEnd ?? null,
      quietStart: d.quietStart ?? null,
      quietEnd: d.quietEnd ?? null,
      active: d.active ?? true,
    },
  });

  return NextResponse.json({ reminder }, { status: 201 });
}
