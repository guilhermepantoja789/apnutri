/**
 * IOM / NASEM Dietary Reference Intakes (DRIs) by biological sex and age bracket.
 * Covers the 13 core micronutrients / bioactive components tracked across TACO / IBGE / USDA foods.
 */

export type DriSex = "MALE" | "FEMALE";

export type DriAgeBracket =
  | "1-3"
  | "4-8"
  | "9-13"
  | "14-18"
  | "19-30"
  | "31-50"
  | "51-70"
  | "71+";

export type DriReferenceKind = "RDA" | "AI";

export type DriNutrientKey =
  | "calciumMg"
  | "ironMg"
  | "magnesiumMg"
  | "potassiumMg"
  | "zincMg"
  | "sodiumMg"
  | "vitaminCMg"
  | "vitaminAUg"
  | "thiamineMg"
  | "riboflavinMg"
  | "niacinMg"
  | "vitaminB6Mg"
  | "fiberG";

export interface DriNutrientReference {
  key: DriNutrientKey;
  label: string;
  unit: string;
  referenceKind: DriReferenceKind;
  rdaOrAi: number;
  ear?: number;
  ul?: number;
}

export interface DriProfile {
  sex: DriSex;
  ageYears: number;
  bracket: DriAgeBracket;
  nutrients: Record<DriNutrientKey, DriNutrientReference>;
}

export type DriStatus = "low" | "adequate" | "above_ul";

export interface DriEvaluationItem extends DriNutrientReference {
  intake: number;
  adequacyPct: number;
  ulPct?: number;
  status: DriStatus;
}

export interface DriEvaluationResult {
  profile: DriProfile;
  items: DriEvaluationItem[];
  summary: {
    totalCount: number;
    adequateCount: number;
    lowCount: number;
    aboveUlCount: number;
  };
}

export const DRI_NUTRIENT_ORDER: readonly DriNutrientKey[] = [
  "fiberG",
  "calciumMg",
  "ironMg",
  "magnesiumMg",
  "potassiumMg",
  "zincMg",
  "sodiumMg",
  "vitaminCMg",
  "vitaminAUg",
  "thiamineMg",
  "riboflavinMg",
  "niacinMg",
  "vitaminB6Mg",
] as const;

export const DRI_AGE_BRACKETS: readonly DriAgeBracket[] = [
  "1-3",
  "4-8",
  "9-13",
  "14-18",
  "19-30",
  "31-50",
  "51-70",
  "71+",
] as const;

interface RawDriSpec {
  rdaOrAi: number;
  ear?: number;
  ul?: number;
}

interface NutrientMeta {
  label: string;
  unit: string;
  referenceKind: DriReferenceKind;
  bySexAndBracket: Record<DriSex, Record<DriAgeBracket, RawDriSpec>>;
}

function sameBothSexes(table: Record<DriAgeBracket, RawDriSpec>): Record<DriSex, Record<DriAgeBracket, RawDriSpec>> {
  return { MALE: table, FEMALE: table };
}

