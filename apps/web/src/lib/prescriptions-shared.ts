import { z } from "zod";
import { isSecretaryRole, isStaffRole, type AppRole } from "./admin-labels";

export type PrescriptionItemTypeKey = "SUPPLEMENT" | "COMPOUNDED" | "PHYTOTHERAPIC" | "OTHER";

export interface CompoundedActive {
  substance: string;
  dose: string;
}

export interface CompoundedComposition {
  actives: CompoundedActive[];
  pharmaceuticalForm?: string | null;
  excipient?: string | null;
}

export interface PrescriptionItemData {
  id?: string;
  type: PrescriptionItemTypeKey;
  name: string;
  composition?: CompoundedComposition | null;
  dose?: string | null;
  posology: string;
  timingLabel?: string | null;
  route?: string | null;
  quantityLabel?: string | null;
  duration?: string | null;
  suggestedBrand?: string | null;
  recommendationItemId?: string | null;
  notes?: string | null;
  sortOrder?: number;
}

export interface PrescriptionTypeMeta {
  value: PrescriptionItemTypeKey;
  label: string;
  shortLabel: string;
  badgeClass: string;
}

export const PRESCRIPTION_ITEM_TYPES: readonly PrescriptionTypeMeta[] = [
  {
    value: "SUPPLEMENT",
    label: "Suplemento Industrializado",
    shortLabel: "Suplemento",
    badgeClass: "bg-emerald-50 text-emerald-800 border-emerald-200/80",
  },
  {
    value: "COMPOUNDED",
    label: "Fórmula Manipulada",
    shortLabel: "Manipulado",
    badgeClass: "bg-violet-50 text-violet-800 border-violet-200/80",
  },
  {
    value: "PHYTOTHERAPIC",
    label: "Fitoterápico",
    shortLabel: "Fitoterápico",
    badgeClass: "bg-amber-50 text-amber-900 border-amber-200/80",
  },
  {
    value: "OTHER",
    label: "Outro / Orientação",
    shortLabel: "Outro",
    badgeClass: "bg-stone-100 text-stone-700 border-stone-200/80",
  },
];

export const PRESCRIPTION_ITEM_TYPE_MAP: Record<PrescriptionItemTypeKey, PrescriptionTypeMeta> = {
  SUPPLEMENT: PRESCRIPTION_ITEM_TYPES[0],
  COMPOUNDED: PRESCRIPTION_ITEM_TYPES[1],
  PHYTOTHERAPIC: PRESCRIPTION_ITEM_TYPES[2],
  OTHER: PRESCRIPTION_ITEM_TYPES[3],
};

export const PRESCRIPTION_TIMING_OPTIONS: readonly string[] = [
  "Jejum",
  "Café da manhã",
  "Lanche da manhã",
  "Almoço",
  "Lanche da tarde",
  "Pré-treino",
  "Pós-treino",
  "Jantar",
  "Antes de dormir",
  "Conforme orientação",
];

export const PRESCRIPTION_ROUTE_OPTIONS: readonly string[] = [
  "Oral",
  "Sublingual",
  "Tópica",
  "Inalatória",
  "Outra",
];

export const PHARMACEUTICAL_FORM_OPTIONS: readonly string[] = [
  "Cápsulas vegetais",
  "Cápsulas gelatinosas",
  "Cápsulas gastrorresistentes",
  "Sachês",
  "Gotas / Solução oral",
  "Pó",
  "Comprimidos",
  "Gomas",
  "Sublingual",
];

export const PRESCRIPTION_CLINICAL_GOALS: readonly string[] = [
  "Suporte Imunológico",
  "Sono & Ansiedade",
  "Hipertrofia",
  "SOP",
  "Saúde Intestinal",
  "Energia & Fadiga",
  "Saúde Feminina",
  "Emagrecimento",
  "Longevidade",
  "Outro",
];

export const PRESCRIPTION_UPLOAD_FOLDER = "prescriptions";

export const compoundedActiveSchema = z.object({
  substance: z.string().trim().min(1, "Nome do ativo obrigatório").max(160),
  dose: z.string().trim().min(1, "Dose do ativo obrigatória").max(80),
});

