import { z } from "zod";

export const MEAL_SLOT_VALUES = [
  "BREAKFAST",
  "MORNING_SNACK",
  "LUNCH",
  "AFTERNOON_SNACK",
  "DINNER",
  "SUPPER",
] as const;

export type MealSlotKey = (typeof MEAL_SLOT_VALUES)[number];

export interface MealSlotMeta {
  id: MealSlotKey;
  label: string;
  shortLabel: string;
  timeWindow: string;
  diaryMealName: string;
  gradientClass: string;
  accentPillClass: string;
}

export const MEAL_SLOTS: readonly MealSlotMeta[] = [
  {
    id: "BREAKFAST",
    label: "Café da manhã",
    shortLabel: "Café",
    timeWindow: "06:00 – 09:30",
    diaryMealName: "Café da manhã",
    gradientClass: "from-amber-400/25 via-orange-300/15 to-rose-200/20",
    accentPillClass: "bg-amber-50 text-amber-900 border-amber-200/80",
  },
  {
    id: "MORNING_SNACK",
    label: "Lanche da manhã",
    shortLabel: "Colação",
    timeWindow: "09:30 – 11:30",
    diaryMealName: "Lanche da manhã",
    gradientClass: "from-lime-400/20 via-emerald-300/15 to-teal-200/20",
    accentPillClass: "bg-lime-50 text-lime-900 border-lime-200/80",
  },
  {
    id: "LUNCH",
    label: "Almoço",
    shortLabel: "Almoço",
    timeWindow: "11:30 – 15:00",
    diaryMealName: "Almoço",
    gradientClass: "from-emerald-500/22 via-teal-400/15 to-amber-200/20",
    accentPillClass: "bg-emerald-50 text-emerald-900 border-emerald-200/80",
  },
  {
    id: "AFTERNOON_SNACK",
    label: "Lanche da tarde",
    shortLabel: "Lanche",
    timeWindow: "15:00 – 18:00",
    diaryMealName: "Lanche da tarde",
    gradientClass: "from-orange-400/22 via-amber-300/15 to-yellow-200/20",
    accentPillClass: "bg-orange-50 text-orange-900 border-orange-200/80",
  },
  {
    id: "DINNER",
    label: "Jantar",
    shortLabel: "Jantar",
    timeWindow: "18:00 – 21:00",
    diaryMealName: "Jantar",
    gradientClass: "from-indigo-400/20 via-sky-300/15 to-emerald-200/20",
    accentPillClass: "bg-indigo-50 text-indigo-900 border-indigo-200/80",
  },
  {
    id: "SUPPER",
    label: "Ceia",
    shortLabel: "Ceia",
    timeWindow: "21:00 – 23:30",
    diaryMealName: "Ceia",
    gradientClass: "from-violet-400/20 via-purple-300/15 to-slate-200/20",
    accentPillClass: "bg-violet-50 text-violet-900 border-violet-200/80",
  },
] as const;

export const MEAL_SLOT_MAP: Record<MealSlotKey, MealSlotMeta> = Object.fromEntries(
  MEAL_SLOTS.map((slot) => [slot.id, slot]),
) as Record<MealSlotKey, MealSlotMeta>;

export const DISH_TAG_PRESETS = [
  "Rico em proteína",
  "Rápido",
  "Alta saciedade",
  "Baixo carboidrato",
  "Sem glúten",
  "Sem lactose",
  "Vegetariano",
  "Pré-treino",
  "Pós-treino",
  "Rico em fibras",
] as const;

/**
 * Formats a Date into `YYYY-MM-DD` in the clinic timezone (default: America/Sao_Paulo).
 */
export function getLocalDateKey(date: Date = new Date(), timeZone = "America/Sao_Paulo"): string {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(date);
  const year = parts.find((p) => p.type === "year")?.value || "2026";
  const month = parts.find((p) => p.type === "month")?.value || "01";
  const day = parts.find((p) => p.type === "day")?.value || "01";
  return `${year}-${month}-${day}`;
}

/**
 * Returns the most contextually relevant MealSlot for the given clock time.
 */
export function getCurrentMealSlot(date: Date = new Date(), timeZone = "America/Sao_Paulo"): MealSlotKey {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone,
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).formatToParts(date);
  const hour = Number(parts.find((p) => p.type === "hour")?.value ?? 12);
  const minute = Number(parts.find((p) => p.type === "minute")?.value ?? 0);
  const mins = hour * 60 + minute;

  if (mins >= 5 * 60 && mins < 9 * 60 + 30) return "BREAKFAST";
  if (mins >= 9 * 60 + 30 && mins < 11 * 60 + 30) return "MORNING_SNACK";
  if (mins >= 11 * 60 + 30 && mins < 15 * 60) return "LUNCH";
  if (mins >= 15 * 60 && mins < 18 * 60) return "AFTERNOON_SNACK";
  if (mins >= 18 * 60 && mins < 21 * 60) return "DINNER";
  return "SUPPER";
}

