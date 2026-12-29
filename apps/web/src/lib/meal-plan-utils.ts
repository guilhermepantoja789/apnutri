export type MealPlanStatus = "active" | "history" | "draft";

export interface MealPlanStatusInput {
  isActive: boolean;
  publishedAt?: string | Date | null;
}

export interface WeekdayOption {
  value: number;
  short: string;
  label: string;
}

/** 0 = Domingo .. 6 = Sábado (JavaScript Date.getDay() convention) */
export const WEEKDAY_OPTIONS: readonly WeekdayOption[] = [
  { value: 0, short: "Dom", label: "Domingo" },
  { value: 1, short: "Seg", label: "Segunda" },
  { value: 2, short: "Ter", label: "Terça" },
  { value: 3, short: "Qua", label: "Quarta" },
  { value: 4, short: "Qui", label: "Quinta" },
  { value: 5, short: "Sex", label: "Sexta" },
  { value: 6, short: "Sáb", label: "Sábado" },
] as const;

export const VARIANT_LABEL_PRESETS = [
  "Dia de Treino",
  "Dia de Descanso",
  "Dias Úteis",
  "Fim de Semana",
  "Carbo Alto",
  "Carbo Baixo",
] as const;

export function getMealPlanStatus(plan: MealPlanStatusInput): MealPlanStatus {
  if (plan.isActive && plan.publishedAt) return "active";
  if (plan.publishedAt) return "history";
  return "draft";
}

export function normalizeWeekdays(input?: number[] | null): number[] {
  if (!Array.isArray(input) || input.length === 0) return [];
  const valid = new Set<number>();
  for (const d of input) {
    if (typeof d === "number" && Number.isInteger(d) && d >= 0 && d <= 6) {
      valid.add(d);
    }
  }
  return [...valid].sort((a, b) => a - b);
}

export function getComplementaryWeekdays(weekdays?: number[] | null): number[] {
  const normalized = normalizeWeekdays(weekdays);
  if (normalized.length === 0 || normalized.length === 7) return [];
  const used = new Set(normalized);
  return [0, 1, 2, 3, 4, 5, 6].filter((d) => !used.has(d));
}

export function formatWeekdaysLabel(weekdays?: number[] | null): string {
  const days = normalizeWeekdays(weekdays);
  if (days.length === 0 || days.length === 7) return "Todos os dias";
  const key = days.join(",");
  if (key === "1,2,3,4,5") return "Seg a Sex";
  if (key === "0,6") return "Sáb e Dom";
  if (key === "1,2,3,4,5,6") return "Seg a Sáb";
  return days
    .map((d) => WEEKDAY_OPTIONS[d]?.short ?? "")
    .filter(Boolean)
    .join(", ");
}

export function getPlanVariantDisplayName(plan: { title: string; variantLabel?: string | null }): string {
  const label = plan.variantLabel?.trim();
  return label ? label : plan.title;
}

export function suggestCloneVariantLabel(sourceLabel?: string | null): string {
  const norm = (sourceLabel || "").trim().toLowerCase();
  if (norm.includes("treino")) return "Dia de Descanso";
  if (norm.includes("descanso")) return "Dia de Treino";
  if (norm.includes("úte") || norm.includes("ute")) return "Fim de Semana";
  if (norm.includes("fim de semana") || norm.includes("fds")) return "Dias Úteis";
  if (norm.includes("alto")) return "Carbo Baixo";
  if (norm.includes("baixo")) return "Carbo Alto";
  return "Dia de Descanso";
}

/**
 * Returns the 0..6 weekday (0=Sun..6=Sat) for `date` in the given IANA timezone.
 * Falls back safely to America/Sao_Paulo when timezone is missing or invalid.
 */
export function getWeekdayInTimezone(date: Date = new Date(), rawTimeZone?: string | null): number {
  const fallbackTz = "America/Sao_Paulo";
  let tz = rawTimeZone?.trim() || fallbackTz;
  try {
    const fmt = new Intl.DateTimeFormat("en-CA", {
      timeZone: tz,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    });
    const parts = Object.fromEntries(fmt.formatToParts(date).map((p) => [p.type, p.value]));
    return new Date(`${parts.year}-${parts.month}-${parts.day}T12:00:00Z`).getUTCDay();
  } catch {
    tz = fallbackTz;
    const fmt = new Intl.DateTimeFormat("en-CA", {
      timeZone: tz,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    });
    const parts = Object.fromEntries(fmt.formatToParts(date).map((p) => [p.type, p.value]));
    return new Date(`${parts.year}-${parts.month}-${parts.day}T12:00:00Z`).getUTCDay();
  }
}