export const compoundedCompositionSchema = z.object({
  actives: z.array(compoundedActiveSchema).min(1, "Informe ao menos um ativo na fórmula").max(30),
  pharmaceuticalForm: z.string().trim().max(120).optional().nullable(),
  excipient: z.string().trim().max(200).optional().nullable(),
});

export const prescriptionItemInputSchema = z
  .object({
    type: z.enum(["SUPPLEMENT", "COMPOUNDED", "PHYTOTHERAPIC", "OTHER"]).default("SUPPLEMENT"),
    name: z.string().trim().min(1, "Nome do item obrigatório").max(180),
    composition: compoundedCompositionSchema.optional().nullable(),
    dose: z.string().trim().max(120).optional().nullable(),
    posology: z.string().trim().min(1, "Posologia obrigatória").max(500),
    timingLabel: z.string().trim().max(80).optional().nullable(),
    route: z.string().trim().max(60).optional().nullable(),
    quantityLabel: z.string().trim().max(120).optional().nullable(),
    duration: z.string().trim().max(100).optional().nullable(),
    suggestedBrand: z.string().trim().max(160).optional().nullable(),
    recommendationItemId: z.string().trim().max(80).optional().nullable(),
    notes: z.string().trim().max(500).optional().nullable(),
    sortOrder: z.coerce.number().int().min(0).max(500).optional(),
  })
  .superRefine((val, ctx) => {
    if (val.type === "COMPOUNDED") {
      if (
        !val.composition ||
        !Array.isArray(val.composition.actives) ||
        val.composition.actives.length === 0
      ) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["composition"],
          message: "Fórmula manipulada exige ao menos um ativo com dosagem",
        });
      }
    }
  });

export const createPrescriptionSchema = z.object({
  patientId: z.string().trim().min(1, "Paciente obrigatório"),
  appointmentId: z.string().trim().max(80).optional().nullable(),
  title: z.string().trim().min(2, "Título obrigatório").max(160),
  validityDays: z.coerce.number().int().min(1).max(730).optional().nullable(),
  validUntil: z.string().trim().max(40).optional().nullable(),
  durationLabel: z.string().trim().max(100).optional().nullable(),
  generalNotes: z.string().trim().max(3000).optional().nullable(),
  professionalName: z.string().trim().max(140).optional().nullable(),
  professionalCrn: z.string().trim().max(60).optional().nullable(),
  isActive: z.boolean().optional().default(true),
  items: z
    .array(prescriptionItemInputSchema)
    .min(1, "Adicione ao menos um item na prescrição")
    .max(50),
});

export const updatePrescriptionSchema = z.object({
  title: z.string().trim().min(2).max(160).optional(),
  appointmentId: z.string().trim().max(80).optional().nullable(),
  validityDays: z.coerce.number().int().min(1).max(730).optional().nullable(),
  validUntil: z.string().trim().max(40).optional().nullable(),
  durationLabel: z.string().trim().max(100).optional().nullable(),
  generalNotes: z.string().trim().max(3000).optional().nullable(),
  professionalName: z.string().trim().max(140).optional().nullable(),
  professionalCrn: z.string().trim().max(60).optional().nullable(),
  isActive: z.boolean().optional(),
  items: z.array(prescriptionItemInputSchema).min(1).max(50).optional(),
});

export const createPrescriptionTemplateSchema = z.object({
  title: z.string().trim().min(2, "Título obrigatório").max(160),
  clinicalGoal: z.string().trim().min(2, "Objetivo clínico obrigatório").max(100),
  description: z.string().trim().max(1200).optional().nullable(),
  generalNotes: z.string().trim().max(3000).optional().nullable(),
  active: z.boolean().optional().default(true),
  items: z
    .array(prescriptionItemInputSchema)
    .min(1, "Adicione ao menos um item ao template")
    .max(50),
});

export const updatePrescriptionTemplateSchema = z.object({
  title: z.string().trim().min(2).max(160).optional(),
  clinicalGoal: z.string().trim().min(2).max(100).optional(),
  description: z.string().trim().max(1200).optional().nullable(),
  generalNotes: z.string().trim().max(3000).optional().nullable(),
  active: z.boolean().optional(),
  items: z.array(prescriptionItemInputSchema).min(1).max(50).optional(),
});

