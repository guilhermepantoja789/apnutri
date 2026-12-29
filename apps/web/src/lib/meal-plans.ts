import { prisma, type Prisma } from "@apnutri/db";
import { emitWebhookEvent } from "@/lib/webhooks";
import {
  computePlanVariantWeights,
  formatShoppingBreakdown,
  formatWeekdaysLabel,
  getComplementaryWeekdays,
  getPlanVariantDisplayName,
  getWeekdayInTimezone,
  normalizeWeekdays,
  selectActiveMealPlanForWeekday,
  suggestCloneVariantLabel,
  WEEKDAY_OPTIONS,
} from "@/lib/meal-plan-utils";

export {
  computePlanVariantWeights,
  formatShoppingBreakdown,
  formatWeekdaysLabel,
  getComplementaryWeekdays,
  getPlanVariantDisplayName,
  getWeekdayInTimezone,
  normalizeWeekdays,
  selectActiveMealPlanForWeekday,
  suggestCloneVariantLabel,
  WEEKDAY_OPTIONS,
};

const FULL_MEAL_PLAN_INCLUDE = {
  meals: {
    orderBy: { sortOrder: "asc" as const },
    include: {
      items: {
        orderBy: { sortOrder: "asc" as const },
        include: {
          food: true,
          substitutionGroup: {
            include: {
              foods: {
                where: { active: true, verified: true },
                orderBy: [{ priority: "desc" as const }, { name: "asc" as const }],
                take: 10,
                include: {
                  measures: { orderBy: [{ isDefault: "desc" as const }, { grams: "asc" as const }] },
                },
              },
            },
          },
          measure: true,
          substitutions: { include: { food: true, measure: true } },
        },
      },
    },
  },
};

export type ActiveMealPlanFull = Prisma.MealPlanGetPayload<{
  include: typeof FULL_MEAL_PLAN_INCLUDE;
}>;

/**
 * Canonical Prisma filter for a patient's currently active published meal plans.
 * Multiple plans may be active simultaneously (e.g., Training Day vs. Rest Day).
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
 * Returns all active published meal plans for a patient, ordered by displayOrder asc, updatedAt desc.
 * Includes backwards-compatible fallback to the latest published plan if none has isActive=true.
 */
export async function getActiveMealPlans(
  patientId: string,
  options?: { fallbackToLatestPublished?: boolean },
): Promise<ActiveMealPlanFull[]> {
  const activePlans = await prisma.mealPlan.findMany({
    where: activeMealPlanWhere(patientId),
    orderBy: [{ displayOrder: "asc" }, { updatedAt: "desc" }],
    include: FULL_MEAL_PLAN_INCLUDE,
  });

  if (activePlans.length > 0 || options?.fallbackToLatestPublished === false) {
    return activePlans;
  }

  const legacyFallback = await prisma.mealPlan.findFirst({
    where: {
      patientId,
      isTemplate: false,
      publishedAt: { not: null },
    },
    orderBy: [{ publishedAt: "desc" }, { updatedAt: "desc" }],
    include: FULL_MEAL_PLAN_INCLUDE,
  });

  return legacyFallback ? [legacyFallback] : [];
}

/**
 * Activates a patient's meal plan without deactivating other active plans of the same patient,
 * enabling simultaneous active variations (e.g., Training Day + Rest Day).
 * Automatically publishes it (setting publishedAt if not yet set).
 */
