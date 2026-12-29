import type { BiologicalSex } from "./energy";

export type LabResultStatus = "LOW" | "OPTIMAL" | "NORMAL" | "HIGH";

export interface BiomarkerRangeSpec {
  refMinMale?: number | null;
  refMaxMale?: number | null;
  refMinFemale?: number | null;
  refMaxFemale?: number | null;
  optMinMale?: number | null;
  optMaxMale?: number | null;
  optMinFemale?: number | null;
  optMaxFemale?: number | null;
}

export interface ResolvedBiomarkerRanges {
  refMin: number | null;
  refMax: number | null;
  optMin: number | null;
  optMax: number | null;
}

export interface LabExamPreset {
  key: string;
  label: string;
  description: string;
  defaultTitle: string;
  defaultIndication: string;
  biomarkerSlugs: string[];
  extraExamNames?: string[];
}

export interface LabExamOrderItem {
  slug?: string;
  name: string;
  acronym?: string;
  category?: string;
  note?: string;
}

export const LAB_RESULT_STATUS_META: Record<
  LabResultStatus,
  { label: string; shortLabel: string; tone: "low" | "optimal" | "normal" | "high" }
> = {
  LOW: { label: "Abaixo da referência", shortLabel: "Baixo", tone: "low" },
  OPTIMAL: { label: "Faixa funcional ótima", shortLabel: "Ótimo", tone: "optimal" },
  NORMAL: { label: "Dentro da referência", shortLabel: "Normal", tone: "normal" },
  HIGH: { label: "Acima da referência", shortLabel: "Alto", tone: "high" },
};

function isFiniteNumber(v: unknown): v is number {
  return typeof v === "number" && Number.isFinite(v);
}

/**
 * Resolves the effective laboratory reference range and functional/optimal range
 * for a given biological sex, gracefully falling back to the opposite sex range
 * when only one side is populated or when sex is unspecified.
 */
export function resolveBiomarkerRanges(
  biomarker: BiomarkerRangeSpec,
  sex?: BiologicalSex | string | null,
): ResolvedBiomarkerRanges {
  const isMale = sex === "MALE";

  const pick = (maleVal: number | null | undefined, femaleVal: number | null | undefined): number | null => {
    const primary = isMale ? maleVal : femaleVal;
    const fallback = isMale ? femaleVal : maleVal;
    if (isFiniteNumber(primary)) return primary;
    if (isFiniteNumber(fallback)) return fallback;
    return null;
  };

  return {
    refMin: pick(biomarker.refMinMale, biomarker.refMinFemale),
    refMax: pick(biomarker.refMaxMale, biomarker.refMaxFemale),
    optMin: pick(biomarker.optMinMale, biomarker.optMinFemale),
    optMax: pick(biomarker.optMaxMale, biomarker.optMaxFemale),
  };
}

/**
 * Deterministic biomarker classification against sex-specific laboratory reference
 * and functional/optimal ranges.
 *
 * Rules:
 * 1. Outside laboratory reference bounds -> `LOW` (< refMin) or `HIGH` (> refMax).
 * 2. Inside laboratory reference bounds AND inside functional/optimal bounds (when any
 *    optimal bound is configured) -> `OPTIMAL`.
 * 3. Otherwise -> `NORMAL`.
 */
export function classifyBiomarkerValue(
  value: number,
  biomarker: BiomarkerRangeSpec,
  sex?: BiologicalSex | string | null,
): LabResultStatus {
  if (!Number.isFinite(value)) {
    throw new Error("Valor do biomarcador inválido");
  }

  const { refMin, refMax, optMin, optMax } = resolveBiomarkerRanges(biomarker, sex);

  if (refMin !== null && value < refMin) {
    return "LOW";
  }
  if (refMax !== null && value > refMax) {
    return "HIGH";
  }

  const hasOptimalRange = optMin !== null || optMax !== null;
  if (hasOptimalRange) {
    const meetsMin = optMin === null || value >= optMin;
    const meetsMax = optMax === null || value <= optMax;
    if (meetsMin && meetsMax) {
      return "OPTIMAL";
    }
  }

  return "NORMAL";
}

/**
 * Formats a min/max range tuple into concise pt-BR clinical notation.
 */
export function formatBiomarkerRange(min: number | null, max: number | null, unit?: string): string {
  const suffix = unit ? ` ${unit}` : "";
  if (min !== null && max !== null) return `${min} – ${max}${suffix}`;
  if (min !== null) return `≥ ${min}${suffix}`;
  if (max !== null) return `≤ ${max}${suffix}`;
  return "—";
}

