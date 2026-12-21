import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getAuthenticatedApiUser } from "@/lib/session";
import { isStaffRole } from "@/lib/admin-labels";
import { prisma } from "@apnutri/db";
import { generateGroundedMealPlanDraft, getAiConfigFromEnv } from "@apnutri/ai";
import { resolveEffectiveFoodRegion } from "@apnutri/nutrition";
import { getSettings } from "@/lib/settings";
import {
  buildAvailableAiContext,
  PATIENT_AI_CONTEXT_SELECT,
  resolveSelectedAiContext,
  selectBalancedCandidateFoods,
} from "@/lib/meal-plan-ai-context";

const AiDraftBodySchema = z.object({
  mealsCount: z.number().int().min(2).max(8).optional(),
  region: z.string().max(40).optional(),
  clinicalNotes: z.string().max(1000).optional(),
  labSummary: z.string().max(1000).optional(),
  include: z
    .object({
      profile: z.boolean().optional(),
      anamnesis: z.boolean().optional(),
      bodyComposition: z.boolean().optional(),
      goals: z.boolean().optional(),
      clinicalNotes: z.boolean().optional(),
      labSummary: z.boolean().optional(),
    })
    .optional(),
});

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
  const [plan, settings] = await Promise.all([
    prisma.mealPlan.findUnique({
      where: { id },
      select: {
        id: true,
        patientId: true,
        isTemplate: true,
        notes: true,
        targetKcal: true,
        targetProteinG: true,
        targetCarbsG: true,
        targetFatG: true,
        targetFiberG: true,
        waterMl: true,
        patient: { select: PATIENT_AI_CONTEXT_SELECT },
      },
    }),
    getSettings(),
  ]);
  if (!plan) return NextResponse.json({ error: "Plano não encontrado" }, { status: 404 });

  let rawBody: unknown = {};
  const bodyText = await req.text();
  if (bodyText.trim().length > 0) {
    try {
      rawBody = JSON.parse(bodyText);
    } catch {
      return NextResponse.json({ error: "JSON inválido." }, { status: 400 });
    }
  }
  const parsedBody = AiDraftBodySchema.safeParse(rawBody);
  if (!parsedBody.success) {
    return NextResponse.json(
      { error: "Dados inválidos", details: parsedBody.error.flatten() },
      { status: 400 },
    );
  }
  const body = parsedBody.data;

  const snapshot = buildAvailableAiContext(plan.isTemplate ? null : plan.patient, new Date(), {
    clinicCity: settings.content.city,
  });
  const effectiveRegion = resolveEffectiveFoodRegion({
    explicitRegion: body.region,
    patientRegion: plan.isTemplate ? null : plan.patient?.profile?.region,
    clinicCity: settings.content.city,
  });
  const selected = resolveSelectedAiContext(snapshot, {
    include: body.include,
    clinicalNotes: body.clinicalNotes ?? plan.notes,
    labSummary: body.labSummary,
  });

  // Load the complete active TACO/IBGE/CUSTOM pool (without cutting off letters P-Z) and select
  // everyday Brazilian staples + subtle regional items for the patient's region.
  const foodPool = await prisma.food.findMany({
    where: { active: true, priority: { gte: 70 } },
    include: {
      measures: { orderBy: [{ isDefault: "desc" }, { grams: "asc" }] },
      substitutionGroup: { select: { slug: true } },
    },
    orderBy: [{ priority: "desc" }, { name: "asc" }],
    take: 1500,
  });

  const candidates = selectBalancedCandidateFoods(foodPool, {
    limit: 120,
    allergies: selected.allergies,
    region: effectiveRegion.region,
  });

  const result = await generateGroundedMealPlanDraft(config, {
    targetKcal: plan.targetKcal || 1900,
    targetProteinG: plan.targetProteinG || 130,
    targetCarbsG: plan.targetCarbsG || 210,
    targetFatG: plan.targetFatG || 55,
    targetFiberG: plan.targetFiberG,
    waterMl: plan.waterMl,
    mealsCount: body.mealsCount || 5,
    allergies: selected.allergies,
    restrictions: selected.restrictions,
    clinicalNotes: selected.clinicalNotes,
    patientContext: selected.patientContext,
    anamnesisSummary: selected.anamnesisSummary,
    bodyComposition: selected.bodyComposition,
    goals: selected.goals,
    recentClinicalNotes: selected.recentClinicalNotes,
    labSummary: selected.labSummary,
    foodRegion: effectiveRegion.region,
    candidates: candidates.map((c) => ({
      id: c.id,
      name: c.name,
      category: c.category,
      source: c.source,
      energyKcal: c.energyKcal,
      proteinG: c.proteinG,
      carbsG: c.carbsG,
      fatG: c.fatG,
      fiberG: c.fiberG,
      measures: c.measures,
    })),
  });

  // Audit metadata only (never persist raw clinical text or patient identifiers in AuditLog).
  await prisma.auditLog
    .create({
      data: {
        userId: auth.user.id,
        actorRole: auth.user.role,
        action: "meal_plan.ai_draft_generated",
        entity: "MealPlan",
        entityId: plan.id,
        meta: {
          patientId: plan.patientId,
          provider: config.provider,
          model: config.model,
          foodRegion: effectiveRegion.region,
          sourcesUsed: selected.sourcesUsed,
          mealsCount: result.draft.meals.length,
        },
      },
    })
    .catch((err) => {
      // Non-blocking audit fallback, logged for observability
      console.error("[ai-draft] falha ao registrar AuditLog:", err);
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

  return NextResponse.json({
    title: result.draft.title,
    notes: result.draft.notes,
    clinicalRationale: result.draft.clinicalRationale || null,
    foodRegion: effectiveRegion.region,
    sourcesUsed: selected.sourcesUsed,
    meals,
    summary: result.summary,
  });
}