export function normalizeComposition(raw: unknown): CompoundedComposition | null {
  if (!raw || typeof raw !== "object") return null;
  const obj = raw as Record<string, unknown>;
  const rawActives = Array.isArray(obj.actives) ? obj.actives : [];
  const actives: CompoundedActive[] = [];
  for (const entry of rawActives) {
    if (!entry || typeof entry !== "object") continue;
    const rec = entry as Record<string, unknown>;
    const substance = typeof rec.substance === "string" ? rec.substance.trim() : "";
    const dose = typeof rec.dose === "string" ? rec.dose.trim() : "";
    if (!substance && !dose) continue;
    actives.push({ substance, dose });
  }
  const pharmaceuticalForm =
    typeof obj.pharmaceuticalForm === "string" && obj.pharmaceuticalForm.trim()
      ? obj.pharmaceuticalForm.trim()
      : null;
  const excipient =
    typeof obj.excipient === "string" && obj.excipient.trim() ? obj.excipient.trim() : null;

  if (actives.length === 0 && !pharmaceuticalForm && !excipient) return null;
  return { actives, pharmaceuticalForm, excipient };
}

export function normalizeTemplateItems(raw: unknown): PrescriptionItemData[] {
  if (!Array.isArray(raw)) return [];
  const validTypes = new Set<PrescriptionItemTypeKey>([
    "SUPPLEMENT",
    "COMPOUNDED",
    "PHYTOTHERAPIC",
    "OTHER",
  ]);
  const items: PrescriptionItemData[] = [];
  raw.forEach((entry, index) => {
    if (!entry || typeof entry !== "object") return;
    const obj = entry as Record<string, unknown>;
    const name = typeof obj.name === "string" ? obj.name.trim() : "";
    const posology = typeof obj.posology === "string" ? obj.posology.trim() : "";
    if (!name) return;
    const rawType = typeof obj.type === "string" ? obj.type.toUpperCase() : "SUPPLEMENT";
    const type: PrescriptionItemTypeKey = validTypes.has(rawType as PrescriptionItemTypeKey)
      ? (rawType as PrescriptionItemTypeKey)
      : "SUPPLEMENT";

    const composition = normalizeComposition(obj.composition ?? obj.compositionJson);
    items.push({
      type,
      name,
      composition,
      dose: typeof obj.dose === "string" && obj.dose.trim() ? obj.dose.trim() : null,
      posology: posology || "Conforme orientação profissional.",
      timingLabel:
        typeof obj.timingLabel === "string" && obj.timingLabel.trim() ? obj.timingLabel.trim() : null,
      route: typeof obj.route === "string" && obj.route.trim() ? obj.route.trim() : "Oral",
      quantityLabel:
        typeof obj.quantityLabel === "string" && obj.quantityLabel.trim()
          ? obj.quantityLabel.trim()
          : null,
      duration: typeof obj.duration === "string" && obj.duration.trim() ? obj.duration.trim() : null,
      suggestedBrand:
        typeof obj.suggestedBrand === "string" && obj.suggestedBrand.trim()
          ? obj.suggestedBrand.trim()
          : null,
      recommendationItemId:
        typeof obj.recommendationItemId === "string" && obj.recommendationItemId.trim()
          ? obj.recommendationItemId.trim()
          : null,
      notes: typeof obj.notes === "string" && obj.notes.trim() ? obj.notes.trim() : null,
      sortOrder: typeof obj.sortOrder === "number" ? obj.sortOrder : index,
    });
  });
  return items;
}

/**
 * Deep-clones template items so applying a template into a patient prescription
 * allows unrestricted editing without mutating the source template object or actives.
 */
export function cloneTemplateItemsForPrescription(
  templateItems: readonly PrescriptionItemData[],
  startSortOrder = 0,
): PrescriptionItemData[] {
  return templateItems.map((item, idx) => ({
    type: item.type,
    name: item.name,
    composition: item.composition
      ? {
          actives: item.composition.actives.map((a) => ({
            substance: a.substance,
            dose: a.dose,
          })),
          pharmaceuticalForm: item.composition.pharmaceuticalForm ?? null,
          excipient: item.composition.excipient ?? null,
        }
      : null,
    dose: item.dose ?? null,
    posology: item.posology,
    timingLabel: item.timingLabel ?? null,
    route: item.route ?? "Oral",
    quantityLabel: item.quantityLabel ?? null,
    duration: item.duration ?? null,
    suggestedBrand: item.suggestedBrand ?? null,
    recommendationItemId: item.recommendationItemId ?? null,
    notes: item.notes ?? null,
    sortOrder: startSortOrder + idx,
  }));
}