export function getWeekdayFromIsoDate(isoDate: string): number {
  const parsed = new Date(`${isoDate}T12:00:00Z`);
  if (Number.isNaN(parsed.getTime())) return new Date().getDay();
  return parsed.getUTCDay();
}

export interface VariantSelectablePlan {
  id: string;
  weekdays?: number[] | null;
  displayOrder?: number | null;
}

/**
 * Selects the active meal plan matching `weekday` (0=Sun..6=Sat).
 * - Preserves exact single-plan legacy behavior.
 * - Matches plans whose `weekdays` include `weekday` (tie-broken by `displayOrder asc`).
 * - Falls back to the first plan without explicit weekdays (default routine), or lowest `displayOrder`.
 */
export function selectActiveMealPlanForWeekday<T extends VariantSelectablePlan>(plans: T[], weekday: number): T | null {
  if (plans.length === 0) return null;
  if (plans.length === 1) return plans[0];

  const normalizedDay = ((Math.trunc(weekday) % 7) + 7) % 7;
  const ordered = plans
    .map((plan, index) => ({ plan, index, order: plan.displayOrder ?? 0 }))
    .sort((a, b) => a.order - b.order || a.index - b.index)
    .map((entry) => entry.plan);

  const exact = ordered.find((p) => normalizeWeekdays(p.weekdays).includes(normalizedDay));
  if (exact) return exact;

  const wildcard = ordered.find((p) => normalizeWeekdays(p.weekdays).length === 0);
  return wildcard ?? ordered[0];
}

export interface PlanVariantWeight<T> {
  plan: T;
  days: number;
  label: string;
}

/**
 * Computes how many days in a 7-day week each active plan variant applies to,
 * guaranteeing total = 7 days for non-empty active plans.
 * - Single legacy plan (empty `weekdays`): weight = 7.
 * - Multi-variant with `weekdays` configured (e.g. 4 days Training + 3 days Rest): exact 4 and 3.
 * - Multi-variant where none has `weekdays`: distributes 7 days evenly across plans.
 */
export function computePlanVariantWeights<
  T extends VariantSelectablePlan & { title: string; variantLabel?: string | null },
>(plans: T[]): Array<PlanVariantWeight<T>> {
  if (plans.length === 0) return [];
  if (plans.length === 1) {
    return [{ plan: plans[0], days: 7, label: getPlanVariantDisplayName(plans[0]) }];
  }

  const ordered = plans
    .map((plan, index) => ({ plan, index, order: plan.displayOrder ?? 0 }))
    .sort((a, b) => a.order - b.order || a.index - b.index)
    .map((entry) => entry.plan);

  const anyHasWeekdays = ordered.some((p) => normalizeWeekdays(p.weekdays).length > 0);
  const counts = new Map<string, number>();
  for (const p of ordered) counts.set(p.id, 0);

  if (!anyHasWeekdays) {
    const base = Math.floor(7 / ordered.length);
    const rem = 7 % ordered.length;
    ordered.forEach((p, idx) => {
      counts.set(p.id, base + (idx < rem ? 1 : 0));
    });
  } else {
    for (let day = 0; day < 7; day++) {
      const winner = selectActiveMealPlanForWeekday(ordered, day);
      if (winner) {
        counts.set(winner.id, (counts.get(winner.id) || 0) + 1);
      }
    }
  }

  return ordered.map((plan) => ({
    plan,
    days: counts.get(plan.id) || 0,
    label: getPlanVariantDisplayName(plan),
  }));
}

export function formatShoppingBreakdown(weights: Array<{ label: string; days: number }>): string {
  return weights
    .filter((w) => w.days > 0)
    .map((w) => `${w.days}× ${w.label}`)
    .join(" + ");
}

export function sortPatientMealPlans<
  T extends { isActive: boolean; displayOrder?: number | null; updatedAt?: string | Date; createdAt?: string | Date },
>(plans: T[]): T[] {
  return [...plans].sort((a, b) => {
    if (a.isActive !== b.isActive) return a.isActive ? -1 : 1;
    if (a.isActive && b.isActive) {
      const oa = a.displayOrder ?? 0;
      const ob = b.displayOrder ?? 0;
      if (oa !== ob) return oa - ob;
    }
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
