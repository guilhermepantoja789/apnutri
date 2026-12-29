export interface Micronutrients {
  calciumMg?: number;
  ironMg?: number;
  magnesiumMg?: number;
  potassiumMg?: number;
  zincMg?: number;
  vitaminCMg?: number;
  vitaminAUg?: number;
  thiamineMg?: number;
  riboflavinMg?: number;
  niacinMg?: number;
  vitaminB6Mg?: number;
  cholesterolMg?: number;
}

export interface FoodMeasureRef {
  id: string;
  label: string;
  grams: number;
  isDefault?: boolean;
}

export interface FoodNutrientsRef {
  id: string;
  name: string;
  category?: string;
  energyKcal: number;
  proteinG: number;
  carbsG: number;
  fatG: number;
  fiberG: number;
  sodiumMg?: number | null;
  micronutrients?: Micronutrients | unknown | null;
  measures?: FoodMeasureRef[];
}

export interface NutrientTotals {
  grams: number;
  energyKcal: number;
  proteinG: number;
  carbsG: number;
  fatG: number;
  fiberG: number;
  sodiumMg: number;
  calciumMg: number;
  ironMg: number;
  potassiumMg: number;
  vitaminCMg: number;
}

export interface MealItemCalcInput {
  food: FoodNutrientsRef;
  grams: number;
}

export interface MealCalcInput {
  id?: string;
  name: string;
  items: MealItemCalcInput[];
}

export interface PlanTargets {
  kcal?: number | null;
  proteinG?: number | null;
  carbsG?: number | null;
  fatG?: number | null;
  fiberG?: number | null;
}

function r1(n: number) {
  return Math.round(n * 10) / 10;
}

export function emptyTotals(): NutrientTotals {
  return {
    grams: 0,
    energyKcal: 0,
    proteinG: 0,
    carbsG: 0,
    fatG: 0,
    fiberG: 0,
    sodiumMg: 0,
    calciumMg: 0,
    ironMg: 0,
    potassiumMg: 0,
    vitaminCMg: 0,
  };
}

export function nutrientsForGrams(food: FoodNutrientsRef, grams: number): NutrientTotals {
  const factor = Math.max(0, grams) / 100;
  const micro =
    food.micronutrients && typeof food.micronutrients === "object"
      ? (food.micronutrients as Micronutrients)
      : {};
  return {
    grams: r1(grams),
    energyKcal: r1(food.energyKcal * factor),
    proteinG: r1(food.proteinG * factor),
    carbsG: r1(food.carbsG * factor),
    fatG: r1(food.fatG * factor),
    fiberG: r1((food.fiberG || 0) * factor),
    sodiumMg: r1((food.sodiumMg || 0) * factor),
    calciumMg: r1((micro.calciumMg || 0) * factor),
    ironMg: r1((micro.ironMg || 0) * factor),
    potassiumMg: r1((micro.potassiumMg || 0) * factor),
    vitaminCMg: r1((micro.vitaminCMg || 0) * factor),
  };
}

export function sumNutrients(items: MealItemCalcInput[]): NutrientTotals {
  const acc = emptyTotals();
  for (const item of items) {
    const n = nutrientsForGrams(item.food, item.grams);
    acc.grams += n.grams;
    acc.energyKcal += n.energyKcal;
    acc.proteinG += n.proteinG;
    acc.carbsG += n.carbsG;
    acc.fatG += n.fatG;
    acc.fiberG += n.fiberG;
    acc.sodiumMg += n.sodiumMg;
    acc.calciumMg += n.calciumMg;
    acc.ironMg += n.ironMg;
    acc.potassiumMg += n.potassiumMg;
    acc.vitaminCMg += n.vitaminCMg;
  }
  return {
    grams: r1(acc.grams),
    energyKcal: r1(acc.energyKcal),
    proteinG: r1(acc.proteinG),
    carbsG: r1(acc.carbsG),
    fatG: r1(acc.fatG),
    fiberG: r1(acc.fiberG),
    sodiumMg: r1(acc.sodiumMg),
    calciumMg: r1(acc.calciumMg),
    ironMg: r1(acc.ironMg),
    potassiumMg: r1(acc.potassiumMg),
    vitaminCMg: r1(acc.vitaminCMg),
  };
}

