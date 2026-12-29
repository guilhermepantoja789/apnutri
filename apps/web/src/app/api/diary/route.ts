import { NextRequest, NextResponse } from "next/server";
import { getAuthenticatedApiUser } from "@/lib/session";
import { isSecretaryRole } from "@/lib/rbac";
import { learnFromUserDiaryFeedback } from "@/lib/ai-food-evolution";
import { getPlateAiQuotaStatus } from "@/lib/ai-plate-quota";
import { deletePatientFoodLogs } from "@/lib/diary-deletion";
import { FoodLogAdherence, FoodLogMood, FoodLogSource, prisma } from "@apnutri/db";
import { nutrientsForGrams } from "@apnutri/nutrition";
import { BehavioralDiaryFieldsSchema, normalizeSymptoms } from "@/lib/behavioral-diary";
import { z } from "zod";

const UpdateLogSchema = z.object({
  id: z.string().min(1),
  mealName: z.string().min(1).max(80).optional(),
  foodId: z.string().optional().nullable(),
  measureId: z.string().optional().nullable(),
  customLabel: z.string().max(120).optional().nullable(),
  quantity: z.number().positive().max(100).optional(),
  grams: z.number().positive().max(3000).optional(),
  energyKcal: z.number().min(0).max(5000).optional(),
  proteinG: z.number().min(0).max(500).optional(),
  carbsG: z.number().min(0).max(500).optional(),
  fatG: z.number().min(0).max(500).optional(),
  fiberG: z.number().min(0).max(200).optional(),
  confirmed: z.boolean().optional(),
  notes: z.string().max(300).optional().nullable(),
}).merge(BehavioralDiaryFieldsSchema);

const LogSchema = z.object({
  type: z.enum(["food", "hydration"]).default("food"),
  mealName: z.string().optional(),
  foodId: z.string().optional().nullable(),
  measureId: z.string().optional().nullable(),
  customLabel: z.string().optional().nullable(),
  quantity: z.number().positive().default(1),
  grams: z.number().positive().default(100),
  source: z.nativeEnum(FoodLogSource).default(FoodLogSource.SEARCH),
  notes: z.string().optional().nullable(),
  amountMl: z.number().int().positive().max(3000).optional(),
  loggedAt: z.string().optional(),
}).merge(BehavioralDiaryFieldsSchema);

export async function GET(req: NextRequest) {
  const auth = await getAuthenticatedApiUser();
  if (!auth) return NextResponse.json({ error: "Não autenticado" }, { status: 401 });
  if (isSecretaryRole(auth.user.role)) {
    return NextResponse.json({ error: "Acesso restrito à equipe clínica" }, { status: 403 });
  }

  const dateParam = req.nextUrl.searchParams.get("date");
  const base = dateParam ? new Date(`${dateParam}T00:00:00`) : new Date();
  const start = new Date(base);
  start.setHours(0, 0, 0, 0);
  const end = new Date(start.getTime() + 86400_000);

  const [entries, hydrations, aiQuota] = await Promise.all([
    prisma.foodLogEntry.findMany({
      where: { patientId: auth.user.id, loggedAt: { gte: start, lt: end } },
      include: { food: true, measure: true },
      orderBy: { loggedAt: "asc" },
    }),
    prisma.hydrationLog.findMany({
      where: { patientId: auth.user.id, loggedAt: { gte: start, lt: end } },
      orderBy: { loggedAt: "asc" },
    }),
    getPlateAiQuotaStatus(auth.user.id).catch(() => null),
  ]);

  const waterMl = hydrations.reduce((acc, h) => acc + h.amountMl, 0);
  return NextResponse.json({ entries, hydrations, waterMl, aiQuota });
}

