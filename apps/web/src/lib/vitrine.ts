import { z } from "zod";

export const RECOMMENDATION_CATEGORY_VALUES = [
  "SUPPLEMENT",
  "MEDICATION",
  "PHYTOTHERAPIC",
  "FOOD_PRODUCT",
  "ACCESSORY",
  "OTHER",
] as const;

export type RecommendationCategoryKey = (typeof RECOMMENDATION_CATEGORY_VALUES)[number];

export interface RecommendationCategoryMeta {
  id: RecommendationCategoryKey;
  label: string;
  pluralLabel: string;
  shortLabel: string;
  description: string;
  gradientClass: string;
  pillClass: string;
  requiresClinicalCaution: boolean;
  defaultCautionText: string | null;
}

export const RECOMMENDATION_CATEGORIES: readonly RecommendationCategoryMeta[] = [
  {
    id: "SUPPLEMENT",
    label: "Suplemento",
    pluralLabel: "Suplementos",
    shortLabel: "Suplemento",
    description: "Proteínas, creatina, vitaminas, minerais, ômega-3 e compostos ergogênicos.",
    gradientClass: "from-emerald-500/24 via-teal-400/15 to-lime-200/20",
    pillClass: "bg-emerald-50 text-emerald-900 border-emerald-200/80",
    requiresClinicalCaution: false,
    defaultCautionText: null,
  },
  {
    id: "MEDICATION",
    label: "Medicamento",
    pluralLabel: "Medicamentos",
    shortLabel: "Medicamento",
    description: "Medicamentos de referência ou prescritos em acompanhamento multidisciplinar.",
    gradientClass: "from-sky-500/22 via-blue-400/15 to-indigo-200/20",
    pillClass: "bg-sky-50 text-sky-900 border-sky-200/80",
    requiresClinicalCaution: true,
    defaultCautionText:
      "Medicamento de uso individualizado. Utilize apenas conforme prescrição profissional e não altere doses por conta própria.",
  },
  {
    id: "PHYTOTHERAPIC",
    label: "Fitoterápico / Manipulado",
    pluralLabel: "Fitoterápicos",
    shortLabel: "Fitoterápico",
    description: "Extratos padronizados, chás funcionais e fórmulas manipuladas recomendadas.",
    gradientClass: "from-lime-500/22 via-emerald-400/15 to-amber-200/20",
    pillClass: "bg-lime-50 text-lime-900 border-lime-200/80",
    requiresClinicalCaution: true,
    defaultCautionText:
      "Fitoterápicos e manipulados podem interagir com medicamentos ou condições clínicas. Confirme a indicação no seu acompanhamento.",
  },
  {
    id: "FOOD_PRODUCT",
    label: "Alimento / Funcional",
    pluralLabel: "Funcionais",
    shortLabel: "Funcional",
    description: "Snacks proteicos, bebidas vegetais, farinhas funcionais e itens de despensa aprovados.",
    gradientClass: "from-amber-400/25 via-orange-300/15 to-rose-200/20",
    pillClass: "bg-amber-50 text-amber-900 border-amber-200/80",
    requiresClinicalCaution: false,
    defaultCautionText: null,
  },
  {
    id: "ACCESSORY",
    label: "Acessório / Utensílio",
    pluralLabel: "Acessórios",
    shortLabel: "Acessório",
    description: "Balanças digitais, coqueteleiras, porta-cápsulas, garrafas térmicas e medidores.",
    gradientClass: "from-violet-400/22 via-purple-300/15 to-slate-200/20",
    pillClass: "bg-violet-50 text-violet-900 border-violet-200/80",
    requiresClinicalCaution: false,
    defaultCautionText: null,
  },
  {
    id: "OTHER",
    label: "Outra indicação",
    pluralLabel: "Outras",
    shortLabel: "Indicação",
    description: "Livros, parceiros da clínica, exames ou recomendações complementares.",
    gradientClass: "from-rose-400/20 via-amber-300/15 to-stone-200/20",
    pillClass: "bg-rose-50 text-rose-900 border-rose-200/80",
    requiresClinicalCaution: false,
    defaultCautionText: null,
  },
] as const;

export const RECOMMENDATION_CATEGORY_MAP: Record<RecommendationCategoryKey, RecommendationCategoryMeta> =
  Object.fromEntries(RECOMMENDATION_CATEGORIES.map((cat) => [cat.id, cat])) as Record<
    RecommendationCategoryKey,
    RecommendationCategoryMeta
  >;

export const VITRINE_TAG_PRESETS = [
  "Alta absorção",
  "Energia & disposição",
  "Hipertrofia",
  "Imunidade",
  "Intestino",
  "Sono & relaxamento",
  "Pele & cabelo",
  "Sem glúten",
  "Sem lactose",
  "Vegano",
  "Manipulado",
  "Uso contínuo",
] as const;

export const VITRINE_TIMING_PRESETS = [
  "Em jejum",
  "Café da manhã",
  "Com o almoço",
  "Pré-treino",
  "Pós-treino",
  "No jantar",
  "Antes de dormir",
  "Conforme prescrição",
] as const;

export const VITRINE_COVER_PATH_RE = /^\/api\/files\/vitrine\/[a-f0-9]{24}\.(?:png|jpe?g|webp)$/i;

function normalizeOptionalString(value: string | null | undefined): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : null;
}

const optionalTrimmedString = (maxLen: number) =>
  z
    .string()
    .trim()
    .max(maxLen)
    .nullable()
    .optional()
    .transform((v) => normalizeOptionalString(v));

