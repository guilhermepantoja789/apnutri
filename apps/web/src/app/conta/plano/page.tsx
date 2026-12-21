import { UtensilsCrossed } from "lucide-react";
import Link from "next/link";
import { PatientShell } from "@/components/patient-shell";
import { requirePatient } from "@/lib/session";
import { activeMealPlanWhere } from "@/lib/meal-plans";
import { prisma } from "@apnutri/db";
import { buildShoppingList, nutrientsForGrams, summarizeMealPlan } from "@apnutri/nutrition";
import { PatientPlanViewer } from "./ui";

export default async function PlanoPage() {
  const session = await requirePatient();
  const active = await prisma.mealPlan.findFirst({
    where: activeMealPlanWhere(session.user.id),
    orderBy: [{ publishedAt: "desc" }, { updatedAt: "desc" }],
    include: {
      meals: {
        orderBy: { sortOrder: "asc" },
        include: {
          items: {
            orderBy: { sortOrder: "asc" },
            include: {
              food: true,
              measure: true,
              substitutions: { include: { food: true, measure: true } },
            },
          },
        },
      },
    },
  });

  const calcMeals = active
    ? active.meals.map((m) => ({
        name: m.name,
        items: m.items.map((it) => ({ food: it.food, grams: it.grams })),
      }))
    : [];

  const foodVisualById = new Map<string, { imagePath: string | null; category: string | null }>();
  if (active) {
    for (const m of active.meals) {
      for (const it of m.items) {
        if (!foodVisualById.has(it.foodId)) {
          foodVisualById.set(it.foodId, {
            imagePath: it.food.imagePath || null,
            category: it.food.category || null,
          });
        }
      }
    }
  }

  const summary = active ? summarizeMealPlan(calcMeals) : null;
  const shopping = active
    ? buildShoppingList(calcMeals, 7).map((group) => ({
        category: group.category,
        items: group.items.map((item) => {
          const meta = foodVisualById.get(item.foodId);
          return {
            ...item,
            imagePath: meta?.imagePath || null,
            category: meta?.category || group.category,
          };
        }),
      }))
    : [];

  return (
    <PatientShell>
      <div className="space-y-4">
        <div className="hidden md:block">
          <h1 className="font-heading text-4xl">Meu Plano Alimentar</h1>
          <p className="mt-1 text-sm text-[var(--muted)]">
            Consulte refeições, substituições inteligentes, receitas e sua lista de compras offline.
          </p>
        </div>

        {active ? (
          <PatientPlanViewer
            plan={{
              id: active.id,
              title: active.title,
              notes: active.notes,
              bodyMd: active.bodyMd,
              filePath: active.filePath,
              waterMl: active.waterMl,
              recipes:
                ((active.recipesJson as {
                  recipes?: Array<{
                    title: string;
                    prepTimeMin: number;
                    ingredients: string[];
                    steps: string[];
                    tip?: string;
                  }>;
                } | null)?.recipes) || [],
              meals: active.meals.map((m) => {
                const mealKcal = Math.round(
                  m.items.reduce((acc, it) => acc + nutrientsForGrams(it.food, it.grams).energyKcal, 0),
                );
                return {
                  id: m.id,
                  name: m.name,
                  time: m.time,
                  notes: m.notes,
                  kcal: mealKcal,
                  items: m.items.map((it) => ({
                    id: it.id,
                    foodId: it.foodId,
                    foodName: it.food.name,
                    foodImagePath: it.food.imagePath || null,
                    foodCategory: it.food.category || null,
                    measureId: it.measureId,
                    measureLabel: it.measure?.label || null,
                    quantity: it.quantity,
                    grams: it.grams,
                    kcal: Math.round(nutrientsForGrams(it.food, it.grams).energyKcal),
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
                  })),
                };
              }),
            }}
            summary={
              summary
                ? {
                    kcal: Math.round(summary.total.energyKcal),
                    proteinG: Math.round(summary.total.proteinG),
                    carbsG: Math.round(summary.total.carbsG),
                    fatG: Math.round(summary.total.fatG),
                    fiberG: Math.round(summary.total.fiberG),
                  }
                : null
            }
            shopping={shopping}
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