export interface MealPlanSummary {
  total: NutrientTotals;
  byMeal: Array<{ name: string; totals: NutrientTotals }>;
  macroPct: { protein: number; carbs: number; fat: number };
  perKg?: { protein: number; carbs: number; fat: number; kcal: number };
  adequacy?: {
    kcalPct?: number;
    proteinPct?: number;
    carbsPct?: number;
    fatPct?: number;
    fiberPct?: number;
  };
}

export function summarizeMealPlan(
  meals: MealCalcInput[],
  weightKg?: number | null,
  targets?: PlanTargets | null,
): MealPlanSummary {
  const byMeal = meals.map((m) => ({ name: m.name, totals: sumNutrients(m.items) }));
  const allItems = meals.flatMap((m) => m.items);
  const total = sumNutrients(allItems);
  const macroKcal = Math.max(1, total.proteinG * 4 + total.carbsG * 4 + total.fatG * 9);

  const macroPct = {
    protein: r1(((total.proteinG * 4) / macroKcal) * 100),
    carbs: r1(((total.carbsG * 4) / macroKcal) * 100),
    fat: r1(((total.fatG * 9) / macroKcal) * 100),
  };

  const perKg =
    weightKg && weightKg > 0
      ? {
          protein: Math.round((total.proteinG / weightKg) * 100) / 100,
          carbs: Math.round((total.carbsG / weightKg) * 100) / 100,
          fat: Math.round((total.fatG / weightKg) * 100) / 100,
          kcal: r1(total.energyKcal / weightKg),
        }
      : undefined;

  const pct = (actual: number, target?: number | null) =>
    target && target > 0 ? Math.round((actual / target) * 100) : undefined;

  const adequacy = targets
    ? {
        kcalPct: pct(total.energyKcal, targets.kcal),
        proteinPct: pct(total.proteinG, targets.proteinG),
        carbsPct: pct(total.carbsG, targets.carbsG),
        fatPct: pct(total.fatG, targets.fatG),
        fiberPct: pct(total.fiberG, targets.fiberG),
      }
    : undefined;

  return { total, byMeal, macroPct, perKg, adequacy };
}

export interface ShoppingListItem {
  foodId: string;
  name: string;
  category: string;
  totalGrams: number;
  displayAmount: string;
}

export interface ShoppingListGroup {
  category: string;
  items: ShoppingListItem[];
}

export function formatMass(grams: number): string {
  if (grams >= 1000) {
    const kg = Math.round((grams / 1000) * 100) / 100;
    return `${kg.toLocaleString("pt-BR")} kg`;
  }
  return `${Math.round(grams)} g`;
}

export interface WeightedShoppingVariant {
  meals: MealCalcInput[];
  days: number;
}

export function buildWeightedShoppingList(variants: WeightedShoppingVariant[]): ShoppingListGroup[] {
  const byFood = new Map<string, { foodId: string; name: string; category: string; totalGrams: number }>();

  for (const variant of variants) {
    const mult = Number.isFinite(variant.days) ? Math.max(0, variant.days) : 0;
    if (mult <= 0) continue;

    for (const meal of variant.meals) {
      for (const item of meal.items) {
        const prev = byFood.get(item.food.id);
        const added = item.grams * mult;
        if (prev) {
          prev.totalGrams += added;
        } else {
          byFood.set(item.food.id, {
            foodId: item.food.id,
            name: item.food.name,
            category: item.food.category || "Outros",
            totalGrams: added,
          });
        }
      }
    }
  }

  const grouped = new Map<string, ShoppingListItem[]>();
  for (const entry of byFood.values()) {
    const list = grouped.get(entry.category) || [];
    list.push({
      ...entry,
      totalGrams: Math.round(entry.totalGrams),
      displayAmount: formatMass(entry.totalGrams),
    });
    grouped.set(entry.category, list);
  }

  return [...grouped.entries()]
    .sort((a, b) => a[0].localeCompare(b[0], "pt-BR"))
    .map(([category, items]) => ({
      category,
      items: items.sort((a, b) => a.name.localeCompare(b.name, "pt-BR")),
    }));
}

export function buildShoppingList(meals: MealCalcInput[], days = 7): ShoppingListGroup[] {
  return buildWeightedShoppingList([{ meals, days: Math.max(1, days) }]);
}