export async function activatePatientMealPlan(planId: string) {
  const existing = await prisma.mealPlan.findUnique({ where: { id: planId } });
  if (!existing) return { ok: false as const, error: "Plano não encontrado", status: 404 };
  if (existing.isTemplate || !existing.patientId) {
    return { ok: false as const, error: "Templates não podem ser ativados como plano de paciente.", status: 400 };
  }

  const wasPublished = Boolean(existing.publishedAt);
  const now = new Date();
  const updated = await prisma.mealPlan.update({
    where: { id: planId },
    data: {
      isActive: true,
      publishedAt: existing.publishedAt ?? now,
    },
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

export interface UpdateVariantConfigInput {
  variantLabel?: string | null;
  weekdays?: number[];
  displayOrder?: number;
  title?: string;
}

export async function updateMealPlanVariantConfig(planId: string, input: UpdateVariantConfigInput) {
  const existing = await prisma.mealPlan.findUnique({ where: { id: planId } });
  if (!existing) return { ok: false as const, error: "Plano não encontrado", status: 404 };

  const data: Prisma.MealPlanUpdateInput = {};
  if (input.variantLabel !== undefined) {
    const trimmed = (input.variantLabel || "").trim().slice(0, 60);
    data.variantLabel = trimmed || null;
  }
  if (input.weekdays !== undefined) {
    data.weekdays = normalizeWeekdays(input.weekdays);
  }
  if (input.displayOrder !== undefined && Number.isInteger(input.displayOrder)) {
    data.displayOrder = Math.max(0, Math.min(99, input.displayOrder));
  }
  if (input.title !== undefined && input.title.trim()) {
    data.title = input.title.trim().slice(0, 140);
  }

  const updated = await prisma.mealPlan.update({
    where: { id: planId },
    data,
  });

  return { ok: true as const, plan: updated };
}

export interface DuplicateMealPlanOptions {
  title?: string;
  variantLabel?: string | null;
  weekdays?: number[];
  displayOrder?: number;
  activate?: boolean;
}

/**
 * Duplicates a meal plan (or template) with all meals, items, measures, notes, and substitutions.
 * Defaults to creating an inactive draft copy unless `activate: true` is passed for a patient plan.
 */
export async function duplicateMealPlan(planId: string, customTitleOrOpts?: string | DuplicateMealPlanOptions) {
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

  const opts: DuplicateMealPlanOptions =
    typeof customTitleOrOpts === "string" ? { title: customTitleOrOpts } : customTitleOrOpts || {};

  const title = (opts.title || "").trim().slice(0, 140) || `${src.title} (cópia)`;
  const variantLabel =
    opts.variantLabel !== undefined
      ? (opts.variantLabel || "").trim().slice(0, 60) || null
      : src.variantLabel;
  const weekdays = opts.weekdays !== undefined ? normalizeWeekdays(opts.weekdays) : normalizeWeekdays(src.weekdays);
  const displayOrder =
    opts.displayOrder !== undefined && Number.isInteger(opts.displayOrder)
      ? Math.max(0, Math.min(99, opts.displayOrder))
      : src.displayOrder;
  const shouldActivate = Boolean(opts.activate && !src.isTemplate && src.patientId);
  const now = new Date();

  const created = await prisma.mealPlan.create({
    data: {
      patientId: src.patientId,
      isTemplate: src.isTemplate,
      calculationId: src.calculationId,
      title,
      variantLabel,
      weekdays,
      displayOrder,
      notes: src.notes,
      bodyMd: src.bodyMd,
      recipesJson: src.recipesJson === null ? undefined : (src.recipesJson as Prisma.InputJsonValue),
      targetKcal: src.targetKcal,
      targetProteinG: src.targetProteinG,
      targetCarbsG: src.targetCarbsG,
      targetFatG: src.targetFatG,
      targetFiberG: src.targetFiberG,
      waterMl: src.waterMl,
      isActive: shouldActivate,
      publishedAt: shouldActivate ? now : null,
      meals: {
        create: src.meals.map((m) => ({
          name: m.name,
          time: m.time,
          notes: m.notes,
          sortOrder: m.sortOrder,
          items: {
            create: m.items.map((it) => ({
              mode: it.mode,
              foodId: it.foodId,
              substitutionGroupId: it.substitutionGroupId,
              qualitativeText: it.qualitativeText,
              estimatedKcal: it.estimatedKcal,
              estimatedProteinG: it.estimatedProteinG,
              estimatedCarbsG: it.estimatedCarbsG,
              estimatedFatG: it.estimatedFatG,
              estimatedFiberG: it.estimatedFiberG,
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

  if (shouldActivate && src.patientId) {
    await emitWebhookEvent("mealplan.published", {
      mealPlanId: created.id,
      patientId: src.patientId,
      title: created.title,
    });
  }

  return { ok: true as const, plan: created };
}

/**
 * Clones an existing patient meal plan as a complementary routine variation
 * (e.g., cloning "Dia de Treino" Mon-Fri into "Dia de Descanso" Sat-Sun).
 */
export async function cloneMealPlanAsVariant(planId: string, opts?: DuplicateMealPlanOptions) {
  const src = await prisma.mealPlan.findUnique({
    where: { id: planId },
    select: {
      id: true,
      title: true,
      patientId: true,
      isTemplate: true,
      variantLabel: true,
      weekdays: true,
      displayOrder: true,
    },
  });
  if (!src) return { ok: false as const, error: "Plano não encontrado", status: 404 };
  if (src.isTemplate || !src.patientId) {
    return { ok: false as const, error: "Apenas planos de pacientes podem ser clonados como variação.", status: 400 };
  }

  const nextVariantLabel =
    opts?.variantLabel !== undefined
      ? (opts.variantLabel || "").trim().slice(0, 60) || null
      : suggestCloneVariantLabel(src.variantLabel || src.title);

  const nextWeekdays =
    opts?.weekdays !== undefined ? normalizeWeekdays(opts.weekdays) : getComplementaryWeekdays(src.weekdays);

  const baseTitle = src.variantLabel
    ? src.title.replace(new RegExp(`\\s*[—–-]\\s*${src.variantLabel.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}$`, "i"), "").trim() || src.title
    : src.title;

  const nextTitle =
    (opts?.title || "").trim() || (nextVariantLabel ? `${baseTitle} — ${nextVariantLabel}` : `${src.title} (variação)`);

  const nextOrder =
    opts?.displayOrder !== undefined && Number.isInteger(opts.displayOrder)
      ? Math.max(0, Math.min(99, opts.displayOrder))
      : Math.min(99, (src.displayOrder ?? 0) + 1);

  return duplicateMealPlan(planId, {
    title: nextTitle,
    variantLabel: nextVariantLabel,
    weekdays: nextWeekdays,
    displayOrder: nextOrder,
    activate: opts?.activate ?? false,
  });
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
