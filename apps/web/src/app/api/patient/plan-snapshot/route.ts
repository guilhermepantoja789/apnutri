import { NextResponse } from "next/server";
import { getAuthenticatedApiUser } from "@/lib/session";
import { activeMealPlanWhere } from "@/lib/meal-plans";
import { prisma } from "@apnutri/db";
import { buildShoppingList, summarizeMealPlan } from "@apnutri/nutrition";

/**
 * Compact JSON snapshot of the patient's active meal plan,
 * substitutions, recipes and 7-day shopping list. Cached by Serwist
 * so the patient can consult their plan & shopping list offline.
 */
export async function GET() {
  const auth = await getAuthenticatedApiUser();
  if (!auth) return NextResponse.json({ error: "Não autenticado" }, { status: 401 });

  const plan = await prisma.mealPlan.findFirst({
    where: activeMealPlanWhere(auth.user.id),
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

  if (!plan) return NextResponse.json({ plan: null });

  const calcMeals = plan.meals.map((m) => ({
    name: m.name,
    items: m.items.map((it) => ({ food: it.food, grams: it.grams })),
  }));
  const summary = summarizeMealPlan(calcMeals, undefined, {
    kcal: plan.targetKcal,
    proteinG: plan.targetProteinG,
    carbsG: plan.targetCarbsG,
    fatG: plan.targetFatG,
    fiberG: plan.targetFiberG,
  });
  const shoppingList = buildShoppingList(calcMeals, 7);

  return NextResponse.json({ plan, summary, shoppingList, cachedAt: new Date().toISOString() });
}