export async function POST(req: NextRequest) {
  const auth = await getAuthenticatedApiUser();
  if (!auth) return NextResponse.json({ error: "Não autenticado" }, { status: 401 });
  if (isSecretaryRole(auth.user.role)) {
    return NextResponse.json({ error: "Acesso restrito à equipe clínica" }, { status: 403 });
  }

  const parsed = LogSchema.safeParse(await req.json());
  if (!parsed.success) {
    return NextResponse.json({ error: "Dados inválidos", details: parsed.error.flatten() }, { status: 400 });
  }

  const d = parsed.data;
  const loggedAt = d.loggedAt ? new Date(d.loggedAt) : new Date();

  if (d.type === "hydration") {
    const log = await prisma.hydrationLog.create({
      data: { patientId: auth.user.id, amountMl: d.amountMl || 250, loggedAt },
    });
    return NextResponse.json({ hydration: log }, { status: 201 });
  }

  let energyKcal = 0;
  let proteinG = 0;
  let carbsG = 0;
  let fatG = 0;
  let fiberG = 0;
  let grams = d.grams;

  if (d.foodId) {
    const food = await prisma.food.findUnique({ where: { id: d.foodId }, include: { measures: true } });
    if (food) {
      if (d.measureId) {
        const m = food.measures.find((x) => x.id === d.measureId);
        if (m) grams = Math.round(m.grams * d.quantity * 10) / 10;
      }
      const calc = nutrientsForGrams(food, grams);
      energyKcal = calc.energyKcal;
      proteinG = calc.proteinG;
      carbsG = calc.carbsG;
      fatG = calc.fatG;
      fiberG = calc.fiberG;
    }
  }

  const entry = await prisma.foodLogEntry.create({
    data: {
      patientId: auth.user.id,
      loggedAt,
      mealName: d.mealName || "Refeição",
      foodId: d.foodId || null,
      measureId: d.measureId || null,
      customLabel: d.customLabel || null,
      quantity: d.quantity,
      grams,
      energyKcal,
      proteinG,
      carbsG,
      fatG,
      fiberG,
      source: d.source,
      confirmed: true,
      notes: d.notes || null,
      hungerBefore: d.hungerBefore ?? null,
      satietyAfter: d.satietyAfter ?? null,
      mood: (d.mood as FoodLogMood | null | undefined) ?? null,
      symptoms: normalizeSymptoms(d.symptoms),
      adherence: (d.adherence as FoodLogAdherence | null | undefined) ?? null,
    },
    include: { food: true, measure: true },
  });

  return NextResponse.json({ entry }, { status: 201 });
}

export async function PATCH(req: NextRequest) {
  const auth = await getAuthenticatedApiUser();
  if (!auth) return NextResponse.json({ error: "Não autenticado" }, { status: 401 });
  if (isSecretaryRole(auth.user.role)) {
    return NextResponse.json({ error: "Acesso restrito à equipe clínica" }, { status: 403 });
  }

  const parsed = UpdateLogSchema.safeParse(await req.json());
  if (!parsed.success) {
    return NextResponse.json({ error: "Dados inválidos", details: parsed.error.flatten() }, { status: 400 });
  }

  const d = parsed.data;
  const existing = await prisma.foodLogEntry.findFirst({
    where: { id: d.id, patientId: auth.user.id },
    include: { food: { include: { measures: true } }, measure: true },
  });
  if (!existing) {
    return NextResponse.json({ error: "Registro não encontrado" }, { status: 404 });
  }

  const previousFoodId = existing.foodId;
  const previousLabel = existing.customLabel || existing.food?.name || null;

  let nextFoodId = d.foodId !== undefined ? d.foodId : existing.foodId;
  let nextMeasureId = d.measureId !== undefined ? d.measureId : existing.measureId;
  const nextQuantity = d.quantity ?? existing.quantity;
  let nextGrams = d.grams ?? existing.grams;
  let nextCustomLabel = d.customLabel !== undefined ? d.customLabel : existing.customLabel;

  let energyKcal = existing.energyKcal;
  let proteinG = existing.proteinG;
  let carbsG = existing.carbsG;
  let fatG = existing.fatG;
  let fiberG = existing.fiberG;

  const hasManualMacros =
    d.energyKcal !== undefined ||
    d.proteinG !== undefined ||
    d.carbsG !== undefined ||
    d.fatG !== undefined ||
    d.fiberG !== undefined;

  if (d.foodId && d.foodId !== existing.foodId) {
    const newFood = await prisma.food.findUnique({
      where: { id: d.foodId },
      include: { measures: true },
    });
    if (!newFood) {
      return NextResponse.json({ error: "Alimento selecionado não encontrado" }, { status: 404 });
    }
    nextFoodId = newFood.id;
    nextCustomLabel = null;
    if (d.measureId) {
      const m = newFood.measures.find((x) => x.id === d.measureId);
      if (m) nextGrams = Math.round(m.grams * nextQuantity * 10) / 10;
    } else if (d.grams === undefined) {
      nextMeasureId = null;
    }
    const calc = nutrientsForGrams(newFood, nextGrams);
    energyKcal = calc.energyKcal;
    proteinG = calc.proteinG;
    carbsG = calc.carbsG;
    fatG = calc.fatG;
    fiberG = calc.fiberG;
  } else if (hasManualMacros) {
    energyKcal = d.energyKcal ?? existing.energyKcal;
    proteinG = d.proteinG ?? existing.proteinG;
    carbsG = d.carbsG ?? existing.carbsG;
    fatG = d.fatG ?? existing.fatG;
    fiberG = d.fiberG ?? existing.fiberG;
  } else if (d.grams !== undefined && d.grams !== existing.grams) {
    if (existing.food) {
      const calc = nutrientsForGrams(existing.food, nextGrams);
      energyKcal = calc.energyKcal;
      proteinG = calc.proteinG;
      carbsG = calc.carbsG;
      fatG = calc.fatG;
      fiberG = calc.fiberG;
    } else if (existing.grams > 0) {
      const ratio = nextGrams / existing.grams;
      const r1 = (v: number) => Math.round(v * ratio * 10) / 10;
      energyKcal = r1(existing.energyKcal);
      proteinG = r1(existing.proteinG);
      carbsG = r1(existing.carbsG);
      fatG = r1(existing.fatG);
      fiberG = r1(existing.fiberG);
    }
  }

  const updated = await prisma.foodLogEntry.update({
    where: { id: existing.id },
    data: {
      ...(d.mealName !== undefined ? { mealName: d.mealName.trim() } : {}),
      foodId: nextFoodId,
      measureId: nextMeasureId,
      customLabel: nextCustomLabel,
      quantity: nextQuantity,
      grams: nextGrams,
      energyKcal,
      proteinG,
      carbsG,
      fatG,
      fiberG,
      confirmed: d.confirmed ?? true,
      ...(d.notes !== undefined ? { notes: d.notes } : {}),
      ...(d.hungerBefore !== undefined ? { hungerBefore: d.hungerBefore } : {}),
      ...(d.satietyAfter !== undefined ? { satietyAfter: d.satietyAfter } : {}),
      ...(d.mood !== undefined ? { mood: d.mood as FoodLogMood | null } : {}),
      ...(d.symptoms !== undefined ? { symptoms: normalizeSymptoms(d.symptoms) } : {}),
      ...(d.adherence !== undefined ? { adherence: d.adherence as FoodLogAdherence | null } : {}),
    },
    include: { food: true, measure: true },
  });

  const feedback = await learnFromUserDiaryFeedback({
    previousFoodId,
    previousLabel,
    nextFoodId,
    grams: nextGrams,
    energyKcal: hasManualMacros ? energyKcal : undefined,
    proteinG: hasManualMacros ? proteinG : undefined,
    carbsG: hasManualMacros ? carbsG : undefined,
    fatG: hasManualMacros ? fatG : undefined,
    fiberG: hasManualMacros ? fiberG : undefined,
  }).catch(() => ({ aliasLearned: false, catalogRefined: false }));

  return NextResponse.json({ entry: updated, feedback });
}

