import { nutrientsForGrams, type FoodMeasureRef, type FoodNutrientsRef, type NutrientTotals } from "./macros";
import { evaluateFoodForRegion, type FoodRegionalScope } from "./regionalization";

export type SubstitutionMode = "kcal" | "protein" | "carbs" | "fat";

export interface SubstitutionResult {
  foodId: string;
  foodName: string;
  mode: SubstitutionMode;
  exactGrams: number;
  grams: number;
  measure?: {
    id: string;
    label: string;
    quantity: number;
    gramsPerUnit: number;
  };
  deltaPct: number;
  totals: NutrientTotals;
}

function pickValue(food: FoodNutrientsRef, mode: SubstitutionMode): number {
  switch (mode) {
    case "protein":
      return food.proteinG;
    case "carbs":
      return food.carbsG;
    case "fat":
      return food.fatG;
    default:
      return food.energyKcal;
  }
}

export function detectPredominantMode(food: FoodNutrientsRef): SubstitutionMode {
  const pKcal = food.proteinG * 4;
  const cKcal = food.carbsG * 4;
  const fKcal = food.fatG * 9;
  const max = Math.max(pKcal, cKcal, fKcal);
  if (max <= 0) return "kcal";
  if (pKcal === max && pKcal / Math.max(1, food.energyKcal) >= 0.35) return "protein";
  if (cKcal === max && cKcal / Math.max(1, food.energyKcal) >= 0.45) return "carbs";
  if (fKcal === max && fKcal / Math.max(1, food.energyKcal) >= 0.45) return "fat";
  return "kcal";
}

function roundPracticalHalf(n: number): number {
  if (n < 0.75) return 0.5;
  return Math.round(n * 2) / 2;
}

function chooseBestMeasure(measures: FoodMeasureRef[] | undefined, targetGrams: number) {
  if (!measures || measures.length === 0) return undefined;
  let best:
    | { id: string; label: string; quantity: number; gramsPerUnit: number; effectiveGrams: number; errorPct: number; score: number }
    | undefined;

  for (const m of measures) {
    if (!Number.isFinite(m.grams) || m.grams <= 0) continue;
    const rawQty = targetGrams / m.grams;
    if (rawQty < 0.35 || rawQty > 12) continue;
    const quantity = roundPracticalHalf(rawQty);
    const effectiveGrams = Math.round(quantity * m.grams * 10) / 10;
    const errorPct = Math.abs(effectiveGrams - targetGrams) / Math.max(1, targetGrams);
    const preferencePenalty = m.isDefault ? -0.02 : 0;
    const score = errorPct + preferencePenalty;
    if (!best || score < best.score) {
      best = {
        id: m.id,
        label: m.label,
        quantity,
        gramsPerUnit: m.grams,
        effectiveGrams,
        errorPct,
        score,
      };
    }
  }

  if (best && best.errorPct <= 0.18) {
    return best;
  }
  return undefined;
}

export function calculateSubstitution(
  sourceFood: FoodNutrientsRef,
  sourceGrams: number,
  targetFood: FoodNutrientsRef,
  mode?: SubstitutionMode,
): SubstitutionResult | null {
  const effectiveMode = mode || detectPredominantMode(sourceFood);
  const sourcePer100 = pickValue(sourceFood, effectiveMode);
  const targetPer100 = pickValue(targetFood, effectiveMode);

  if (sourcePer100 <= 0 || targetPer100 <= 0) {
    if (effectiveMode !== "kcal" && sourceFood.energyKcal > 0 && targetFood.energyKcal > 0) {
      return calculateSubstitution(sourceFood, sourceGrams, targetFood, "kcal");
    }
    return null;
  }

  const targetNutrientAmount = (sourcePer100 * sourceGrams) / 100;
  const exactGrams = Math.round((targetNutrientAmount / targetPer100) * 100 * 10) / 10;

  if (exactGrams < 5 || exactGrams > 1500) return null;

  const chosen = chooseBestMeasure(targetFood.measures, exactGrams);
  const grams = chosen ? chosen.effectiveGrams : Math.round(exactGrams / 5) * 5 || Math.round(exactGrams);
  const actualAmount = (targetPer100 * grams) / 100;
  const deltaPct = Math.round(((actualAmount - targetNutrientAmount) / targetNutrientAmount) * 1000) / 10;

  return {
    foodId: targetFood.id,
    foodName: targetFood.name,
    mode: effectiveMode,
    exactGrams,
    grams,
    measure: chosen
      ? {
          id: chosen.id,
          label: chosen.label,
          quantity: chosen.quantity,
          gramsPerUnit: chosen.gramsPerUnit,
        }
      : undefined,
    deltaPct,
    totals: nutrientsForGrams(targetFood, grams),
  };
}

export function suggestSubstitutions(
  sourceFood: FoodNutrientsRef,
  sourceGrams: number,
  candidates: FoodNutrientsRef[],
  mode?: SubstitutionMode,
  limit = 6,
  opts?: { region?: FoodRegionalScope | null },
): SubstitutionResult[] {
  const region = opts?.region ?? null;
  const results: Array<{ sub: SubstitutionResult; regionalScore: number; isAvoided: boolean }> = [];
  for (const c of candidates) {
    if (c.id === sourceFood.id) continue;
    const sub = calculateSubstitution(sourceFood, sourceGrams, c, mode);
    if (!sub) continue;
    if (region) {
      const evalRes = evaluateFoodForRegion({ name: c.name, category: c.category }, region);
      results.push({ sub, regionalScore: evalRes.score, isAvoided: evalRes.isAvoided });
    } else {
      results.push({ sub, regionalScore: 0, isAvoided: false });
    }
  }

  const nonAvoided = region ? results.filter((r) => !r.isAvoided) : results;
  const pool = region && nonAvoided.length >= Math.min(limit, 3) ? nonAvoided : results;

  return pool
    .sort((a, b) => {
      if (region) {
        const aTopTier = a.regionalScore >= 85 ? 0 : a.regionalScore >= 0 ? 1 : 2;
        const bTopTier = b.regionalScore >= 85 ? 0 : b.regionalScore >= 0 ? 1 : 2;
        if (aTopTier !== bTopTier) return aTopTier - bTopTier;
      }
      const aHasMeasure = a.sub.measure ? 0 : 1;
      const bHasMeasure = b.sub.measure ? 0 : 1;
      if (aHasMeasure !== bHasMeasure) return aHasMeasure - bHasMeasure;
      if (region) {
        // Blend nutritional closeness (deltaPct) with regional suitability subtly
        const aRank = Math.abs(a.sub.deltaPct) - a.regionalScore * 0.12;
        const bRank = Math.abs(b.sub.deltaPct) - b.regionalScore * 0.12;
        if (Math.abs(aRank - bRank) > 0.01) return aRank - bRank;
      }
      return Math.abs(a.sub.deltaPct) - Math.abs(b.sub.deltaPct);
    })
    .slice(0, limit)
    .map((r) => r.sub);
}