const DRI_TABLES: Record<DriNutrientKey, NutrientMeta> = {
  calciumMg: {
    label: "Cálcio",
    unit: "mg",
    referenceKind: "RDA",
    bySexAndBracket: {
      MALE: {
        "1-3": { rdaOrAi: 700, ear: 500, ul: 2500 },
        "4-8": { rdaOrAi: 1000, ear: 800, ul: 2500 },
        "9-13": { rdaOrAi: 1300, ear: 1100, ul: 3000 },
        "14-18": { rdaOrAi: 1300, ear: 1100, ul: 3000 },
        "19-30": { rdaOrAi: 1000, ear: 800, ul: 2500 },
        "31-50": { rdaOrAi: 1000, ear: 800, ul: 2500 },
        "51-70": { rdaOrAi: 1000, ear: 800, ul: 2000 },
        "71+": { rdaOrAi: 1200, ear: 1000, ul: 2000 },
      },
      FEMALE: {
        "1-3": { rdaOrAi: 700, ear: 500, ul: 2500 },
        "4-8": { rdaOrAi: 1000, ear: 800, ul: 2500 },
        "9-13": { rdaOrAi: 1300, ear: 1100, ul: 3000 },
        "14-18": { rdaOrAi: 1300, ear: 1100, ul: 3000 },
        "19-30": { rdaOrAi: 1000, ear: 800, ul: 2500 },
        "31-50": { rdaOrAi: 1000, ear: 800, ul: 2500 },
        "51-70": { rdaOrAi: 1200, ear: 1000, ul: 2000 },
        "71+": { rdaOrAi: 1200, ear: 1000, ul: 2000 },
      },
    },
  },
  ironMg: {
    label: "Ferro",
    unit: "mg",
    referenceKind: "RDA",
    bySexAndBracket: {
      MALE: {
        "1-3": { rdaOrAi: 7, ear: 3, ul: 40 },
        "4-8": { rdaOrAi: 10, ear: 4.1, ul: 40 },
        "9-13": { rdaOrAi: 8, ear: 5.9, ul: 40 },
        "14-18": { rdaOrAi: 11, ear: 7.7, ul: 45 },
        "19-30": { rdaOrAi: 8, ear: 6, ul: 45 },
        "31-50": { rdaOrAi: 8, ear: 6, ul: 45 },
        "51-70": { rdaOrAi: 8, ear: 6, ul: 45 },
        "71+": { rdaOrAi: 8, ear: 6, ul: 45 },
      },
      FEMALE: {
        "1-3": { rdaOrAi: 7, ear: 3, ul: 40 },
        "4-8": { rdaOrAi: 10, ear: 4.1, ul: 40 },
        "9-13": { rdaOrAi: 8, ear: 5.7, ul: 40 },
        "14-18": { rdaOrAi: 15, ear: 7.9, ul: 45 },
        "19-30": { rdaOrAi: 18, ear: 8.1, ul: 45 },
        "31-50": { rdaOrAi: 18, ear: 8.1, ul: 45 },
        "51-70": { rdaOrAi: 8, ear: 5, ul: 45 },
        "71+": { rdaOrAi: 8, ear: 5, ul: 45 },
      },
    },
  },
  magnesiumMg: {
    label: "Magnésio",
    unit: "mg",
    referenceKind: "RDA",
    bySexAndBracket: {
      MALE: {
        "1-3": { rdaOrAi: 80, ear: 65 },
        "4-8": { rdaOrAi: 130, ear: 110 },
        "9-13": { rdaOrAi: 240, ear: 200 },
        "14-18": { rdaOrAi: 410, ear: 340 },
        "19-30": { rdaOrAi: 400, ear: 330 },
        "31-50": { rdaOrAi: 420, ear: 350 },
        "51-70": { rdaOrAi: 420, ear: 350 },
        "71+": { rdaOrAi: 420, ear: 350 },
      },
      FEMALE: {
        "1-3": { rdaOrAi: 80, ear: 65 },
        "4-8": { rdaOrAi: 130, ear: 110 },
        "9-13": { rdaOrAi: 240, ear: 200 },
        "14-18": { rdaOrAi: 360, ear: 300 },
        "19-30": { rdaOrAi: 310, ear: 255 },
        "31-50": { rdaOrAi: 320, ear: 265 },
        "51-70": { rdaOrAi: 320, ear: 265 },
        "71+": { rdaOrAi: 320, ear: 265 },
      },
    },
  },
  potassiumMg: {
    label: "Potássio",
    unit: "mg",
    referenceKind: "AI",
    bySexAndBracket: {
      MALE: {
        "1-3": { rdaOrAi: 2000 },
        "4-8": { rdaOrAi: 2300 },
        "9-13": { rdaOrAi: 2500 },
        "14-18": { rdaOrAi: 3000 },
        "19-30": { rdaOrAi: 3400 },
        "31-50": { rdaOrAi: 3400 },
        "51-70": { rdaOrAi: 3400 },
        "71+": { rdaOrAi: 3400 },
      },
      FEMALE: {
        "1-3": { rdaOrAi: 2000 },
        "4-8": { rdaOrAi: 2300 },
        "9-13": { rdaOrAi: 2300 },
        "14-18": { rdaOrAi: 2300 },
        "19-30": { rdaOrAi: 2600 },
        "31-50": { rdaOrAi: 2600 },
        "51-70": { rdaOrAi: 2600 },
        "71+": { rdaOrAi: 2600 },
      },
    },
  },
  zincMg: {
    label: "Zinco",
    unit: "mg",
    referenceKind: "RDA",
    bySexAndBracket: {
      MALE: {
        "1-3": { rdaOrAi: 3, ear: 2.5, ul: 7 },
        "4-8": { rdaOrAi: 5, ear: 4, ul: 12 },
        "9-13": { rdaOrAi: 8, ear: 7, ul: 23 },
        "14-18": { rdaOrAi: 11, ear: 8.5, ul: 34 },
        "19-30": { rdaOrAi: 11, ear: 9.4, ul: 40 },
        "31-50": { rdaOrAi: 11, ear: 9.4, ul: 40 },
        "51-70": { rdaOrAi: 11, ear: 9.4, ul: 40 },
        "71+": { rdaOrAi: 11, ear: 9.4, ul: 40 },
      },
      FEMALE: {
        "1-3": { rdaOrAi: 3, ear: 2.5, ul: 7 },
        "4-8": { rdaOrAi: 5, ear: 4, ul: 12 },
        "9-13": { rdaOrAi: 8, ear: 7, ul: 23 },
        "14-18": { rdaOrAi: 9, ear: 7.3, ul: 34 },
        "19-30": { rdaOrAi: 8, ear: 6.8, ul: 40 },
        "31-50": { rdaOrAi: 8, ear: 6.8, ul: 40 },
        "51-70": { rdaOrAi: 8, ear: 6.8, ul: 40 },
        "71+": { rdaOrAi: 8, ear: 6.8, ul: 40 },
      },
    },
  },
  sodiumMg: {
    label: "Sódio",
    unit: "mg",
    referenceKind: "AI",
    bySexAndBracket: sameBothSexes({
      "1-3": { rdaOrAi: 800, ul: 1200 },
      "4-8": { rdaOrAi: 1000, ul: 1500 },
      "9-13": { rdaOrAi: 1200, ul: 1800 },
      "14-18": { rdaOrAi: 1500, ul: 2300 },
      "19-30": { rdaOrAi: 1500, ul: 2300 },
      "31-50": { rdaOrAi: 1500, ul: 2300 },
      "51-70": { rdaOrAi: 1500, ul: 2300 },
      "71+": { rdaOrAi: 1500, ul: 2300 },
    }),
  },
  vitaminCMg: {
    label: "Vitamina C",
    unit: "mg",
    referenceKind: "RDA",
    bySexAndBracket: {
      MALE: {
        "1-3": { rdaOrAi: 15, ear: 13, ul: 400 },
        "4-8": { rdaOrAi: 25, ear: 22, ul: 650 },
        "9-13": { rdaOrAi: 45, ear: 39, ul: 1200 },
        "14-18": { rdaOrAi: 75, ear: 63, ul: 1800 },
        "19-30": { rdaOrAi: 90, ear: 75, ul: 2000 },
        "31-50": { rdaOrAi: 90, ear: 75, ul: 2000 },
        "51-70": { rdaOrAi: 90, ear: 75, ul: 2000 },
        "71+": { rdaOrAi: 90, ear: 75, ul: 2000 },
      },
      FEMALE: {
        "1-3": { rdaOrAi: 15, ear: 13, ul: 400 },
        "4-8": { rdaOrAi: 25, ear: 22, ul: 650 },
        "9-13": { rdaOrAi: 45, ear: 39, ul: 1200 },
        "14-18": { rdaOrAi: 65, ear: 56, ul: 1800 },
        "19-30": { rdaOrAi: 75, ear: 60, ul: 2000 },
        "31-50": { rdaOrAi: 75, ear: 60, ul: 2000 },
        "51-70": { rdaOrAi: 75, ear: 60, ul: 2000 },
        "71+": { rdaOrAi: 75, ear: 60, ul: 2000 },
      },
    },
  },
  vitaminAUg: {
    label: "Vitamina A",
    unit: "µg",
    referenceKind: "RDA",
    bySexAndBracket: {
      MALE: {
        "1-3": { rdaOrAi: 300, ear: 210, ul: 600 },
        "4-8": { rdaOrAi: 400, ear: 275, ul: 900 },
        "9-13": { rdaOrAi: 600, ear: 445, ul: 1700 },
        "14-18": { rdaOrAi: 900, ear: 630, ul: 2800 },
        "19-30": { rdaOrAi: 900, ear: 625, ul: 3000 },
        "31-50": { rdaOrAi: 900, ear: 625, ul: 3000 },
        "51-70": { rdaOrAi: 900, ear: 625, ul: 3000 },
        "71+": { rdaOrAi: 900, ear: 625, ul: 3000 },
      },
      FEMALE: {
        "1-3": { rdaOrAi: 300, ear: 210, ul: 600 },
        "4-8": { rdaOrAi: 400, ear: 275, ul: 900 },
        "9-13": { rdaOrAi: 600, ear: 420, ul: 1700 },
        "14-18": { rdaOrAi: 700, ear: 485, ul: 2800 },
        "19-30": { rdaOrAi: 700, ear: 500, ul: 3000 },
        "31-50": { rdaOrAi: 700, ear: 500, ul: 3000 },
        "51-70": { rdaOrAi: 700, ear: 500, ul: 3000 },
        "71+": { rdaOrAi: 700, ear: 500, ul: 3000 },
      },
    },
  },
  thiamineMg: {
    label: "Tiamina (B1)",
    unit: "mg",
    referenceKind: "RDA",
    bySexAndBracket: {
      MALE: {
        "1-3": { rdaOrAi: 0.5, ear: 0.4 },
        "4-8": { rdaOrAi: 0.6, ear: 0.5 },
        "9-13": { rdaOrAi: 0.9, ear: 0.7 },
        "14-18": { rdaOrAi: 1.2, ear: 1.0 },
        "19-30": { rdaOrAi: 1.2, ear: 1.0 },
        "31-50": { rdaOrAi: 1.2, ear: 1.0 },
        "51-70": { rdaOrAi: 1.2, ear: 1.0 },
        "71+": { rdaOrAi: 1.2, ear: 1.0 },
      },
      FEMALE: {
        "1-3": { rdaOrAi: 0.5, ear: 0.4 },
        "4-8": { rdaOrAi: 0.6, ear: 0.5 },
        "9-13": { rdaOrAi: 0.9, ear: 0.7 },
        "14-18": { rdaOrAi: 1.0, ear: 0.9 },
        "19-30": { rdaOrAi: 1.1, ear: 0.9 },
        "31-50": { rdaOrAi: 1.1, ear: 0.9 },
        "51-70": { rdaOrAi: 1.1, ear: 0.9 },
        "71+": { rdaOrAi: 1.1, ear: 0.9 },
      },
    },
  },
  riboflavinMg: {
    label: "Riboflavina (B2)",
    unit: "mg",
    referenceKind: "RDA",
    bySexAndBracket: {
      MALE: {
        "1-3": { rdaOrAi: 0.5, ear: 0.4 },
        "4-8": { rdaOrAi: 0.6, ear: 0.5 },
        "9-13": { rdaOrAi: 0.9, ear: 0.8 },
        "14-18": { rdaOrAi: 1.3, ear: 1.1 },
        "19-30": { rdaOrAi: 1.3, ear: 1.1 },
        "31-50": { rdaOrAi: 1.3, ear: 1.1 },
        "51-70": { rdaOrAi: 1.3, ear: 1.1 },
        "71+": { rdaOrAi: 1.3, ear: 1.1 },
      },
      FEMALE: {
        "1-3": { rdaOrAi: 0.5, ear: 0.4 },
        "4-8": { rdaOrAi: 0.6, ear: 0.5 },
        "9-13": { rdaOrAi: 0.9, ear: 0.8 },
        "14-18": { rdaOrAi: 1.0, ear: 0.9 },
        "19-30": { rdaOrAi: 1.1, ear: 0.9 },
        "31-50": { rdaOrAi: 1.1, ear: 0.9 },
        "51-70": { rdaOrAi: 1.1, ear: 0.9 },
        "71+": { rdaOrAi: 1.1, ear: 0.9 },
      },
    },
  },
  niacinMg: {
    label: "Niacina (B3)",
    unit: "mg",
    referenceKind: "RDA",
    bySexAndBracket: {
      MALE: {
        "1-3": { rdaOrAi: 6, ear: 5, ul: 10 },
        "4-8": { rdaOrAi: 8, ear: 6, ul: 15 },
        "9-13": { rdaOrAi: 12, ear: 9, ul: 20 },
        "14-18": { rdaOrAi: 16, ear: 12, ul: 30 },
        "19-30": { rdaOrAi: 16, ear: 12, ul: 35 },
        "31-50": { rdaOrAi: 16, ear: 12, ul: 35 },
        "51-70": { rdaOrAi: 16, ear: 12, ul: 35 },
        "71+": { rdaOrAi: 16, ear: 12, ul: 35 },
      },
      FEMALE: {
        "1-3": { rdaOrAi: 6, ear: 5, ul: 10 },
        "4-8": { rdaOrAi: 8, ear: 6, ul: 15 },
        "9-13": { rdaOrAi: 12, ear: 9, ul: 20 },
        "14-18": { rdaOrAi: 14, ear: 11, ul: 30 },
        "19-30": { rdaOrAi: 14, ear: 11, ul: 35 },
        "31-50": { rdaOrAi: 14, ear: 11, ul: 35 },
        "51-70": { rdaOrAi: 14, ear: 11, ul: 35 },
        "71+": { rdaOrAi: 14, ear: 11, ul: 35 },
      },
    },
  },
  vitaminB6Mg: {
    label: "Vitamina B6",
    unit: "mg",
    referenceKind: "RDA",
    bySexAndBracket: {
      MALE: {
        "1-3": { rdaOrAi: 0.5, ear: 0.4, ul: 30 },
        "4-8": { rdaOrAi: 0.6, ear: 0.5, ul: 40 },
        "9-13": { rdaOrAi: 1.0, ear: 0.8, ul: 60 },
        "14-18": { rdaOrAi: 1.3, ear: 1.1, ul: 80 },
        "19-30": { rdaOrAi: 1.3, ear: 1.1, ul: 100 },
        "31-50": { rdaOrAi: 1.3, ear: 1.1, ul: 100 },
        "51-70": { rdaOrAi: 1.7, ear: 1.4, ul: 100 },
        "71+": { rdaOrAi: 1.7, ear: 1.4, ul: 100 },
      },
      FEMALE: {
        "1-3": { rdaOrAi: 0.5, ear: 0.4, ul: 30 },
        "4-8": { rdaOrAi: 0.6, ear: 0.5, ul: 40 },
        "9-13": { rdaOrAi: 1.0, ear: 0.8, ul: 60 },
        "14-18": { rdaOrAi: 1.2, ear: 1.0, ul: 80 },
        "19-30": { rdaOrAi: 1.3, ear: 1.1, ul: 100 },
        "31-50": { rdaOrAi: 1.3, ear: 1.1, ul: 100 },
        "51-70": { rdaOrAi: 1.5, ear: 1.3, ul: 100 },
        "71+": { rdaOrAi: 1.5, ear: 1.3, ul: 100 },
      },
    },
  },
  fiberG: {
    label: "Fibras",
    unit: "g",
    referenceKind: "AI",
    bySexAndBracket: {
      MALE: {
        "1-3": { rdaOrAi: 19 },
        "4-8": { rdaOrAi: 25 },
        "9-13": { rdaOrAi: 31 },
        "14-18": { rdaOrAi: 38 },
        "19-30": { rdaOrAi: 38 },
        "31-50": { rdaOrAi: 38 },
        "51-70": { rdaOrAi: 30 },
        "71+": { rdaOrAi: 30 },
      },
      FEMALE: {
        "1-3": { rdaOrAi: 19 },
        "4-8": { rdaOrAi: 25 },
        "9-13": { rdaOrAi: 26 },
        "14-18": { rdaOrAi: 26 },
        "19-30": { rdaOrAi: 25 },
        "31-50": { rdaOrAi: 25 },
        "51-70": { rdaOrAi: 21 },
        "71+": { rdaOrAi: 21 },
      },
    },
  },
};

