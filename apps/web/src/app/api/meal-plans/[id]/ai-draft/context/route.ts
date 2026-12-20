import { NextRequest, NextResponse } from "next/server";
import { getAuthenticatedApiUser } from "@/lib/session";
import { isStaffRole } from "@/lib/admin-labels";
import { prisma } from "@apnutri/db";
import { getAiConfigFromEnv } from "@apnutri/ai";
import { getSettings } from "@/lib/settings";
import {
  buildAvailableAiContext,
  DEFAULT_AI_CONTEXT_INCLUDE,
  PATIENT_AI_CONTEXT_SELECT,
} from "@/lib/meal-plan-ai-context";

export async function GET(_req: NextRequest, context: { params: Promise<{ id: string }> }) {
  const auth = await getAuthenticatedApiUser();
  if (!auth || !isStaffRole(auth.user.role)) {
    return NextResponse.json({ error: "Acesso restrito" }, { status: 403 });
  }

  const { id } = await context.params;
  const [plan, settings] = await Promise.all([
    prisma.mealPlan.findUnique({
      where: { id },
      select: {
        id: true,
        isTemplate: true,
        targetKcal: true,
        targetProteinG: true,
        targetCarbsG: true,
        targetFatG: true,
        targetFiberG: true,
        waterMl: true,
        notes: true,
        patient: { select: PATIENT_AI_CONTEXT_SELECT },
      },
    }),
    getSettings(),
  ]);

  if (!plan) {
    return NextResponse.json({ error: "Plano não encontrado" }, { status: 404 });
  }

  const config = getAiConfigFromEnv();
  const snapshot = buildAvailableAiContext(plan.isTemplate ? null : plan.patient, new Date(), {
    clinicCity: settings.content.city,
  });

  return NextResponse.json({
    aiConfigured: Boolean(config),
    provider: config?.provider ?? null,
    model: config?.model ?? null,
    isLocalProvider: config?.provider === "ollama",
    defaultInclude: DEFAULT_AI_CONTEXT_INCLUDE,
    regionalization: snapshot.regionalization,
    targets: {
      kcal: plan.targetKcal || 1900,
      proteinG: plan.targetProteinG || 130,
      carbsG: plan.targetCarbsG || 210,
      fatG: plan.targetFatG || 55,
      fiberG: plan.targetFiberG,
      waterMl: plan.waterMl,
    },
    snapshot,
  });
}
