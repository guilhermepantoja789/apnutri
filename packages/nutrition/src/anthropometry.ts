import type { BiologicalSex } from "./energy";

export type SkinfoldProtocol = "POLLOCK_3" | "POLLOCK_7" | "FAULKNER" | "GUEDES" | "PETROSKI";
export type DensityEquation = "SIRI" | "BROZEK";

export const SKINFOLD_PROTOCOL_LABELS: Record<SkinfoldProtocol, string> = {
  POLLOCK_3: "Jackson & Pollock — 3 Dobras",
  POLLOCK_7: "Jackson & Pollock — 7 Dobras",
  GUEDES: "Guedes — 3 Dobras (População Brasileira)",
  PETROSKI: "Petroski — 4 Dobras (População Brasileira)",
  FAULKNER: "Faulkner — 4 Dobras",
};

export interface BmiResult {
  bmi: number;
  classification: string;
  standard: "OMS_ADULT" | "LIPSCHITZ_ELDERLY";
}

export function calculateBmi(weightKg: number, heightCm: number, ageYears?: number): BmiResult {
  if (weightKg <= 0 || heightCm <= 0) throw new Error("Peso e altura devem ser positivos");
  const heightM = heightCm / 100;
  const bmi = Math.round((weightKg / (heightM * heightM)) * 10) / 10;

  if (ageYears !== undefined && ageYears >= 60) {
    let classification = "Eutrofia";
    if (bmi < 22) classification = "Baixo peso";
    else if (bmi > 27) classification = "Sobrepeso";
    return { bmi, classification, standard: "LIPSCHITZ_ELDERLY" };
  }

  let classification = "Eutrofia";
  if (bmi < 18.5) classification = "Baixo peso";
  else if (bmi < 25) classification = "Eutrofia";
  else if (bmi < 30) classification = "Sobrepeso";
  else if (bmi < 35) classification = "Obesidade grau I";
  else if (bmi < 40) classification = "Obesidade grau II";
  else classification = "Obesidade grau III";

  return { bmi, classification, standard: "OMS_ADULT" };
}

export interface WhrResult {
  whr: number;
  risk: "Baixo" | "Moderado" | "Alto";
}

export function calculateWhr(waistCm: number, hipCm: number, sex: BiologicalSex): WhrResult {
  if (waistCm <= 0 || hipCm <= 0) throw new Error("Cintura e quadril devem ser positivos");
  const whr = Math.round((waistCm / hipCm) * 100) / 100;
  if (sex === "MALE") {
    const risk = whr >= 0.95 ? "Alto" : whr >= 0.9 ? "Moderado" : "Baixo";
    return { whr, risk };
  }
  const risk = whr >= 0.85 ? "Alto" : whr >= 0.8 ? "Moderado" : "Baixo";
  return { whr, risk };
}

export interface WhtrResult {
  whtr: number;
  elevatedRisk: boolean;
}

export function calculateWhtr(waistCm: number, heightCm: number): WhtrResult {
  if (waistCm <= 0 || heightCm <= 0) throw new Error("Cintura e altura devem ser positivos");
  const whtr = Math.round((waistCm / heightCm) * 100) / 100;
  return { whtr, elevatedRisk: whtr >= 0.5 };
}

export function siriBodyFatPct(density: number): number {
  return (4.95 / density - 4.5) * 100;
}

export function brozekBodyFatPct(density: number): number {
  return (4.57 / density - 4.142) * 100;
}

export interface SkinfoldInput {
  protocol: SkinfoldProtocol;
  sex: BiologicalSex;
  ageYears: number;
  weightKg: number;
  heightCm?: number;
  equation?: DensityEquation;
  tricepsMm?: number;
  bicepsMm?: number;
  subscapularMm?: number;
  suprailiacMm?: number;
  abdominalMm?: number;
  thighMm?: number;
  chestMm?: number;
  midaxillaryMm?: number;
  calfMm?: number;
}

export interface BodyCompositionResult {
  protocol: SkinfoldProtocol;
  sumSkinfoldsMm: number;
  bodyDensity?: number;
  bodyFatPct: number;
  fatMassKg: number;
  leanMassKg: number;
}

function req(val: number | undefined, label: string): number {
  if (val === undefined || Number.isNaN(val) || val <= 0) {
    throw new Error(`Dobra "${label}" obrigatória para este protocolo`);
  }
  return val;
}

