import { PatientShell } from "@/components/patient-shell";
import { requirePatient } from "@/lib/session";
import { prisma } from "@apnutri/db";
import { buildShoppingList, summarizeMealPlan } from "@apnutri/nutrition";
import { PatientPlanViewer } from "./ui";

export default async function PlanoPage() {
  const session = await requirePatient();
  const plans = await prisma.mealPlan.findMany({
    where: { patientId: session.user.id, publishedAt: { not: null } },
    orderBy: { publishedAt: "desc" },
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
    take: 5,
  });

  const active = plans[0];
  const calcMeals = active
    ? active.meals.map((m) => ({
        name: m.name,
        items: m.items.map((it) => ({ food: it.food, grams: it.grams })),
      }))
    : [];

  const summary = active ? summarizeMealPlan(calcMeals) : null;
  const shopping = active ? buildShoppingList(calcMeals, 7) : [];

  return (
    <PatientShell>
      <h1 className="font-heading text-4xl">Meu Plano Alimentar</h1>
      {active ? (
        <div className="mt-6">
          <PatientPlanViewer
            plan={{
              id: active.id,
              title: active.title,
              notes: active.notes,
              bodyMd: active.bodyMd,
              filePath: active.filePath,
              waterMl: active.waterMl,
              recipes:
                ((active.recipesJson as { recipes?: Array<{ title: string; prepTimeMin: number; ingredients: string[]; steps: string[]; tip?: string }> } | null)
                  ?.recipes) || [],
              meals: active.meals.map((m) => ({
                id: m.id,
                name: m.name,
                time: m.time,
                notes: m.notes,
                items: m.items.map((it) => ({
                  id: it.id,
                  foodId: it.foodId,
                  foodName: it.food.name,
                  measureId: it.measureId,
                  measureLabel: it.measure?.label || null,
                  quantity: it.quantity,
                  grams: it.grams,
                  notes: it.notes,
                  substitutions: it.substitutions.map((s) => ({
                    id: s.id,
                    foodName: s.food.name,
                    measureLabel: s.measure?.label || null,
                    quantity: s.quantity,
                    grams: s.grams,
                  })),
                })),
              })),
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
        </div>
      ) : (
        <p className="mt-6 text-[var(--muted)]">Seu plano alimentar aparece aqui assim que a nutricionista publicar.</p>
      )}
    </PatientShell>
  );
}