export interface FormattedCompoundedSummary {
  activeLines: string[];
  formulationLine: string | null;
  dispenseLine: string | null;
}

/**
 * Formats a compounded formula into structured pharmacy-ready lines for UI & PDF.
 */
export function formatCompoundedFormulaLines(
  item: Pick<PrescriptionItemData, "composition" | "quantityLabel" | "dose">,
): FormattedCompoundedSummary {
  const composition = item.composition;
  const activeLines =
    composition?.actives
      ?.filter((a) => a.substance.trim())
      .map((a) => (a.dose.trim() ? `${a.substance.trim()} — ${a.dose.trim()}` : a.substance.trim())) || [];

  const formParts: string[] = [];
  if (composition?.pharmaceuticalForm?.trim()) {
    formParts.push(`Forma farmacêutica: ${composition.pharmaceuticalForm.trim()}`);
  }
  if (composition?.excipient?.trim()) {
    formParts.push(composition.excipient.trim());
  }
  const formulationLine = formParts.length > 0 ? formParts.join(" · ") : null;

  const dispenseParts: string[] = [];
  if (item.quantityLabel?.trim()) dispenseParts.push(item.quantityLabel.trim());
  if (item.dose?.trim()) dispenseParts.push(`Dose usual: ${item.dose.trim()}`);
  const dispenseLine = dispenseParts.length > 0 ? dispenseParts.join(" · ") : null;

  return { activeLines, formulationLine, dispenseLine };
}

export interface TimingGroup<T extends { timingLabel?: string | null }> {
  timing: string;
  order: number;
  items: T[];
}

const TIMING_ORDER_MAP = new Map<string, number>(
  PRESCRIPTION_TIMING_OPTIONS.map((label, idx) => [label.toLowerCase(), idx]),
);

/**
 * Groups prescribed items into ordered clinical schedule buckets (Jejum -> Antes de dormir)
 * for clear patient portal display.
 */
export function groupPrescriptionItemsByTiming<T extends { timingLabel?: string | null }>(
  items: readonly T[],
): TimingGroup<T>[] {
  const buckets = new Map<string, TimingGroup<T>>();

  for (const item of items) {
    const rawLabel = item.timingLabel?.trim() || "Conforme orientação";
    const key = rawLabel.toLowerCase();
    const order = TIMING_ORDER_MAP.has(key) ? TIMING_ORDER_MAP.get(key)! : 99;
    let bucket = buckets.get(key);
    if (!bucket) {
      bucket = { timing: rawLabel, order, items: [] };
      buckets.set(key, bucket);
    }
    bucket.items.push(item);
  }

  return Array.from(buckets.values()).sort((a, b) => {
    if (a.order !== b.order) return a.order - b.order;
    return a.timing.localeCompare(b.timing, "pt-BR");
  });
}

export function slugifyTemplateTitle(title: string): string {
  const base = title
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 64);
  return base || "template-formula";
}

export function computeValidUntilDate(
  issuedAt: Date,
  validityDays?: number | null,
  explicitValidUntil?: string | null,
): Date | null {
  if (explicitValidUntil?.trim()) {
    const trimmed = explicitValidUntil.trim();
    const parsed = /^\d{4}-\d{2}-\d{2}$/.test(trimmed)
      ? new Date(`${trimmed}T23:59:59.000Z`)
      : new Date(trimmed);
    if (!Number.isNaN(parsed.getTime())) return parsed;
  }
  if (validityDays && Number.isFinite(validityDays) && validityDays > 0) {
    return new Date(issuedAt.getTime() + validityDays * 86400_000);
  }
  return null;
}

export interface PrescriptionAuthActor {
  id: string;
  role: AppRole | string;
}

export function canAccessPrescription(
  actor: PrescriptionAuthActor,
  prescription: { patientId: string },
): boolean {
  if (isStaffRole(actor.role)) return true;
  if (isSecretaryRole(actor.role)) return false;
  return actor.id === prescription.patientId;
}
