import { prisma, type Prisma } from "@apnutri/db";
import { emitWebhookEvent } from "@/lib/webhooks";

/**
 * Canonical Prisma filter for a patient's currently active meal plan.
 */
export function activeMealPlanWhere(patientId: string): Prisma.MealPlanWhereInput {
  return {
    patientId,
    isTemplate: false,
    isActive: true,
    publishedAt: { not: null },
  };
}

/**
 * Designates a patient's meal plan as the single active plan.
 * Automatically publishes it (setting publishedAt if not yet set) and
 * deactivates any previously active plan for the same patient.
 */
export async function activatePatientMealPlan(planId: string) {
  const existing = await prisma.mealPlan.findUnique({ where: { id: planId } });
  if (!existing) return { ok: false as const, error: "Plano não encontrado", status: 404 };
  if (existing.isTemplate || !existing.patientId) {
    return { ok: false as const, error: "Templates não podem ser ativados como plano de paciente.", status: 400 };
  }

  const wasPublished = Boolean(existing.publishedAt);
  const now = new Date();
  const updated = await prisma.$transaction(async (tx) => {
    await tx.mealPlan.updateMany({
      where: {
        patientId: existing.patientId,
        isTemplate: false,
        id: { not: planId },
        isActive: true,
      },
      data: { isActive: false },
    });

    return tx.mealPlan.update({
      where: { id: planId },
      data: {
        isActive: true,
        publishedAt: existing.publishedAt ?? now,
      },
    });
  });

  if (!wasPublished) {
    await emitWebhookEvent("mealplan.published", {
      mealPlanId: updated.id,
      patientId: existing.patientId,
      title: updated.title,
    });
  }

  return { ok: true as const, plan: updated };
}

/**
 * Deactivates a patient's meal plan so it is no longer shown as active in the patient app,
 * while preserving its clinical history and publishedAt timestamp.
 */
export async function deactivatePatientMealPlan(planId: string) {
  const existing = await prisma.mealPlan.findUnique({ where: { id: planId } });
  if (!existing) return { ok: false as const, error: "Plano não encontrado", status: 404 };
  if (existing.isTemplate) {
    return { ok: false as const, error: "Templates não possuem status ativo de paciente.", status: 400 };
  }

  const updated = await prisma.mealPlan.update({
    where: { id: planId },
    data: { isActive: false },
  });

  return { ok: true as const, plan: updated };
}

/**
 * Duplicates a meal plan (or template) with all meals, items, measures, notes, and substitutions.
 * Always creates an inactive draft copy so the active plan is untouched.
 */
export async function duplicateMealPlan(planId: string, customTitle?: string) {
  const src = await prisma.mealPlan.findUnique({
    where: { id: planId },
    include: {
      meals: {
        orderBy: { sortOrder: "asc" },
        include: {
          items: {
            orderBy: { sortOrder: "asc" },
            include: { substitutions: true },
          },
        },
      },
    },
  });
  if (!src) return { ok: false as const, error: "Plano não encontrado", status: 404 };

  const title = (customTitle || "").trim() || `${src.title} (cópia)`;
  const created = await prisma.mealPlan.create({
    data: {
      patientId: src.patientId,
      isTemplate: src.isTemplate,
      calculationId: src.calculationId,
      title,
      notes: src.notes,
      bodyMd: src.bodyMd,
      recipesJson: src.recipesJson === null ? undefined : (src.recipesJson as Prisma.InputJsonValue),
      targetKcal: src.targetKcal,
      targetProteinG: src.targetProteinG,
      targetCarbsG: src.targetCarbsG,
      targetFatG: src.targetFatG,
      targetFiberG: src.targetFiberG,
      waterMl: src.waterMl,
      isActive: false,
      publishedAt: null,
      meals: {
        create: src.meals.map((m) => ({
          name: m.name,
          time: m.time,
          notes: m.notes,
          sortOrder: m.sortOrder,
          items: {
            create: m.items.map((it) => ({
              foodId: it.foodId,
              measureId: it.measureId,
              quantity: it.quantity,
              grams: it.grams,
              notes: it.notes,
              sortOrder: it.sortOrder,
              substitutions: {
                create: it.substitutions.map((s) => ({
                  foodId: s.foodId,
                  measureId: s.measureId,
                  quantity: s.quantity,
                  grams: s.grams,
                })),
              },
            })),
          },
        })),
      },
    },
  });

  return { ok: true as const, plan: created };
}

export async function renameMealPlan(planId: string, rawTitle: string) {
  const title = rawTitle.trim();
  if (!title) return { ok: false as const, error: "Informe um título válido.", status: 400 };
  const existing = await prisma.mealPlan.findUnique({ where: { id: planId } });
  if (!existing) return { ok: false as const, error: "Plano não encontrado", status: 404 };

  const updated = await prisma.mealPlan.update({
    where: { id: planId },
    data: { title: title.slice(0, 140) },
  });
  return { ok: true as const, plan: updated };
}

export async function deleteMealPlanById(planId: string) {
  const existing = await prisma.mealPlan.findUnique({
    where: { id: planId },
    select: { id: true, patientId: true, isTemplate: true, isActive: true, title: true },
  });
  if (!existing) return { ok: false as const, error: "Plano não encontrado", status: 404 };

  await prisma.mealPlan.delete({ where: { id: planId } });
  return { ok: true as const, deleted: existing };
}
