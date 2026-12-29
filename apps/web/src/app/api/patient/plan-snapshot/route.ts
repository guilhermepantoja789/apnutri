import { NextRequest, NextResponse } from "next/server";
import { getAuthenticatedApiUser } from "@/lib/session";
import { isSecretaryRole } from "@/lib/rbac";
import {
  computePlanVariantWeights,
  getActiveMealPlans,
  getWeekdayInTimezone,
  selectActiveMealPlanForWeekday,
} from "@/lib/meal-plans";
import { prisma } from "@apnutri/db";
import { buildShoppingList, buildWeightedShoppingList, summarizeMealPlan } from "@apnutri/nutrition";
import { toMealItemCalcInput } from "@/lib/equivalent-groups";
import { cacheGetOrSet, planSnapshotCacheKey } from "@/lib/cache";
import { computeWeakEtag, matchesIfNoneMatch } from "@/lib/image-delivery";

/**
 * Compact JSON snapshot of the patient's active meal plans (single or multi-variant),
 * substitutions, recipes, and consolidated weighted 7-day shopping list.
 * Supports Redis caching, ETag/304 conditional requests, and `updatedAfter` delta sync for PWA.
 *
 * Backwards-compatible: top-level `plan`, `summary`, and `shoppingList` remain populated
 * with today's active plan and the weighted 7-day shopping list.
 */
export async function GET(req: NextRequest) {
  const auth = await getAuthenticatedApiUser();
  if (!auth) return NextResponse.json({ error: "Não autenticado" }, { status: 401 });
  if (isSecretaryRole(auth.user.role)) {
    return NextResponse.json({ error: "Acesso restrito à equipe clínica" }, { status: 403 });
  }

  const updatedAfterRaw = req.nextUrl.searchParams.get("updatedAfter")?.trim();
  const updatedAfterDate = updatedAfterRaw ? new Date(updatedAfterRaw) : null;
  const hasValidUpdatedAfter = Boolean(updatedAfterDate && !Number.isNaN(updatedAfterDate.getTime()));

  const { value: cached, hit } = await cacheGetOrSet(
    planSnapshotCacheKey(auth.user.id),
    180,
    async () => {
      const [user, activePlans] = await Promise.all([
        prisma.user.findUnique({ where: { id: auth.user.id }, select: { timezone: true } }),
        getActiveMealPlans(auth.user.id),
      ]);

      if (activePlans.length === 0) {
        return {
          timezone: user?.timezone || "America/Sao_Paulo",
          plans: [] as Array<{
            plan: (typeof activePlans)[number];
            summary: ReturnType<typeof summarizeMealPlan>;
            shoppingList: ReturnType<typeof buildShoppingList>;
          }>,
          weightedShoppingList: [] as ReturnType<typeof buildWeightedShoppingList>,
          shoppingBreakdown: [] as Array<{ planId: string; label: string; days: number }>,
          updatedAt: null as string | null,
          cachedAt: new Date().toISOString(),
        };
      }

      const planEntries = activePlans.map((plan) => {
        const calcMeals = plan.meals.map((m) => ({
          name: m.name,
          items: m.items.map((it) => toMealItemCalcInput(it)),
        }));
        const summary = summarizeMealPlan(calcMeals, undefined, {
          kcal: plan.targetKcal,
          proteinG: plan.targetProteinG,
          carbsG: plan.targetCarbsG,
          fatG: plan.targetFatG,
          fiberG: plan.targetFiberG,
        });
        const shoppingList = buildShoppingList(calcMeals, 7);
        return { plan, calcMeals, summary, shoppingList };
      });

      const weights = computePlanVariantWeights(activePlans);
      const calcMealsById = new Map(planEntries.map((e) => [e.plan.id, e.calcMeals]));
      const weightedShoppingList = buildWeightedShoppingList(
        weights.map((w) => ({
          meals: calcMealsById.get(w.plan.id) || [],
          days: w.days,
        })),
      );
      const shoppingBreakdown = weights.map((w) => ({
        planId: w.plan.id,
        label: w.label,
        days: w.days,
      }));

      const latestUpdated = activePlans.reduce(
        (acc, p) => (p.updatedAt > acc ? p.updatedAt : acc),
        activePlans[0].updatedAt,
      );

      return {
        timezone: user?.timezone || "America/Sao_Paulo",
        plans: planEntries.map(({ plan, summary, shoppingList }) => ({
          plan,
          summary,
          shoppingList,
        })),
        weightedShoppingList,
        shoppingBreakdown,
        updatedAt: latestUpdated.toISOString(),
        cachedAt: new Date().toISOString(),
      };
    },
  );

  if (cached.plans.length === 0 || !cached.updatedAt) {
    return NextResponse.json(
      { plan: null, plans: [], defaultPlanId: null, weightedShoppingList: [] },
      { headers: { "X-Cache": hit ? "HIT" : "MISS" } },
    );
  }

  const todayWeekday = getWeekdayInTimezone(new Date(), cached.timezone);
  const selectedEntry =
    selectActiveMealPlanForWeekday(
      cached.plans.map((entry) => ({
        id: entry.plan.id,
        weekdays: entry.plan.weekdays,
        displayOrder: entry.plan.displayOrder,
        entry,
      })),
      todayWeekday,
    )?.entry || cached.plans[0];

  const updatedMs = new Date(cached.updatedAt).getTime();
  const etagSeed = `${cached.plans.map((p) => p.plan.id).join(",")}:${selectedEntry.plan.id}:w${todayWeekday}`;
  const etag = computeWeakEtag(etagSeed.length, updatedMs, etagSeed);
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
      {
        unchanged: true,
        planId: selectedEntry.plan.id,
        defaultPlanId: selectedEntry.plan.id,
        updatedAt: cached.updatedAt,
      },
      { headers },
    );
  }

  return NextResponse.json(
    {
      plan: selectedEntry.plan,
      summary: selectedEntry.summary,
      shoppingList: cached.weightedShoppingList,
      weightedShoppingList: cached.weightedShoppingList,
      shoppingBreakdown: cached.shoppingBreakdown,
      defaultPlanId: selectedEntry.plan.id,
      todayWeekday,
      plans: cached.plans.map((entry) => ({
        ...entry.plan,
        summary: entry.summary,
        shoppingList: entry.shoppingList,
      })),
      updatedAt: cached.updatedAt,
      cachedAt: cached.cachedAt,
    },
    { headers },
  );
}