export function resolveDriAgeBracket(ageYears?: number | null): DriAgeBracket {
  if (ageYears === null || ageYears === undefined || !Number.isFinite(ageYears)) {
    return "19-30";
  }
  const age = Math.max(1, Math.floor(ageYears));
  if (age <= 3) return "1-3";
  if (age <= 8) return "4-8";
  if (age <= 13) return "9-13";
  if (age <= 18) return "14-18";
  if (age <= 30) return "19-30";
  if (age <= 50) return "31-50";
  if (age <= 70) return "51-70";
  return "71+";
}

export function getDriProfile(
  sex: DriSex = "FEMALE",
  ageYears?: number | null,
): DriProfile {
  const effectiveAge =
    ageYears !== null && ageYears !== undefined && Number.isFinite(ageYears)
      ? Math.max(1, Math.floor(ageYears))
      : 30;
  const bracket = resolveDriAgeBracket(effectiveAge);
  const nutrients = {} as Record<DriNutrientKey, DriNutrientReference>;

  for (const key of DRI_NUTRIENT_ORDER) {
    const meta = DRI_TABLES[key];
    const spec = meta.bySexAndBracket[sex][bracket];
    nutrients[key] = {
      key,
      label: meta.label,
      unit: meta.unit,
      referenceKind: meta.referenceKind,
      rdaOrAi: spec.rdaOrAi,
      ...(spec.ear !== undefined ? { ear: spec.ear } : {}),
      ...(spec.ul !== undefined ? { ul: spec.ul } : {}),
    };
  }

  return { sex, ageYears: effectiveAge, bracket, nutrients };
}

