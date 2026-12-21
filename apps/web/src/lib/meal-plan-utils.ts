export type MealPlanStatus = "active" | "history" | "draft";

export interface MealPlanStatusInput {
  isActive: boolean;
  publishedAt?: string | Date | null;
}

export function getMealPlanStatus(plan: MealPlanStatusInput): MealPlanStatus {
  if (plan.isActive && plan.publishedAt) return "active";
  if (plan.publishedAt) return "history";
  return "draft";
}

export function sortPatientMealPlans<T extends { isActive: boolean; updatedAt?: string | Date; createdAt?: string | Date }>(
  plans: T[],
): T[] {
  return [...plans].sort((a, b) => {
    if (a.isActive !== b.isActive) return a.isActive ? -1 : 1;
    const ta = new Date(a.updatedAt ?? a.createdAt ?? 0).getTime();
    const tb = new Date(b.updatedAt ?? b.createdAt ?? 0).getTime();
    return tb - ta;
  });
}

/**
 * Formats a numeric quantity cleanly for pt-BR display without floating point noise
 * (e.g. 1 -> "1", 1.5 -> "1,5", 0.25 -> "0,25", 120 -> "120").
 */
export function formatQuantityPtBr(value: number): string {
  if (!Number.isFinite(value)) return "1";
  const rounded = Math.round(value * 100) / 100;
  if (Number.isInteger(rounded)) return String(rounded);
  return String(rounded).replace(".", ",");
}

/**
 * Parses user-typed quantity allowing both comma and dot decimal separators.
 * Returns null if the string is empty or not a valid positive number.
 */
export function parseFlexiblePositiveNumber(raw: string): number | null {
  const cleaned = raw.trim().replace(",", ".");
  if (!cleaned) return null;
  const parsed = Number(cleaned);
  if (!Number.isFinite(parsed) || parsed <= 0) return null;
  return Math.round(parsed * 100) / 100;
}

/**
 * Smart stepper for meal item quantities:
 * - In grams mode (no household measure): steps by 10g (or 5g when <= 50g), min 1g.
 * - In household measure mode: steps by 0.5 (or 0.25 when <= 1), min 0.25.
 */
export function stepMealQuantity(current: number, direction: -1 | 1, isGramsMode: boolean): number {
  const safe = Number.isFinite(current) && current > 0 ? current : isGramsMode ? 100 : 1;
  if (isGramsMode) {
    const step = direction < 0 ? (safe <= 50 ? 5 : 10) : safe < 50 ? 5 : 10;
    const next = Math.round((safe + direction * step) / step) * step;
    return Math.max(1, next);
  }
  const step = direction < 0 ? (safe <= 1 ? 0.25 : 0.5) : safe < 1 ? 0.25 : 0.5;
  const next = Math.round((safe + direction * step) * 4) / 4;
  return Math.max(0.25, next);
}

/**
 * Converts a measure + quantity into total grams (at least 1g).
 */
export function computeGramsForMeasure(quantity: number, measureGrams: number | null | undefined): number {
  if (!Number.isFinite(quantity) || quantity <= 0) return 1;
  if (!measureGrams || measureGrams <= 0) return Math.max(1, Math.round(quantity));
  return Math.max(1, Math.round(quantity * measureGrams));
}

/**
 * When switching an item to a new household measure, computes a natural quantity
 * (rounded to nearest 0.5, or 0.25 for small portions) that best preserves current grams.
 */
export function computeQuantityForMeasure(currentGrams: number, targetMeasureGrams: number): {
  quantity: number;
  grams: number;
} {
  if (!Number.isFinite(targetMeasureGrams) || targetMeasureGrams <= 0) {
    const g = Math.max(1, Math.round(currentGrams || 100));
    return { quantity: g, grams: g };
  }
  const raw = Math.max(0.25, (currentGrams || targetMeasureGrams) / targetMeasureGrams);
  const quantity = raw < 1 ? Math.max(0.25, Math.round(raw * 4) / 4) : Math.max(0.5, Math.round(raw * 2) / 2);
  return {
    quantity,
    grams: Math.max(1, Math.round(quantity * targetMeasureGrams)),
  };
}