export function isSafeHttpsUrl(value: string | null | undefined): boolean {
  if (!value) return true;
  try {
    const parsed = new URL(value);
    return parsed.protocol === "https:";
  } catch {
    return false;
  }
}

export const adminRecommendationSchema = z.object({
  title: z.string().trim().min(2, "Informe o nome do produto ou indicação (mínimo 2 caracteres)").max(140),
  brand: optionalTrimmedString(80),
  category: z.enum(RECOMMENDATION_CATEGORY_VALUES).default("SUPPLEMENT"),
  subtitle: optionalTrimmedString(160),
  description: z.string().trim().min(4, "Informe a descrição ou motivo da indicação").max(4000),
  dosageNote: optionalTrimmedString(500),
  timingLabel: optionalTrimmedString(80),
  cautionNote: optionalTrimmedString(800),
  coverPath: z
    .string()
    .trim()
    .max(255)
    .nullable()
    .optional()
    .transform((v) => normalizeOptionalString(v))
    .refine((v) => !v || VITRINE_COVER_PATH_RE.test(v), "Caminho da foto da vitrine inválido"),
  externalUrl: z
    .string()
    .trim()
    .max(500)
    .nullable()
    .optional()
    .transform((v) => normalizeOptionalString(v))
    .refine((v) => isSafeHttpsUrl(v), "O link externo deve ser uma URL HTTPS válida"),
  externalLabel: optionalTrimmedString(60),
  couponCode: z
    .string()
    .trim()
    .max(40)
    .nullable()
    .optional()
    .transform((v) => {
      const normalized = normalizeOptionalString(v);
      return normalized ? normalized.toUpperCase() : null;
    }),
  priceHint: optionalTrimmedString(60),
  tags: z
    .array(z.string().trim().min(1).max(40))
    .max(12)
    .default([])
    .transform((tags) => Array.from(new Set(tags.map((t) => t.trim()).filter(Boolean))).slice(0, 12)),
  featured: z.boolean().default(false),
  published: z.boolean().default(true),
  archived: z.boolean().default(false),
  sortOrder: z
    .union([z.number(), z.string(), z.null(), z.undefined()])
    .transform((v) => {
      if (v === null || v === undefined || v === "") return 0;
      const n = typeof v === "number" ? v : Number.parseInt(String(v), 10);
      return Number.isFinite(n) ? n : 0;
    })
    .refine((v) => Number.isInteger(v) && v >= -999 && v <= 9999, "Ordem inválida"),
});

export type AdminRecommendationInput = z.infer<typeof adminRecommendationSchema>;

export const quickPatchRecommendationSchema = z.object({
  featured: z.boolean().optional(),
  published: z.boolean().optional(),
  archived: z.boolean().optional(),
  sortOrder: z.number().int().min(-999).max(9999).optional(),
});

export interface VitrineFilterableItem {
  id: string;
  title: string;
  brand?: string | null;
  category: RecommendationCategoryKey;
  subtitle?: string | null;
  description: string;
  cautionNote?: string | null;
  couponCode?: string | null;
  tags: string[];
  featured: boolean;
  published?: boolean;
  archived?: boolean;
  sortOrder: number;
  createdAt?: string | Date;
  saved?: boolean;
}

function normalizeSearchText(text: string): string {
  return text
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim();
}

export function sortVitrineItems<T extends Pick<VitrineFilterableItem, "id" | "featured" | "sortOrder" | "createdAt">>(
  items: readonly T[],
): T[] {
  return [...items].sort((a, b) => {
    if (a.featured !== b.featured) return Number(b.featured) - Number(a.featured);
    if (a.sortOrder !== b.sortOrder) return a.sortOrder - b.sortOrder;
    const ta = a.createdAt ? new Date(a.createdAt).getTime() : 0;
    const tb = b.createdAt ? new Date(b.createdAt).getTime() : 0;
    if (ta !== tb) return tb - ta;
    return a.id.localeCompare(b.id);
  });
}

export function filterVitrineItems<T extends VitrineFilterableItem>(
  items: readonly T[],
  opts: {
    category?: RecommendationCategoryKey | "ALL" | "SAVED";
    query?: string;
  } = {},
): T[] {
  const category = opts.category ?? "ALL";
  const normalizedQuery = opts.query ? normalizeSearchText(opts.query) : "";

  return items.filter((item) => {
    if (category === "SAVED") {
      if (!item.saved) return false;
    } else if (category !== "ALL") {
      if (item.category !== category) return false;
    }

    if (!normalizedQuery) return true;

    const haystack = normalizeSearchText(
      [
        item.title,
        item.brand || "",
        item.subtitle || "",
        item.description,
        item.couponCode || "",
        RECOMMENDATION_CATEGORY_MAP[item.category]?.label || "",
        ...item.tags,
      ].join(" "),
    );

    return haystack.includes(normalizedQuery);
  });
}

/**
 * Returns the clinical caution note to display to patients.
 * Uses the custom caution note set by the nutritionist, or falls back to the
 * category safety disclaimer for medications & phytotherapics.
 */
export function getEffectiveCautionNote(item: {
  category: RecommendationCategoryKey;
  cautionNote?: string | null;
}): string | null {
  const custom = normalizeOptionalString(item.cautionNote);
  if (custom) return custom;
  return RECOMMENDATION_CATEGORY_MAP[item.category]?.defaultCautionText ?? null;
}
