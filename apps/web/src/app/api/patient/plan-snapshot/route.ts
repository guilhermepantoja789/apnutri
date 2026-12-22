import { NextRequest, NextResponse } from "next/server";
import { getAuthenticatedApiUser } from "@/lib/session";
import { activeMealPlanWhere } from "@/lib/meal-plans";
import { prisma } from "@apnutri/db";
import { buildShoppingList, summarizeMealPlan } from "@apnutri/nutrition";
import { cacheGetOrSet, planSnapshotCacheKey } from "@/lib/cache";
import { computeWeakEtag, matchesIfNoneMatch } from "@/lib/image-delivery";

/**
 * Compact JSON snapshot of the patient's active meal plan,
 * substitutions, recipes and 7-day shopping list. Supports Redis caching,
 * ETag/304 conditional requests, and `updatedAfter` delta sync for PWA.
 */
export async function GET(req: NextRequest) {
  const auth = await getAuthenticatedApiUser();
  if (!auth) return NextResponse.json({ error: "Não autenticado" }, { status: 401 });

  const updatedAfterRaw = req.nextUrl.searchParams.get("updatedAfter")?.trim();
  const updatedAfterDate = updatedAfterRaw ? new Date(updatedAfterRaw) : null;
  const hasValidUpdatedAfter = Boolean(updatedAfterDate && !Number.isNaN(updatedAfterDate.getTime()));

  const { value: snapshot, hit } = await cacheGetOrSet(
    planSnapshotCacheKey(auth.user.id),
    180,
    async () => {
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

      if (!plan) {
        return { plan: null, updatedAt: null as string | null };
      }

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

      return {
        plan,
        summary,
        shoppingList,
        updatedAt: plan.updatedAt.toISOString(),
        cachedAt: new Date().toISOString(),
      };
    },
  );

  if (!snapshot.plan || !snapshot.updatedAt) {
    return NextResponse.json({ plan: null }, { headers: { "X-Cache": hit ? "HIT" : "MISS" } });
  }

  const updatedMs = new Date(snapshot.updatedAt).getTime();
  const etag = computeWeakEtag(snapshot.plan.id.length, updatedMs, snapshot.plan.id);
  const headers: Record<string, string> = {
    "Cache-Control": "private, max-age=60, must-revalidate",
    ETag: etag,
    "X-Cache": hit ? "HIT" : "MISS",
  };

  if (matchesIfNoneMatch(req.headers.get("if-none-match"), etag)) {
    return new NextResponse(null, { status: 304, headers });
  }

  if (hasValidUpdatedAfter && updatedAfterDate && updatedMs <= updatedAfterDate.getTime()) {
    return NextResponse.json(
      { unchanged: true, planId: snapshot.plan.id, updatedAt: snapshot.updatedAt },
      { headers },
    );
  }

  return NextResponse.json(snapshot, { headers });
}
