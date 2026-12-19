export type BiologicalSex = "MALE" | "FEMALE";

export type EnergyFormula =
  | "HARRIS_BENEDICT_1919"
  | "HARRIS_BENEDICT_1984"
  | "MIFFLIN_ST_JEOR"
  | "CUNNINGHAM"
  | "TINSLEY_WEIGHT"
  | "TINSLEY_LBM"
  | "FAO_OMS";

export const ACTIVITY_FACTORS = [
  { key: "sedentary", label: "Sedentário (pouco ou nenhum exercício)", factor: 1.2 },
  { key: "light", label: "Levemente ativo (1–3x/semana)", factor: 1.375 },
  { key: "moderate", label: "Moderadamente ativo (3–5x/semana)", factor: 1.55 },
  { key: "very", label: "Muito ativo (6–7x/semana)", factor: 1.725 },
  { key: "athlete", label: "Atleta / treino intenso 2x ao dia", factor: 1.9 },
] as const;

export const ENERGY_FORMULA_LABELS: Record<EnergyFormula, string> = {
  MIFFLIN_ST_JEOR: "Mifflin-St Jeor (1990)",
  HARRIS_BENEDICT_1984: "Harris-Benedict Revisada (Roza & Shizgal, 1984)",
  HARRIS_BENEDICT_1919: "Harris-Benedict Original (1919)",
  CUNNINGHAM: "Cunningham (1980 — Massa Livre de Gordura)",
  TINSLEY_WEIGHT: "Tinsley (2019 — Peso Corporal / Atletas)",
  TINSLEY_LBM: "Tinsley (2019 — MLG / Atletas)",
  FAO_OMS: "FAO/OMS (Adultos)",
};

export interface BmrInput {
  sex: BiologicalSex;
  weightKg: number;
  heightCm: number;
  ageYears: number;
  leanMassKg?: number;
}

export function harrisBenedictOriginal(input: BmrInput): number {
  const { sex, weightKg, heightCm, ageYears } = input;
  if (sex === "MALE") {
    return 66.473 + 13.7516 * weightKg + 5.0033 * heightCm - 6.755 * ageYears;
  }
  return 655.0955 + 9.5634 * weightKg + 1.8496 * heightCm - 4.6756 * ageYears;
}

export function harrisBenedictRevised(input: BmrInput): number {
  const { sex, weightKg, heightCm, ageYears } = input;
  if (sex === "MALE") {
    return 88.362 + 13.397 * weightKg + 4.799 * heightCm - 5.677 * ageYears;
  }
  return 447.593 + 9.247 * weightKg + 3.098 * heightCm - 4.33 * ageYears;
}

export function mifflinStJeor(input: BmrInput): number {
  const base = 10 * input.weightKg + 6.25 * input.heightCm - 5 * input.ageYears;
  return input.sex === "MALE" ? base + 5 : base - 161;
}

export function cunningham(leanMassKg: number): number {
  if (leanMassKg <= 0) throw new Error("Massa livre de gordura deve ser positiva para Cunningham");
  return 500 + 22 * leanMassKg;
}

export function tinsleyWeight(weightKg: number): number {
  return 24.8 * weightKg + 10;
}

export function tinsleyLbm(leanMassKg: number): number {
  if (leanMassKg <= 0) throw new Error("Massa livre de gordura deve ser positiva para Tinsley MLG");
  return 25.9 * leanMassKg + 284;
}

export function faoOmsAdult(input: BmrInput): number {
  const { sex, weightKg, ageYears } = input;
  if (sex === "MALE") {
    if (ageYears < 30) return 15.057 * weightKg + 692.2;
    if (ageYears < 60) return 11.472 * weightKg + 873.1;
    return 11.711 * weightKg + 587.7;
  }
  if (ageYears < 30) return 14.818 * weightKg + 486.6;
  if (ageYears < 60) return 8.126 * weightKg + 845.6;
  return 9.082 * weightKg + 658.5;
}