/**
 * Computes HOMA-IR from fasting glucose (mg/dL) and fasting insulin (µUI/mL).
 */
export function computeHomaIr(glucoseMgDl: number, insulinUuiMl: number): number | null {
  if (!Number.isFinite(glucoseMgDl) || !Number.isFinite(insulinUuiMl) || glucoseMgDl <= 0 || insulinUuiMl <= 0) {
    return null;
  }
  return Math.round(((glucoseMgDl * insulinUuiMl) / 405) * 100) / 100;
}

/**
 * Clinical exam order presets tailored to nutrition practice.
 */
export const LAB_EXAM_PRESETS: readonly LabExamPreset[] = [
  {
    key: "rotina_metabolica",
    label: "Rotina Metabólica",
    description: "Check-up bioquímico completo para avaliação nutricional inicial e seguimento metabólico.",
    defaultTitle: "Pedido de Exames — Rotina Metabólica",
    defaultIndication: "Avaliação nutricional, metabólica e rastreio de carências de micronutrientes.",
    biomarkerSlugs: [
      "hemoglobina",
      "hematocrito",
      "leucocitos",
      "plaquetas",
      "glicemia-jejum",
      "hemoglobina-glicada",
      "insulina-basal",
      "homa-ir",
      "colesterol-total",
      "hdl-colesterol",
      "ldl-colesterol",
      "triglicerideos",
      "tsh",
      "t4-livre",
      "vitamina-d",
      "vitamina-b12",
      "ferritina",
      "tgo-ast",
      "tgp-alt",
      "ggt",
      "creatinina",
      "acido-urico",
      "pcr-us",
    ],
    extraExamNames: ["Hemograma completo"],
  },
  {
    key: "esportiva",
    label: "Esportiva",
    description: "Painel voltado a desempenho, recuperação muscular, metabolismo energético e estoques de ferro.",
    defaultTitle: "Pedido de Exames — Avaliação Esportiva",
    defaultIndication: "Acompanhamento nutricional esportivo, avaliação de estoques de ferro, recuperação e perfil metabólico.",
    biomarkerSlugs: [
      "hemoglobina",
      "hematocrito",
      "glicemia-jejum",
      "insulina-basal",
      "colesterol-total",
      "hdl-colesterol",
      "ldl-colesterol",
      "triglicerideos",
      "tsh",
      "t4-livre",
      "vitamina-d",
      "vitamina-b12",
      "ferritina",
      "ferro-serico",
      "zinco-serico",
      "tgo-ast",
      "tgp-alt",
      "creatinina",
      "acido-urico",
      "pcr-us",
    ],
    extraExamNames: ["Hemograma completo", "CPK (Creatinofosfoquinase)"],
  },
  {
    key: "gestante",
    label: "Gestante",
    description: "Monitoramento nutricional materno: anemia, folato, tireoide, glicemia e vitamina D.",
    defaultTitle: "Pedido de Exames — Acompanhamento Gestacional",
    defaultIndication: "Acompanhamento nutricional na gestação com rastreio de anemia, folato, vitamina D, glicemia e função tireoidiana.",
    biomarkerSlugs: [
      "hemoglobina",
      "hematocrito",
      "plaquetas",
      "glicemia-jejum",
      "hemoglobina-glicada",
      "tsh",
      "t4-livre",
      "vitamina-d",
      "vitamina-b12",
      "ferritina",
      "ferro-serico",
      "acido-folico",
      "creatinina",
    ],
    extraExamNames: ["Hemograma completo"],
  },
  {
    key: "vegetariano",
    label: "Vegetariano",
    description: "Rastreio focado em vitamina B12, ferro, ferritina, folato, zinco, vitamina D e perfil lipídico.",
    defaultTitle: "Pedido de Exames — Perfil Vegetariano / Vegano",
    defaultIndication: "Acompanhamento nutricional em padrão alimentar vegetariano/vegano com monitoramento de B12, ferro, folato, zinco e vitamina D.",
    biomarkerSlugs: [
      "hemoglobina",
      "hematocrito",
      "vitamina-b12",
      "acido-folico",
      "ferritina",
      "ferro-serico",
      "vitamina-d",
      "zinco-serico",
      "glicemia-jejum",
      "colesterol-total",
      "hdl-colesterol",
      "ldl-colesterol",
      "triglicerideos",
      "tsh",
    ],
    extraExamNames: ["Hemograma completo", "Homocisteína"],
  },
];

export function getLabExamPreset(key: string | null | undefined): LabExamPreset | undefined {
  if (!key) return undefined;
  return LAB_EXAM_PRESETS.find((preset) => preset.key === key);
}
