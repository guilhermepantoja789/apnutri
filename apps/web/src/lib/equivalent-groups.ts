import type { FoodNutrientsRef, MealItemCalcInput, MealItemCalcMode } from "@apnutri/nutrition";

export interface EquivalentGroupFoodExample {
  id: string;
  name: string;
  category?: string | null;
  imagePath?: string | null;
  measureLabel: string;
  grams: number;
  kcal: number;
}

export interface EquivalentPortionEstimate {
  kcal: number;
  proteinG: number;
  carbsG: number;
  fatG: number;
  fiberG: number;
}

export interface EquivalentGroupOption {
  id: string;
  slug: string;
  name: string;
  primaryMacro: string;
  sortOrder?: number;
  portionEstimate: EquivalentPortionEstimate;
  examples: EquivalentGroupFoodExample[];
}

export interface RawSubstitutionGroupWithFoods {
  id: string;
  slug: string;
  name: string;
  primaryMacro: string;
  sortOrder?: number;
  foods?: Array<{
    id: string;
    name: string;
    category?: string | null;
    imagePath?: string | null;
    energyKcal: number;
    proteinG: number;
    carbsG: number;
    fatG: number;
    fiberG: number;
    measures?: Array<{ label: string; grams: number; isDefault?: boolean }>;
  }>;
}

const FALLBACK_PORTION_BY_SLUG: Record<string, EquivalentPortionEstimate> = {
  "cereais-tuberculos": { kcal: 150, proteinG: 3.5, carbsG: 32, fatG: 0.8, fiberG: 2.5 },
  leguminosas: { kcal: 110, proteinG: 7, carbsG: 19, fatG: 0.6, fiberG: 6 },
  "proteinas-magras": { kcal: 160, proteinG: 28, carbsG: 0, fatG: 5, fiberG: 0 },
  "ovos-laticinios": { kcal: 120, proteinG: 9, carbsG: 6, fatG: 6.5, fiberG: 0 },
  frutas: { kcal: 70, proteinG: 1, carbsG: 17, fatG: 0.3, fiberG: 2.5 },
  hortalicas: { kcal: 25, proteinG: 1.5, carbsG: 4.5, fatG: 0.2, fiberG: 2 },
  "gorduras-oleaginosas": { kcal: 90, proteinG: 1.5, carbsG: 1.5, fatG: 9, fiberG: 0.8 },
  outros: { kcal: 100, proteinG: 4, carbsG: 14, fatG: 3, fiberG: 1 },
};

function r1(n: number): number {
  return Math.round(n * 10) / 10;
}

export function computeSubstitutionGroupPortionEstimate(
  group: RawSubstitutionGroupWithFoods,
): EquivalentGroupOption {
  const foods = group.foods ?? [];
  const examples: EquivalentGroupFoodExample[] = [];

  let sumKcal = 0;
  let sumProt = 0;
  let sumCarb = 0;
  let sumFat = 0;
  let sumFiber = 0;
  let count = 0;

  for (const f of foods.slice(0, 10)) {
    const defaultMeasure =
      f.measures?.find((m) => m.isDefault && m.grams > 0) ||
      f.measures?.find((m) => m.grams > 0) ||
      null;
    const grams = defaultMeasure ? defaultMeasure.grams : 100;
    const factor = grams / 100;
    const kcal = f.energyKcal * factor;

    sumKcal += kcal;
    sumProt += f.proteinG * factor;
    sumCarb += f.carbsG * factor;
    sumFat += f.fatG * factor;
    sumFiber += (f.fiberG || 0) * factor;
    count++;

    examples.push({
      id: f.id,
      name: f.name,
      category: f.category ?? null,
      imagePath: f.imagePath ?? null,
      measureLabel: defaultMeasure ? `1 × ${defaultMeasure.label}` : "100g",
      grams: Math.round(grams),
      kcal: Math.round(kcal),
    });
  }

  const fallback = FALLBACK_PORTION_BY_SLUG[group.slug] ?? FALLBACK_PORTION_BY_SLUG.outros;
  const portionEstimate: EquivalentPortionEstimate =
    count > 0
      ? {
          kcal: r1(sumKcal / count),
          proteinG: r1(sumProt / count),
          carbsG: r1(sumCarb / count),
          fatG: r1(sumFat / count),
          fiberG: r1(sumFiber / count),
        }
      : fallback;

  return {
    id: group.id,
    slug: group.slug,
    name: group.name,
    primaryMacro: group.primaryMacro,
    sortOrder: group.sortOrder,
    portionEstimate,
    examples,
  };
}

export function scaleEquivalentEstimate(
  perPortion: EquivalentPortionEstimate,
  portions: number,
): EquivalentPortionEstimate {
  const safePortions = Number.isFinite(portions) && portions > 0 ? portions : 0;
  return {
    kcal: r1(perPortion.kcal * safePortions),
    proteinG: r1(perPortion.proteinG * safePortions),
    carbsG: r1(perPortion.carbsG * safePortions),
    fatG: r1(perPortion.fatG * safePortions),
    fiberG: r1(perPortion.fiberG * safePortions),
  };
}

export function toMealItemCalcInput(item: {
  mode?: MealItemCalcMode | string | null;
  food?: FoodNutrientsRef | null;
  qualitativeText?: string | null;
  grams?: number | null;
  quantity?: number | null;
  estimatedKcal?: number | null;
  estimatedProteinG?: number | null;
  estimatedCarbsG?: number | null;
  estimatedFatG?: number | null;
  estimatedFiberG?: number | null;
  substitutionGroup?: RawSubstitutionGroupWithFoods | null;
}): MealItemCalcInput {
  const mode = (item.mode || "QUANTITATIVE") as MealItemCalcMode;
  if (mode === "QUALITATIVE") {
    return { mode: "QUALITATIVE", food: null, grams: 0 };
  }
  if (mode === "EQUIVALENT_GROUP") {
    const hasExplicitEstimate =
      item.estimatedKcal !== null && item.estimatedKcal !== undefined;
    if (hasExplicitEstimate) {
      return {
        mode: "EQUIVALENT_GROUP",
        food: null,
        grams: 0,
        estimatedMacros: {
          energyKcal: item.estimatedKcal ?? 0,
          proteinG: item.estimatedProteinG ?? 0,
          carbsG: item.estimatedCarbsG ?? 0,
          fatG: item.estimatedFatG ?? 0,
          fiberG: item.estimatedFiberG ?? 0,
        },
      };
    }
    if (item.substitutionGroup) {
      const opt = computeSubstitutionGroupPortionEstimate(item.substitutionGroup);
      const scaled = scaleEquivalentEstimate(opt.portionEstimate, item.quantity ?? 1);
      return {
        mode: "EQUIVALENT_GROUP",
        food: null,
        grams: 0,
        estimatedMacros: {
          energyKcal: scaled.kcal,
          proteinG: scaled.proteinG,
          carbsG: scaled.carbsG,
          fatG: scaled.fatG,
          fiberG: scaled.fiberG,
        },
      };
    }
    return { mode: "EQUIVALENT_GROUP", food: null, grams: 0 };
  }
  return {
    mode: "QUANTITATIVE",
    food: item.food ?? null,
    grams: item.grams ?? 0,
  };
}

export function formatPortionsLabel(quantity: number): string {
  const rounded = Math.round(quantity * 100) / 100;
  const formatted = Number.isInteger(rounded)
    ? String(rounded)
    : rounded.toLocaleString("pt-BR", { maximumFractionDigits: 2 });
  return `${formatted} ${rounded === 1 ? "porção" : "porções"}`;
}
