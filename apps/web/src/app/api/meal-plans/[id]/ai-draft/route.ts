import { NextRequest, NextResponse } from "next/server";
import { getAuthenticatedApiUser } from "@/lib/session";
import { isStaffRole } from "@/lib/admin-labels";
import { prisma } from "@apnutri/db";
import { generateGroundedMealPlanDraft, getAiConfigFromEnv } from "@apnutri/ai";

export async function POST(req: NextRequest, context: { params: Promise<{ id: string }> }) {
  const auth = await getAuthenticatedApiUser();
  if (!auth || !isStaffRole(auth.user.role)) {
    return NextResponse.json({ error: "Acesso restrito" }, { status: 403 });
  }

  const config = getAiConfigFromEnv();
  if (!config) {
    return NextResponse.json(
      { error: "IA não configurada. Defina AI_API_KEY (ou GEMINI_API_KEY) no .env." },
      { status: 400 },
    );
  }

  const { id } = await context.params;
  const plan = await prisma.mealPlan.findUnique({
    where: { id },
    include: {
      patient: { include: { profile: true } },
    },
  });
  if (!plan) return NextResponse.json({ error: "Plano não encontrado" }, { status: 404 });

  const body = (await req.json().catch(() => ({}))) as { mealsCount?: number; clinicalNotes?: string };

  const candidates = await prisma.food.findMany({
    where: { active: true, priority: { gte: 80 } },
    include: { measures: { orderBy: [{ isDefault: "desc" }, { grams: "asc" }] } },
    orderBy: [{ priority: "desc" }, { name: "asc" }],
    take: 90,
  });

  const result = await generateGroundedMealPlanDraft(config, {
    targetKcal: plan.targetKcal || 1900,
    targetProteinG: plan.targetProteinG || 130,
    targetCarbsG: plan.targetCarbsG || 210,
    targetFatG: plan.targetFatG || 55,
    mealsCount: body.mealsCount || 5,
    allergies: plan.patient?.profile?.allergies,
    restrictions: plan.patient?.profile?.restrictions,
    clinicalNotes: body.clinicalNotes || plan.notes,
    candidates: candidates.map((c) => ({
      id: c.id,
      name: c.name,
      category: c.category,
      energyKcal: c.energyKcal,
      proteinG: c.proteinG,
      carbsG: c.carbsG,
      fatG: c.fatG,
      fiberG: c.fiberG,
      measures: c.measures,
    })),
  });

  // Map back measures for convenience
  const foodById = new Map(candidates.map((c) => [c.id, c]));
  const meals = result.draft.meals.map((m) => ({
    name: m.name,
    time: m.time || "",
    notes: m.notes || "",
    items: m.items.map((it) => {
      const f = foodById.get(it.foodId)!;
      const defaultMeasure = f.measures[0];
      const quantity = defaultMeasure ? Math.max(0.5, Math.round((it.grams / defaultMeasure.grams) * 2) / 2) : it.grams;
      return {
        foodId: f.id,
        food: f,
        measureId: defaultMeasure?.id || null,
        measure: defaultMeasure || null,
        quantity,
        grams: defaultMeasure ? Math.round(quantity * defaultMeasure.grams) : it.grams,
        notes: it.notes || "",
        substitutions: [],
      };
    }),
  }));

  return NextResponse.json({ title: result.draft.title, notes: result.draft.notes, meals, summary: result.summary });
}
