import { NextRequest, NextResponse } from "next/server";
import { PatientReminderKind, prisma } from "@apnutri/db";
import { getAuthenticatedApiUser } from "@/lib/session";
import { isSecretaryRole, isStaffRole } from "@/lib/admin-labels";
import { normalizeReminderTimes, UpdateReminderSchema } from "@/lib/behavioral-diary";

export async function PATCH(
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

  const { id } = await context.params;
  const existing = await prisma.patientReminder.findUnique({ where: { id } });
  if (!existing) {
    return NextResponse.json({ error: "Lembrete não encontrado" }, { status: 404 });
  }

  const staff = isStaffRole(auth.user.role);
  if (!staff && existing.patientId !== auth.user.id) {
    return NextResponse.json({ error: "Acesso negado" }, { status: 403 });
  }

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "JSON inválido" }, { status: 400 });
  }

  const parsed = UpdateReminderSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Dados inválidos", details: parsed.error.flatten() },
      { status: 400 },
    );
  }

  const d = parsed.data;
  const nextTimes = d.times !== undefined ? normalizeReminderTimes(d.times) : existing.times;
  const nextIntervalMin = d.intervalMin !== undefined ? d.intervalMin : existing.intervalMin;

  if (nextTimes.length === 0 && (nextIntervalMin == null || nextIntervalMin < 15)) {
    return NextResponse.json(
      { error: "Defina pelo menos um horário fixo (HH:mm) ou um intervalo em minutos." },
      { status: 400 },
    );
  }

  const reminder = await prisma.patientReminder.update({
    where: { id: existing.id },
    data: {
      ...(d.kind !== undefined ? { kind: d.kind as PatientReminderKind } : {}),
      ...(d.label !== undefined ? { label: d.label.trim() } : {}),
      ...(d.times !== undefined ? { times: nextTimes } : {}),
      ...(d.intervalMin !== undefined ? { intervalMin: d.intervalMin } : {}),
      ...(d.windowStart !== undefined ? { windowStart: d.windowStart } : {}),
      ...(d.windowEnd !== undefined ? { windowEnd: d.windowEnd } : {}),
      ...(d.quietStart !== undefined ? { quietStart: d.quietStart } : {}),
      ...(d.quietEnd !== undefined ? { quietEnd: d.quietEnd } : {}),
      ...(d.active !== undefined ? { active: d.active } : {}),
    },
  });

  return NextResponse.json({ reminder });
}

export async function DELETE(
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
  const existing = await prisma.patientReminder.findUnique({ where: { id } });
  if (!existing) {
    return NextResponse.json({ error: "Lembrete não encontrado" }, { status: 404 });
  }

  const staff = isStaffRole(auth.user.role);
  if (!staff && existing.patientId !== auth.user.id) {
    return NextResponse.json({ error: "Acesso negado" }, { status: 403 });
  }

  await prisma.patientReminder.delete({ where: { id: existing.id } });
  return NextResponse.json({ ok: true, id: existing.id });
}
