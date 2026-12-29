import { NextRequest, NextResponse } from "next/server";
import { computeGoalStreak, getLocalDateParts, prisma } from "@apnutri/db";
import { getAuthenticatedApiUser } from "@/lib/session";
import { isSecretaryRole, isStaffRole } from "@/lib/admin-labels";
import { HabitCheckInSchema } from "@/lib/behavioral-diary";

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

  const parsed = HabitCheckInSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Dados inválidos", details: parsed.error.flatten() },
      { status: 400 },
    );
  }

  const { goalId, date, completed, value, note } = parsed.data;
  const goal = await prisma.goal.findUnique({
    where: { id: goalId },
    include: {
      patient: { select: { id: true, timezone: true, deletedAt: true } },
    },
  });

  if (!goal || goal.patient.deletedAt) {
    return NextResponse.json({ error: "Meta não encontrada" }, { status: 404 });
  }

  const staff = isStaffRole(auth.user.role);
  if (!staff && goal.patientId !== auth.user.id) {
    return NextResponse.json({ error: "Acesso negado" }, { status: 403 });
  }

  const todayYmd = getLocalDateParts(new Date(), goal.patient.timezone).ymd;
  const targetDate = date || todayYmd;

  const existing = await prisma.goalCheckIn.findUnique({
    where: {
      goalId_date: {
        goalId: goal.id,
        date: targetDate,
      },
    },
  });

  const nextCompleted = completed !== undefined ? completed : !(existing?.completed ?? false);

  const checkIn = await prisma.goalCheckIn.upsert({
    where: {
      goalId_date: {
        goalId: goal.id,
        date: targetDate,
      },
    },
    create: {
      goalId: goal.id,
      patientId: goal.patientId,
      date: targetDate,
      completed: nextCompleted,
      value: value ?? null,
      note: note ?? null,
    },
    update: {
      completed: nextCompleted,
      ...(value !== undefined ? { value } : {}),
      ...(note !== undefined ? { note } : {}),
    },
  });

  const completedRows = await prisma.goalCheckIn.findMany({
    where: { goalId: goal.id, completed: true },
    select: { date: true },
    orderBy: { date: "desc" },
    take: 365,
  });

  const streak = computeGoalStreak(
    completedRows.map((r) => r.date),
    todayYmd,
  );

  return NextResponse.json({
    checkIn,
    streak,
    date: targetDate,
    todayYmd,
  });
}