export function calculateBodyFat(input: SkinfoldInput): BodyCompositionResult {
  const { protocol, sex, ageYears, weightKg, equation = "SIRI" } = input;
  let sum = 0;
  let density: number | undefined;
  let fatPct: number;

  if (protocol === "POLLOCK_3") {
    if (sex === "MALE") {
      sum = req(input.chestMm, "Peitoral") + req(input.abdominalMm, "Abdominal") + req(input.thighMm, "Coxa");
      density = 1.10938 - 0.0008267 * sum + 0.0000016 * sum * sum - 0.0002574 * ageYears;
    } else {
      sum = req(input.tricepsMm, "Tríceps") + req(input.suprailiacMm, "Suprailíaca") + req(input.thighMm, "Coxa");
      density = 1.0994921 - 0.0009929 * sum + 0.0000023 * sum * sum - 0.0001392 * ageYears;
    }
    fatPct = equation === "BROZEK" ? brozekBodyFatPct(density) : siriBodyFatPct(density);
  } else if (protocol === "POLLOCK_7") {
    sum =
      req(input.chestMm, "Peitoral") +
      req(input.midaxillaryMm, "Axilar média") +
      req(input.tricepsMm, "Tríceps") +
      req(input.subscapularMm, "Subescapular") +
      req(input.abdominalMm, "Abdominal") +
      req(input.suprailiacMm, "Suprailíaca") +
      req(input.thighMm, "Coxa");
    if (sex === "MALE") {
      density = 1.112 - 0.00043499 * sum + 0.00000055 * sum * sum - 0.00028826 * ageYears;
    } else {
      density = 1.097 - 0.00046971 * sum + 0.00000056 * sum * sum - 0.00012828 * ageYears;
    }
    fatPct = equation === "BROZEK" ? brozekBodyFatPct(density) : siriBodyFatPct(density);
  } else if (protocol === "FAULKNER") {
    sum =
      req(input.tricepsMm, "Tríceps") +
      req(input.subscapularMm, "Subescapular") +
      req(input.suprailiacMm, "Suprailíaca") +
      req(input.abdominalMm, "Abdominal");
    fatPct = sum * 0.153 + 5.783;
  } else if (protocol === "GUEDES") {
    if (sex === "MALE") {
      sum = req(input.tricepsMm, "Tríceps") + req(input.suprailiacMm, "Suprailíaca") + req(input.abdominalMm, "Abdominal");
      density = 1.17136 - 0.06706 * Math.log10(sum);
    } else {
      sum = req(input.subscapularMm, "Subescapular") + req(input.suprailiacMm, "Suprailíaca") + req(input.thighMm, "Coxa");
      density = 1.1665 - 0.07063 * Math.log10(sum);
    }
    fatPct = equation === "BROZEK" ? brozekBodyFatPct(density) : siriBodyFatPct(density);
  } else {
    // PETROSKI (1995) — 4 dobras (população brasileira)
    if (sex === "MALE") {
      sum =
        req(input.subscapularMm, "Subescapular") +
        req(input.tricepsMm, "Tríceps") +
        req(input.suprailiacMm, "Suprailíaca") +
        req(input.calfMm, "Panturrilha medial");
      density = 1.10726863 - 0.00081201 * sum + 0.00000212 * sum * sum - 0.00041761 * ageYears;
    } else {
      const h = req(input.heightCm, "Altura (cm)");
      sum =
        req(input.midaxillaryMm, "Axilar média") +
        req(input.suprailiacMm, "Suprailíaca") +
        req(input.thighMm, "Coxa") +
        req(input.calfMm, "Panturrilha medial");
      density =
        1.02902361 -
        0.00067159 * sum +
        0.00000242 * sum * sum -
        0.00026073 * ageYears -
        0.00056009 * weightKg +
        0.00054649 * h;
    }
    fatPct = equation === "BROZEK" ? brozekBodyFatPct(density) : siriBodyFatPct(density);
  }

  const clampedFatPct = Math.max(2, Math.min(70, Math.round(fatPct * 10) / 10));
  const fatMassKg = Math.round(weightKg * (clampedFatPct / 100) * 10) / 10;
  const leanMassKg = Math.round((weightKg - fatMassKg) * 10) / 10;

  return {
    protocol,
    sumSkinfoldsMm: Math.round(sum * 10) / 10,
    bodyDensity: density !== undefined ? Math.round(density * 10000) / 10000 : undefined,
    bodyFatPct: clampedFatPct,
    fatMassKg,
    leanMassKg,
  };
}
