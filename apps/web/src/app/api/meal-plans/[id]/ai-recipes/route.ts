import { NextRequest, NextResponse } from "next/server";
import { getAuthenticatedApiUser } from "@/lib/session";
import { isStaffRole } from "@/lib/admin-labels";
import { prisma } from "@apnutri/db";
import { generateRecipesForPlan, getAiConfigFromEnv } from "@apnutri/ai";
import { resolveEffectiveFoodRegion } from "@apnutri/nutrition";
import { getSettings } from "@/lib/settings";

export async function POST(_req: NextRequest, context: { params: Promise<{ id: string }> }) {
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
      include: {
        patient: { include: { profile: true } },
        meals: {
          orderBy: { sortOrder: "asc" },
          include: { items: { include: { food: true, substitutionGroup: true, measure: true } } },
        },
      },
    }),
    getSettings(),
  ]);
  if (!plan || plan.meals.length === 0) {
    return NextResponse.json({ error: "Salve ao menos uma refeição antes de gerar receitas." }, { status: 400 });
  }

  const effectiveRegion = resolveEffectiveFoodRegion({
    patientRegion: plan.isTemplate ? null : plan.patient?.profile?.region,
    clinicCity: settings.content.city,
  });

  const generated = await generateRecipesForPlan(
    config,
    plan.meals.map((m) => ({
      name: m.name,
      items: m.items.map((it) => ({
        foodName:
          it.food?.name ||
          (it.mode === "EQUIVALENT_GROUP"
            ? `${it.quantity} porção(ões) de ${it.substitutionGroup?.name || "Equivalentes"}`
            : it.qualitativeText || "Orientação qualitativa"),
        grams: it.grams,
        measureLabel: it.measure ? `${it.quantity} × ${it.measure.label}` : undefined,
      })),
    })),
    [plan.patient?.profile?.allergies, plan.patient?.profile?.restrictions].filter(Boolean).join("; "),
    effectiveRegion.region,
  );

  await prisma.mealPlan.update({
    where: { id },
    data: { recipesJson: generated as object },
  });

  return NextResponse.json(generated);
}