function roundNutrient(n: number): number {
  if (!Number.isFinite(n) || n <= 0) return 0;
  return n < 10 ? Math.round(n * 100) / 100 : Math.round(n * 10) / 10;
}

export function evaluateMicronutrients(
  totals: Partial<Record<DriNutrientKey, number | null | undefined>>,
  sex: DriSex = "FEMALE",
  ageYears?: number | null,
): DriEvaluationResult {
  const profile = getDriProfile(sex, ageYears);
  const items: DriEvaluationItem[] = [];

  let adequateCount = 0;
  let lowCount = 0;
  let aboveUlCount = 0;

  for (const key of DRI_NUTRIENT_ORDER) {
    const ref = profile.nutrients[key];
    const rawIntake = Number(totals[key] ?? 0);
    const intake = roundNutrient(Number.isFinite(rawIntake) ? Math.max(0, rawIntake) : 0);
    const adequacyPct = ref.rdaOrAi > 0 ? Math.round((intake / ref.rdaOrAi) * 100) : 0;
    const ulPct = ref.ul && ref.ul > 0 ? Math.round((intake / ref.ul) * 100) : undefined;

    let status: DriStatus;
    if (ref.ul !== undefined && intake > ref.ul) {
      status = "above_ul";
      aboveUlCount++;
    } else if (adequacyPct >= 80) {
      status = "adequate";
      adequateCount++;
    } else {
      status = "low";
      lowCount++;
    }

    items.push({
      ...ref,
      intake,
      adequacyPct,
      ...(ulPct !== undefined ? { ulPct } : {}),
      status,
    });
  }

  return {
    profile,
    items,
    summary: {
      totalCount: items.length,
      adequateCount,
      lowCount,
      aboveUlCount,
    },
  };
}
