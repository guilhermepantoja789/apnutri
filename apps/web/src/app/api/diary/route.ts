import { NextRequest, NextResponse } from "next/server";
import { getAuthenticatedApiUser } from "@/lib/session";
import { FoodLogSource, prisma } from "@apnutri/db";
import { nutrientsForGrams } from "@apnutri/nutrition";
import { z } from "zod";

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
});

export async function GET(req: NextRequest) {
  const auth = await getAuthenticatedApiUser();
  if (!auth) return NextResponse.json({ error: "Não autenticado" }, { status: 401 });

  const dateParam = req.nextUrl.searchParams.get("date");
  const base = dateParam ? new Date(`${dateParam}T00:00:00`) : new Date();
  const start = new Date(base);
  start.setHours(0, 0, 0, 0);
  const end = new Date(start.getTime() + 86400_000);

  const [entries, hydrations] = await Promise.all([
    prisma.foodLogEntry.findMany({
      where: { patientId: auth.user.id, loggedAt: { gte: start, lt: end } },
      include: { food: true, measure: true },
      orderBy: { loggedAt: "asc" },
    }),
    prisma.hydrationLog.findMany({
      where: { patientId: auth.user.id, loggedAt: { gte: start, lt: end } },
      orderBy: { loggedAt: "asc" },
    }),
  ]);

  const waterMl = hydrations.reduce((acc, h) => acc + h.amountMl, 0);
  return NextResponse.json({ entries, hydrations, waterMl });
}

export async function POST(req: NextRequest) {
  const auth = await getAuthenticatedApiUser();
  if (!auth) return NextResponse.json({ error: "Não autenticado" }, { status: 401 });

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
    },
    include: { food: true, measure: true },
  });

  return NextResponse.json({ entry }, { status: 201 });
}

export async function DELETE(req: NextRequest) {
  const auth = await getAuthenticatedApiUser();
  if (!auth) return NextResponse.json({ error: "Não autenticado" }, { status: 401 });

  const id = req.nextUrl.searchParams.get("id");
  const kind = req.nextUrl.searchParams.get("type") || "food";
  if (!id) return NextResponse.json({ error: "ID obrigatório" }, { status: 400 });

  if (kind === "hydration") {
    await prisma.hydrationLog.deleteMany({ where: { id, patientId: auth.user.id } });
  } else {
    await prisma.foodLogEntry.deleteMany({ where: { id, patientId: auth.user.id } });
  }
  return NextResponse.json({ ok: true });
}