export interface DishIngredientNutrition {
  grams: number;
  energyKcal: number;
  proteinG: number;
  carbsG: number;
  fatG: number;
  fiberG: number;
  sodiumMg?: number | null;
  sugarG?: number | null;
  saturatedFatG?: number | null;
}

export interface ComputedDishNutrition {
  totalGrams: number;
  energyKcal: number;
  proteinG: number;
  carbsG: number;
  fatG: number;
  fiberG: number;
  sodiumMg: number | null;
  sugarG: number | null;
  saturatedFatG: number | null;
}

function round1(value: number): number {
  return Math.round(value * 10) / 10;
}

/**
 * Aggregates ingredient nutrition and divides by servings (default 1) to produce
 * clean per-serving values for the dish card.
 */
export function computeNutritionFromIngredients(
  ingredients: DishIngredientNutrition[],
  servings = 1,
): ComputedDishNutrition {
  const safeServings = Number.isFinite(servings) && servings > 0 ? servings : 1;

  let grams = 0;
  let kcal = 0;
  let protein = 0;
  let carbs = 0;
  let fat = 0;
  let fiber = 0;
  let sodium = 0;
  let hasSodium = false;
  let sugar = 0;
  let hasSugar = false;
  let satFat = 0;
  let hasSatFat = false;

  for (const item of ingredients) {
    grams += Math.max(0, Number(item.grams) || 0);
    kcal += Math.max(0, Number(item.energyKcal) || 0);
    protein += Math.max(0, Number(item.proteinG) || 0);
    carbs += Math.max(0, Number(item.carbsG) || 0);
    fat += Math.max(0, Number(item.fatG) || 0);
    fiber += Math.max(0, Number(item.fiberG) || 0);
    if (item.sodiumMg !== null && item.sodiumMg !== undefined && Number.isFinite(item.sodiumMg)) {
      sodium += Math.max(0, item.sodiumMg);
      hasSodium = true;
    }
    if (item.sugarG !== null && item.sugarG !== undefined && Number.isFinite(item.sugarG)) {
      sugar += Math.max(0, item.sugarG);
      hasSugar = true;
    }
    if (item.saturatedFatG !== null && item.saturatedFatG !== undefined && Number.isFinite(item.saturatedFatG)) {
      satFat += Math.max(0, item.saturatedFatG);
      hasSatFat = true;
    }
  }

  return {
    totalGrams: round1(grams / safeServings),
    energyKcal: Math.round(kcal / safeServings),
    proteinG: round1(protein / safeServings),
    carbsG: round1(carbs / safeServings),
    fatG: round1(fat / safeServings),
    fiberG: round1(fiber / safeServings),
    sodiumMg: hasSodium ? Math.round(sodium / safeServings) : null,
    sugarG: hasSugar ? round1(sugar / safeServings) : null,
    saturatedFatG: hasSatFat ? round1(satFat / safeServings) : null,
  };
}

/**
 * Deterministic string hash (FNV-1a 32-bit) for stable daily archive rotation.
 */
function hashString(input: string): number {
  let hash = 0x811c9dc5;
  for (let i = 0; i < input.length; i += 1) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return hash >>> 0;
}

export interface DailyMenuDishCandidate {
  id: string;
  kind: string;
  mealSlot: MealSlotKey | string | null;
  pinned: boolean;
  published: boolean;
  archived: boolean;
  createdAt?: Date | string;
}

export interface DailyMealSlotRecommendation<T extends DailyMenuDishCandidate> {
  slot: MealSlotKey;
  meta: MealSlotMeta;
  featured: T | null;
  alternatives: T[];
  totalActive: number;
}

/**
 * Builds the daily recommendation menu for all 6 meal slots from the active archive.
 * - Filters strictly to active (`published && !archived && kind === "DISH"`) posts.
 * - Prioritizes `pinned` dishes for a slot; otherwise rotates deterministically by `dateKey + slot`.
 * - Returns both the featured recommendation of the day and all other active alternatives in that slot.
 */
export function buildDailyRecommendationMenu<T extends DailyMenuDishCandidate>(
  posts: T[],
  dateKey: string,
): DailyMealSlotRecommendation<T>[] {
  const bySlot = new Map<MealSlotKey, T[]>();
  for (const slot of MEAL_SLOT_VALUES) {
    bySlot.set(slot, []);
  }

  for (const post of posts) {
    if (post.kind !== "DISH" || !post.published || post.archived) continue;
    if (!post.mealSlot || !(post.mealSlot in MEAL_SLOT_MAP)) continue;
    bySlot.get(post.mealSlot as MealSlotKey)!.push(post);
  }

  return MEAL_SLOTS.map((meta) => {
    const slotItems = bySlot.get(meta.id) || [];
    if (slotItems.length === 0) {
      return {
        slot: meta.id,
        meta,
        featured: null,
        alternatives: [],
        totalActive: 0,
      };
    }

    // Stable base ordering by id so daily rotation doesn't jitter when other queries vary
    const stablePool = [...slotItems].sort((a, b) => a.id.localeCompare(b.id));
    const pinnedPool = stablePool.filter((item) => item.pinned);
    const pickPool = pinnedPool.length > 0 ? pinnedPool : stablePool;

    const index = hashString(`${dateKey}:${meta.id}`) % pickPool.length;
    const featured = pickPool[index];

    const alternatives = slotItems
      .filter((item) => item.id !== featured.id)
      .sort((a, b) => {
        if (a.pinned !== b.pinned) return Number(b.pinned) - Number(a.pinned);
        const ta = a.createdAt ? new Date(a.createdAt).getTime() : 0;
        const tb = b.createdAt ? new Date(b.createdAt).getTime() : 0;
        return tb - ta;
      });

    return {
      slot: meta.id,
      meta,
      featured,
      alternatives,
      totalActive: slotItems.length,
    };
  });
}