export function calculateBmr(formula: EnergyFormula, input: BmrInput): number {
  if (input.weightKg <= 0 || input.heightCm <= 0 || input.ageYears <= 0) {
    throw new Error("Peso, altura e idade devem ser valores positivos");
  }
  let raw: number;
  switch (formula) {
    case "HARRIS_BENEDICT_1919":
      raw = harrisBenedictOriginal(input);
      break;
    case "HARRIS_BENEDICT_1984":
      raw = harrisBenedictRevised(input);
      break;
    case "MIFFLIN_ST_JEOR":
      raw = mifflinStJeor(input);
      break;
    case "CUNNINGHAM":
      if (!input.leanMassKg) throw new Error("Informe a massa livre de gordura (MLG) para Cunningham");
      raw = cunningham(input.leanMassKg);
      break;
    case "TINSLEY_WEIGHT":
      raw = tinsleyWeight(input.weightKg);
      break;
    case "TINSLEY_LBM":
      if (!input.leanMassKg) throw new Error("Informe a massa livre de gordura (MLG) para Tinsley MLG");
      raw = tinsleyLbm(input.leanMassKg);
      break;
    case "FAO_OMS":
      raw = faoOmsAdult(input);
      break;
  }
  return Math.round(raw * 10) / 10;
}

export interface EnergyTargetsInput extends BmrInput {
  formula: EnergyFormula;
  activityFactor: number;
  injuryFactor?: number;
  goalDeltaKcal?: number;
  macroMode?: "g_per_kg" | "percent";
  proteinGPerKg?: number;
  fatGPerKg?: number;
  proteinPct?: number;
  carbsPct?: number;
  fatPct?: number;
  waterMlPerKg?: number;
}

export interface EnergyTargetsResult {
  formula: EnergyFormula;
  bmrKcal: number;
  tdeeKcal: number;
  targetKcal: number;
  proteinG: number;
  carbsG: number;
  fatG: number;
  proteinPct: number;
  carbsPct: number;
  fatPct: number;
  proteinGPerKg: number;
  carbsGPerKg: number;
  fatGPerKg: number;
  fiberG: number;
  waterMl: number;
}

export function calculateEnergyTargets(input: EnergyTargetsInput): EnergyTargetsResult {
  const bmrKcal = calculateBmr(input.formula, input);
  const injury = input.injuryFactor ?? 1;
  const tdeeKcal = Math.round(bmrKcal * input.activityFactor * injury);
  const targetKcal = Math.max(800, Math.round(tdeeKcal + (input.goalDeltaKcal ?? 0)));

  let proteinG: number;
  let fatG: number;
  let carbsG: number;

  if (input.macroMode === "percent") {
    const pPct = input.proteinPct ?? 25;
    const fPct = input.fatPct ?? 25;
    const cPct = input.carbsPct ?? Math.max(0, 100 - pPct - fPct);
    proteinG = Math.round((targetKcal * (pPct / 100)) / 4);
    fatG = Math.round((targetKcal * (fPct / 100)) / 9);
    carbsG = Math.round((targetKcal * (cPct / 100)) / 4);
  } else {
    const pPerKg = input.proteinGPerKg ?? 1.8;
    const fPerKg = input.fatGPerKg ?? 0.8;
    proteinG = Math.round(input.weightKg * pPerKg);
    fatG = Math.round(input.weightKg * fPerKg);
    const remainingKcal = Math.max(0, targetKcal - proteinG * 4 - fatG * 9);
    carbsG = Math.round(remainingKcal / 4);
  }

  const macroKcal = Math.max(1, proteinG * 4 + carbsG * 4 + fatG * 9);
  const fiberG = Math.max(20, Math.round((targetKcal / 1000) * 14));
  const waterMl = Math.round((input.weightKg * (input.waterMlPerKg ?? 35)) / 50) * 50;

  return {
    formula: input.formula,
    bmrKcal,
    tdeeKcal,
    targetKcal,
    proteinG,
    carbsG,
    fatG,
    proteinPct: Math.round(((proteinG * 4) / macroKcal) * 1000) / 10,
    carbsPct: Math.round(((carbsG * 4) / macroKcal) * 1000) / 10,
    fatPct: Math.round(((fatG * 9) / macroKcal) * 1000) / 10,
    proteinGPerKg: Math.round((proteinG / input.weightKg) * 100) / 100,
    carbsGPerKg: Math.round((carbsG / input.weightKg) * 100) / 100,
    fatGPerKg: Math.round((fatG / input.weightKg) * 100) / 100,
    fiberG,
    waterMl,
  };
}
