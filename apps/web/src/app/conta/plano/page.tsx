import { UtensilsCrossed } from "lucide-react";
import Link from "next/link";
import { PatientShell } from "@/components/patient-shell";
import { requirePatient } from "@/lib/session";
import {
  computePlanVariantWeights,
  getActiveMealPlans,
  getWeekdayInTimezone,
  selectActiveMealPlanForWeekday,
} from "@/lib/meal-plans";
import { prisma } from "@apnutri/db";
import {
  buildShoppingList,
  buildWeightedShoppingList,
  nutrientsForGrams,
  summarizeMealPlan,
} from "@apnutri/nutrition";
import {
  computeSubstitutionGroupPortionEstimate,
  toMealItemCalcInput,
} from "@/lib/equivalent-groups";
import { PatientPlanViewer, type ShoppingGroup, type ViewerPlanVariant } from "./ui";

export default async function PlanoPage() {
  const session = await requirePatient();
  const [user, activePlans] = await Promise.all([
    prisma.user.findUnique({ where: { id: session.user.id }, select: { timezone: true } }),
    getActiveMealPlans(session.user.id),
  ]);

  const todayWeekday = getWeekdayInTimezone(new Date(), user?.timezone);
  const defaultPlan = selectActiveMealPlanForWeekday(activePlans, todayWeekday);

  const foodVisualById = new Map<string, { imagePath: string | null; category: string | null }>();
  for (const plan of activePlans) {
    for (const m of plan.meals) {
      for (const it of m.items) {
        if (it.foodId && it.food && !foodVisualById.has(it.foodId)) {
          foodVisualById.set(it.foodId, {
            imagePath: it.food.imagePath || null,
            category: it.food.category || null,
          });
        }
      }
    }
  }

  function enrichShopping(groups: ReturnType<typeof buildShoppingList>): ShoppingGroup[] {
    return groups.map((group) => ({
      category: group.category,
      items: group.items.map((item) => {
        const meta = foodVisualById.get(item.foodId);
        return {
          ...item,
          imagePath: meta?.imagePath || null,
          category: meta?.category || group.category,
        };
      }),
    }));
  }

  const calcMealsByPlanId = new Map(
    activePlans.map((plan) => [
      plan.id,
      plan.meals.map((m) => ({
        name: m.name,
        items: m.items.map((it) => toMealItemCalcInput(it)),
      })),
    ]),
  );

  const weights = computePlanVariantWeights(activePlans);
  const consolidatedShopping =
    activePlans.length > 0
      ? enrichShopping(
          buildWeightedShoppingList(
            weights.map((w) => ({
              meals: calcMealsByPlanId.get(w.plan.id) || [],
              days: w.days,
            })),
          ),
        )
      : [];

  const shoppingBreakdown = weights.map((w) => ({
    planId: w.plan.id,
    label: w.label,
    days: w.days,
  }));

  const viewerPlans: ViewerPlanVariant[] = activePlans.map((plan) => {
    const calcMeals = calcMealsByPlanId.get(plan.id) || [];
    const summary = summarizeMealPlan(calcMeals);
    return {
      id: plan.id,
      title: plan.title,
      variantLabel: plan.variantLabel,
      weekdays: plan.weekdays,
      displayOrder: plan.displayOrder,
      notes: plan.notes,
      bodyMd: plan.bodyMd,
      filePath: plan.filePath,
      waterMl: plan.waterMl,
      summary: {
        kcal: Math.round(summary.total.energyKcal),
        proteinG: Math.round(summary.total.proteinG),
        carbsG: Math.round(summary.total.carbsG),
        fatG: Math.round(summary.total.fatG),
        fiberG: Math.round(summary.total.fiberG),
      },
      shopping: enrichShopping(buildShoppingList(calcMeals, 7)),
      recipes:
        ((plan.recipesJson as {
          recipes?: Array<{
            title: string;
            prepTimeMin: number;
            ingredients: string[];
            steps: string[];
            tip?: string;
          }>;
        } | null)?.recipes) || [],
      meals: plan.meals.map((m) => {
        const mealKcal = Math.round(
          m.items.reduce((acc, it) => {
            if (it.mode === "QUALITATIVE") return acc;
            if (it.mode === "EQUIVALENT_GROUP") {
              if (it.estimatedKcal !== null && it.estimatedKcal !== undefined) {
                return acc + it.estimatedKcal;
              }
              if (it.substitutionGroup) {
                const opt = computeSubstitutionGroupPortionEstimate(it.substitutionGroup);
                return acc + opt.portionEstimate.kcal * (it.quantity || 1);
              }
              return acc;
            }
            return it.food ? acc + nutrientsForGrams(it.food, it.grams).energyKcal : acc;
          }, 0),
        );
        return {
          id: m.id,
          name: m.name,
          time: m.time,
          notes: m.notes,
          kcal: mealKcal,
          items: m.items.map((it) => {
            const groupOpt =
              it.mode === "EQUIVALENT_GROUP" && it.substitutionGroup
                ? computeSubstitutionGroupPortionEstimate(it.substitutionGroup)
                : null;
            const itemKcal =
              it.mode === "QUALITATIVE"
                ? undefined
                : it.mode === "EQUIVALENT_GROUP"
                  ? Math.round(
                      it.estimatedKcal ??
                        (groupOpt ? groupOpt.portionEstimate.kcal * (it.quantity || 1) : 0),
                    )
                  : it.food
                    ? Math.round(nutrientsForGrams(it.food, it.grams).energyKcal)
                    : 0;
            return {
              id: it.id,
              mode: it.mode,
              foodId: it.foodId,
              foodName:
                it.food?.name ||
                (it.mode === "EQUIVALENT_GROUP"
                  ? it.substitutionGroup?.name || "Grupo de equivalentes"
                  : it.qualitativeText || "Orientação qualitativa"),
              foodImagePath: it.food?.imagePath || null,
              foodCategory: it.food?.category || null,
              substitutionGroupName: it.substitutionGroup?.name || null,
              equivalentOptions: groupOpt ? groupOpt.examples : [],
              qualitativeText: it.qualitativeText || null,
              measureId: it.measureId,
              measureLabel: it.measure?.label || null,
              quantity: it.quantity,
              grams: it.grams,
              kcal: itemKcal,
              notes: it.notes,
              substitutions: it.substitutions.map((s) => ({
                id: s.id,
                foodName: s.food.name,
                foodImagePath: s.food.imagePath || null,
                foodCategory: s.food.category || null,
                measureLabel: s.measure?.label || null,
                quantity: s.quantity,
                grams: s.grams,
              })),
            };
          }),
        };
      }),
    };
  });

  return (
    <PatientShell>
      <div className="space-y-4">
        <div className="hidden md:block">
          <h1 className="font-heading text-4xl">Meu Plano Alimentar</h1>
          <p className="mt-1 text-sm text-[var(--muted)]">
            Consulte refeições, substituições inteligentes, receitas e sua lista de compras offline.
          </p>
        </div>

        {viewerPlans.length > 0 && defaultPlan ? (
          <PatientPlanViewer
            plans={viewerPlans}
            defaultPlanId={defaultPlan.id}
            consolidatedShopping={consolidatedShopping}
            shoppingBreakdown={shoppingBreakdown}
          />
        ) : (
          <div className="card flex flex-col items-center justify-center px-6 py-12 text-center">
            <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-2xl bg-[color-mix(in_oklab,var(--brand)_12%,transparent)] text-[var(--brand)]">
              <UtensilsCrossed className="h-6 w-6" />
            </div>
            <h2 className="font-heading text-2xl">Nenhum plano publicado ainda</h2>
            <p className="mt-1.5 max-w-sm text-sm text-[var(--muted)]">
              Seu plano alimentar personalizado aparece aqui assim que a nutricionista publicar após sua consulta.
            </p>
            <Link href="/conta/agenda" className="btn btn-primary btn-sm mt-5">
              Agendar consulta
            </Link>
          </div>
        )}
      </div>
    </PatientShell>
  );
}