const optionalNonNegNumber = z
  .union([z.number(), z.string(), z.null(), z.undefined()])
  .transform((val) => {
    if (val === null || val === undefined || val === "") return null;
    const n = typeof val === "number" ? val : Number(String(val).replace(",", "."));
    return Number.isFinite(n) ? n : Number.NaN;
  })
  .refine((val) => val === null || (Number.isFinite(val) && val >= 0 && val <= 100000), {
    message: "Valor nutricional inválido",
  });

const optionalPosInt = z
  .union([z.number(), z.string(), z.null(), z.undefined()])
  .transform((val) => {
    if (val === null || val === undefined || val === "") return null;
    const n = typeof val === "number" ? val : Number.parseInt(String(val), 10);
    return Number.isFinite(n) ? n : Number.NaN;
  })
  .refine((val) => val === null || (Number.isInteger(val) && val >= 1 && val <= 1440), {
    message: "Valor inteiro inválido",
  });

export const feedPostIngredientInputSchema = z.object({
  foodId: z.string().trim().min(1).max(64).nullable().optional(),
  measureId: z.string().trim().min(1).max(64).nullable().optional(),
  label: z.string().trim().min(1, "Nome do ingrediente obrigatório").max(160),
  measureLabel: z.string().trim().max(80).nullable().optional(),
  quantity: z.number().positive().max(1000).default(1),
  grams: z.number().positive().max(10000).default(100),
  energyKcal: z.number().min(0).max(50000).default(0),
  proteinG: z.number().min(0).max(5000).default(0),
  carbsG: z.number().min(0).max(5000).default(0),
  fatG: z.number().min(0).max(5000).default(0),
  fiberG: z.number().min(0).max(5000).default(0),
  sodiumMg: z.number().min(0).max(50000).nullable().optional(),
  sugarG: z.number().min(0).max(5000).nullable().optional(),
  saturatedFatG: z.number().min(0).max(5000).nullable().optional(),
});

export const adminFeedPostSchema = z
  .object({
    title: z.string().trim().min(2, "Informe um título (mínimo 2 caracteres)").max(140),
    bodyMd: z.string().trim().min(2, "Informe a descrição ou modo de preparo").max(8000),
    kind: z.enum(["DISH", "TIP", "RECIPE", "VIDEO", "NOTICE"]).default("DISH"),
    mealSlot: z.enum(MEAL_SLOT_VALUES).nullable().optional(),
    coverPath: z
      .string()
      .trim()
      .max(255)
      .nullable()
      .optional()
      .refine(
        (v) => !v || /^\/api\/files\/feed\/[a-f0-9]{24}\.(?:png|jpe?g|webp)$/i.test(v),
        "Caminho de imagem de capa inválido",
      ),
    videoUrl: z
      .string()
      .trim()
      .max(500)
      .nullable()
      .optional()
      .refine((v) => {
        if (!v) return true;
        try {
          const parsed = new URL(v);
          return parsed.protocol === "https:";
        } catch {
          return false;
        }
      }, "A URL de vídeo deve ser um link HTTPS válido"),
    pinned: z.boolean().default(false),
    published: z.boolean().default(true),
    archived: z.boolean().default(false),
    portionLabel: z.string().trim().max(100).nullable().optional(),
    servings: optionalPosInt.optional(),
    prepTimeMin: optionalPosInt.optional(),
    totalGrams: optionalNonNegNumber.optional(),
    energyKcal: optionalNonNegNumber.optional(),
    proteinG: optionalNonNegNumber.optional(),
    carbsG: optionalNonNegNumber.optional(),
    fatG: optionalNonNegNumber.optional(),
    fiberG: optionalNonNegNumber.optional(),
    sodiumMg: optionalNonNegNumber.optional(),
    sugarG: optionalNonNegNumber.optional(),
    saturatedFatG: optionalNonNegNumber.optional(),
    tags: z
      .array(z.string().trim().min(1).max(40))
      .max(12)
      .default([]),
    ingredients: z.array(feedPostIngredientInputSchema).max(40).default([]),
  })
  .superRefine((data, ctx) => {
    if (data.kind === "DISH" && !data.mealSlot) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["mealSlot"],
        message: "Selecione a refeição do dia para o prato recomendado.",
      });
    }
  });

export type AdminFeedPostInput = z.infer<typeof adminFeedPostSchema>;