export async function DELETE(req: NextRequest) {
  const auth = await getAuthenticatedApiUser();
  if (!auth) return NextResponse.json({ error: "Não autenticado" }, { status: 401 });
  if (isSecretaryRole(auth.user.role)) {
    return NextResponse.json({ error: "Acesso restrito à equipe clínica" }, { status: 403 });
  }

  const params = req.nextUrl.searchParams;
  let body: Partial<{
    id: string;
    ids: string[];
    photoPath: string;
    mealName: string;
    date: string;
    type: string;
  }> = {};

  if (req.headers.get("content-type")?.includes("application/json")) {
    try {
      body = (await req.json()) ?? {};
    } catch {
      body = {};
    }
  }

  const kind = params.get("type") || body.type || "food";
  const id = params.get("id")?.trim() || body.id?.trim() || undefined;
  const rawIds = params.get("ids");
  const ids = rawIds
    ? rawIds
        .split(",")
        .map((s) => s.trim())
        .filter(Boolean)
    : Array.isArray(body.ids)
      ? body.ids.filter((s): s is string => typeof s === "string" && s.trim().length > 0)
      : undefined;
  const photoPath = params.get("photoPath")?.trim() || body.photoPath?.trim() || undefined;
  const mealName = params.get("mealName")?.trim() || body.mealName?.trim() || undefined;
  const date = params.get("date")?.trim() || body.date?.trim() || undefined;

  if (kind === "hydration") {
    if (!id) return NextResponse.json({ error: "ID obrigatório" }, { status: 400 });
    const removed = await prisma.hydrationLog.deleteMany({ where: { id, patientId: auth.user.id } });
    if (removed.count === 0) {
      return NextResponse.json({ error: "Registro de hidratação não encontrado" }, { status: 404 });
    }
    return NextResponse.json({ ok: true, deletedCount: removed.count });
  }

  if (!id && (!ids || ids.length === 0) && !photoPath && !(mealName && date)) {
    return NextResponse.json(
      { error: "Informe id, ids, photoPath ou mealName + date para excluir." },
      { status: 400 },
    );
  }

  const result = await deletePatientFoodLogs(auth.user.id, {
    id,
    ids,
    photoPath,
    mealName,
    date,
  });

  if (result.deletedCount === 0) {
    return NextResponse.json({ error: "Registro não encontrado" }, { status: 404 });
  }

  return NextResponse.json({
    ok: true,
    deletedCount: result.deletedCount,
    deletedIds: result.deletedIds,
  });
}
