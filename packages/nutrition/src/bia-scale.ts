import { calculateBmi } from "./anthropometry";
import type { BiologicalSex } from "./energy";

export const MIN_VALID_IMPEDANCE_OHM = 150;
export const MAX_VALID_IMPEDANCE_OHM = 1200;

export type BiaEstimationMethod = "DEVICE_DIRECT" | "BIA_IMPEDANCE" | "BMI_FALLBACK" | "WEIGHT_ONLY";

export type BiaIndicatorStatus = "low" | "normal" | "high" | "very_high";

export type BiaIndicatorPolarity = "lower_better" | "higher_better" | "balanced";

export type BiaBodyType =
  | "Magro"
  | "Magro musculoso"
  | "Padrão"
  | "Padrão musculoso"
  | "Atlético"
  | "Obeso oculto"
  | "Sobrepeso"
  | "Sobrepeso musculoso"
  | "Obeso";

export interface BiaMetricIndicator {
  key:
    | "bmi"
    | "bodyFatPct"
    | "skeletalMusclePct"
    | "bodyWaterPct"
    | "proteinPct"
    | "subcutaneousFatPct"
    | "visceralFatLevel"
    | "boneMassKg"
    | "bmrKcal"
    | "metabolicAgeYears";
  label: string;
  value: number;
  unit: string;
  status: BiaIndicatorStatus;
  statusLabel: string;
  polarity: BiaIndicatorPolarity;
  referenceRange: string;
}

export interface BiaDeviceDirectMetrics {
  bodyFatPct?: number | null;
  fatMassKg?: number | null;
  leanMassKg?: number | null;
  skeletalMuscleKg?: number | null;
  totalBodyWaterL?: number | null;
  visceralFatLevel?: number | null;
  boneMassKg?: number | null;
  bmrDeviceKcal?: number | null;
}

export interface BiaScaleCalculationInput {
  weightKg: number;
  heightCm?: number | null;
  ageYears?: number | null;
  sex?: BiologicalSex | null;
  impedanceOhm?: number | null;
  /** Optional metrics already computed by the scale hardware (e.g. GATT 0x2A9C). */
  deviceMetrics?: BiaDeviceDirectMetrics;
  /**
   * When impedance is absent/invalid, default clinical behavior is WEIGHT_ONLY (weight + BMI)
   * so we never fabricate BIA values silently. Set true only when explicitly requested.
   */
  allowBmiFallback?: boolean;
}

export interface BiaScaleCompositionResult {
  estimationMethod: BiaEstimationMethod;
  weightKg: number;
  heightCm?: number;
  bmi?: number;
  bmiClassification?: string;
  resistanceOhm?: number;
  bodyFatPct?: number;
  fatMassKg?: number;
  leanMassKg?: number;
  skeletalMuscleKg?: number;
  skeletalMusclePct?: number;
  totalBodyWaterL?: number;
  bodyWaterPct?: number;
  boneMassKg?: number;
  visceralFatLevel?: number;
  bmrDeviceKcal?: number;
  subcutaneousFatPct?: number;
  proteinPct?: number;
  proteinMassKg?: number;
  idealWeightKg?: number;
  weightControlKg?: number;
  fatControlKg?: number;
  metabolicAgeYears?: number;
  bodyScore?: number;
  bodyType?: BiaBodyType;
  indicators?: BiaMetricIndicator[];
  warnings: string[];
}

export interface BiaSummaryDerivationInput extends BiaDeviceDirectMetrics {
  weightKg?: number | null;
  heightCm?: number | null;
  ageYears?: number | null;
  sex?: BiologicalSex | null;
  resistanceOhm?: number | null;
  allowBmiFallback?: boolean;
}

function round1(n: number): number {
  return Math.round(n * 10) / 10;
}

function clamp(n: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, n));
}

export function isValidImpedanceOhm(impedanceOhm: number | null | undefined): impedanceOhm is number {
  return (
    typeof impedanceOhm === "number" &&
    Number.isFinite(impedanceOhm) &&
    impedanceOhm >= MIN_VALID_IMPEDANCE_OHM &&
    impedanceOhm <= MAX_VALID_IMPEDANCE_OHM
  );
}

interface BodyFatBands {
  low: number;
  high: number;
  veryHigh: number;
}

function getBodyFatBands(isMale: boolean, ageYears: number): BodyFatBands {
  if (isMale) {
    if (ageYears < 40) return { low: 10, high: 20, veryHigh: 25 };
    if (ageYears < 60) return { low: 11, high: 22, veryHigh: 28 };
    return { low: 13, high: 25, veryHigh: 30 };
  }
  if (ageYears < 40) return { low: 20, high: 30, veryHigh: 35 };
  if (ageYears < 60) return { low: 22, high: 33, veryHigh: 39 };
  return { low: 23, high: 35, veryHigh: 41 };
}

function getBoneBands(isMale: boolean, weightKg: number): { low: number; high: number } {
  if (isMale) {
    if (weightKg < 65) return { low: 2.3, high: 3.0 };
    if (weightKg <= 95) return { low: 2.7, high: 3.7 };
    return { low: 3.1, high: 4.3 };
  }
  if (weightKg < 50) return { low: 1.6, high: 2.3 };
  if (weightKg <= 75) return { low: 2.0, high: 2.9 };
  return { low: 2.5, high: 3.4 };
}

function classifyRange(
  value: number,
  low: number,
  high: number,
  veryHigh?: number,
  opts?: { highLabel?: string },
): { status: BiaIndicatorStatus; statusLabel: string } {
  if (value < low) return { status: "low", statusLabel: "Baixo" };
  if (value <= high) return { status: "normal", statusLabel: "Normal" };
  if (veryHigh !== undefined && value > veryHigh) return { status: "very_high", statusLabel: "Muito alto" };
  return { status: "high", statusLabel: opts?.highLabel ?? "Alto" };
}

function classifyBodyType(
  bodyFatPct: number,
  skeletalMusclePct: number,
  bfBands: BodyFatBands,
  smmLow: number,
  smmHigh: number,
): BiaBodyType {
  const fatLevel = bodyFatPct < bfBands.low ? "low" : bodyFatPct <= bfBands.high ? "normal" : "high";
  const muscleLevel = skeletalMusclePct < smmLow ? "low" : skeletalMusclePct <= smmHigh ? "normal" : "high";

  if (fatLevel === "low") {
    return muscleLevel === "high" ? "Magro musculoso" : "Magro";
  }
  if (fatLevel === "normal") {
    if (muscleLevel === "low") return "Obeso oculto";
    if (muscleLevel === "high") return "Atlético";
    return bodyFatPct <= (bfBands.low + bfBands.high) / 2 && skeletalMusclePct >= (smmLow + smmHigh) / 2
      ? "Padrão musculoso"
      : "Padrão";
  }
  if (muscleLevel === "high") return "Sobrepeso musculoso";
  if (muscleLevel === "low" || bodyFatPct > bfBands.veryHigh) return "Obeso";
  return "Sobrepeso";
}

function enrichCompositionMetrics(params: {
  weightKg: number;
  heightCm?: number;
  bmi?: number;
  ageYears: number;
  isMale: boolean;
  bodyFatPct: number;
  fatMassKg: number;
  leanMassKg: number;
  skeletalMuscleKg: number;
  totalBodyWaterL: number;
  bodyWaterPct: number;
  boneMassKg: number;
  visceralFatLevel: number;
  bmrDeviceKcal: number;
}): Pick<
  BiaScaleCompositionResult,
  | "skeletalMusclePct"
  | "subcutaneousFatPct"
  | "proteinPct"
  | "proteinMassKg"
  | "idealWeightKg"
  | "weightControlKg"
  | "fatControlKg"
  | "metabolicAgeYears"
  | "bodyScore"
  | "bodyType"
  | "indicators"
> {
  const {
    weightKg,
    heightCm,
    bmi,
    ageYears,
    isMale,
    bodyFatPct,
    fatMassKg,
    leanMassKg,
    skeletalMuscleKg,
    totalBodyWaterL,
    bodyWaterPct,
    boneMassKg,
    visceralFatLevel,
    bmrDeviceKcal,
  } = params;

  const bfBands = getBodyFatBands(isMale, ageYears);
  const smmLow = isMale ? 38 : 30;
  const smmHigh = isMale ? 48 : 40;
  const waterLow = isMale ? 55 : 45;
  const waterHigh = isMale ? 65 : 60;
  const proteinLow = isMale ? 16 : 14;
  const proteinHigh = isMale ? 20 : 18;
  const subqLow = isMale ? 8.6 : 18.5;
  const subqHigh = isMale ? 16.7 : 26.7;
  const subqVeryHigh = isMale ? 20.7 : 30.8;
  const boneBands = getBoneBands(isMale, weightKg);

  const skeletalMusclePct = round1(clamp((skeletalMuscleKg / weightKg) * 100, 15, 75));

  // Subcutaneous fat is total fat minus estimated visceral/internal fat share
  const visceralShare = clamp(0.06 + visceralFatLevel * 0.008, 0.07, 0.24);
  const subcutaneousFatPct = round1(clamp(bodyFatPct * (1 - visceralShare), 2, Math.max(2, bodyFatPct - 0.5)));

  // 4-compartment solid residual: FFM = Water + Bone Mineral + Protein/Other solids
  const rawProteinKg = leanMassKg - totalBodyWaterL - boneMassKg;
  const rawProteinPct = (rawProteinKg / weightKg) * 100;
  const proteinPct = round1(clamp(rawProteinPct, 10, 26));
  const proteinMassKg = round1(weightKg * (proteinPct / 100));

  // Standard WHO/OKOK ideal weight (BMI 22) and fat control
  const heightM = heightCm ? heightCm / 100 : undefined;
  const idealWeightKg = heightM ? round1(22 * heightM * heightM) : undefined;
  const weightControlKg = idealWeightKg !== undefined ? round1(idealWeightKg - weightKg) : undefined;
  const targetBodyFatPct = (bfBands.low + bfBands.high) / 2;
  const fatControlKg = round1(weightKg * (targetBodyFatPct / 100) - fatMassKg);

  // Metabolic age derived from BMR comparison vs expected Mifflin-St Jeor at healthy BMI + fat/visceral/muscle delta
  const refWeight = idealWeightKg ?? weightKg;
  const refHeight = heightCm ?? (isMale ? 175 : 163);
  const expectedBmr = 10 * refWeight + 6.25 * refHeight - 5 * ageYears + (isMale ? 5 : -161);
  const bmrGapYears = (expectedBmr - bmrDeviceKcal) / 35;
  const fatGapYears =
    bodyFatPct > bfBands.high
      ? (bodyFatPct - bfBands.high) * 0.45
      : bodyFatPct < bfBands.low
        ? (bfBands.low - bodyFatPct) * 0.15
        : -((bfBands.high - bodyFatPct) * 0.15);
  const visceralYears = visceralFatLevel > 9 ? (visceralFatLevel - 9) * 0.65 : 0;
  const muscleYears = skeletalMusclePct > smmHigh ? -Math.min(4, (skeletalMusclePct - smmHigh) * 0.4) : 0;
  const metabolicAgeYears = Math.round(
    clamp(ageYears + bmrGapYears + fatGapYears + visceralYears + muscleYears, Math.max(12, ageYears - 15), Math.min(90, ageYears + 20)),
  );

  // Composite body score (0–100) comparable to smart-scale / OKOK scoring
  let score = 100;
  if (bmi !== undefined) {
    if (bmi < 18.5) score -= Math.min(20, (18.5 - bmi) * 4);
    else if (bmi > 24.9) score -= Math.min(24, (bmi - 24.9) * 2.4);
  }
  if (bodyFatPct < bfBands.low) score -= Math.min(14, (bfBands.low - bodyFatPct) * 2.2);
  else if (bodyFatPct > bfBands.high) score -= Math.min(32, (bodyFatPct - bfBands.high) * 1.9);

  if (visceralFatLevel > 9) score -= Math.min(18, (visceralFatLevel - 9) * 2.2);
  if (skeletalMusclePct < smmLow) score -= Math.min(15, (smmLow - skeletalMusclePct) * 1.6);
  if (bodyWaterPct < waterLow) score -= Math.min(11, (waterLow - bodyWaterPct) * 1.1);
  if (skeletalMusclePct > smmHigh && bodyFatPct >= bfBands.low && bodyFatPct <= bfBands.high) score += 3;
  const bodyScore = Math.round(clamp(score, 35, 100));

  const bodyType = classifyBodyType(bodyFatPct, skeletalMusclePct, bfBands, smmLow, smmHigh);

  const indicators: BiaMetricIndicator[] = [];

  if (bmi !== undefined) {
    const bmiRange = ageYears >= 60 ? { low: 22, high: 27, veryHigh: 32 } : { low: 18.5, high: 24.9, veryHigh: 30 };
    const cls = classifyRange(bmi, bmiRange.low, bmiRange.high, bmiRange.veryHigh);
    indicators.push({
      key: "bmi",
      label: "IMC",
      value: bmi,
      unit: "kg/m²",
      ...cls,
      polarity: "balanced",
      referenceRange: `${bmiRange.low}–${bmiRange.high}`,
    });
  }

  indicators.push({
    key: "bodyFatPct",
    label: "Gordura corporal",
    value: bodyFatPct,
    unit: "%",
    ...classifyRange(bodyFatPct, bfBands.low, bfBands.high, bfBands.veryHigh),
    polarity: "balanced",
    referenceRange: `${bfBands.low}–${bfBands.high}%`,
  });

  indicators.push({
    key: "skeletalMusclePct",
    label: "Massa muscular",
    value: skeletalMusclePct,
    unit: "%",
    ...classifyRange(skeletalMusclePct, smmLow, smmHigh, undefined, { highLabel: "Excelente" }),
    polarity: "higher_better",
    referenceRange: `${smmLow}–${smmHigh}%`,
  });

  indicators.push({
    key: "bodyWaterPct",
    label: "Água corporal",
    value: bodyWaterPct,
    unit: "%",
    ...classifyRange(bodyWaterPct, waterLow, waterHigh, undefined, { highLabel: "Elevada" }),
    polarity: "higher_better",
    referenceRange: `${waterLow}–${waterHigh}%`,
  });

  indicators.push({
    key: "proteinPct",
    label: "Proteína",
    value: proteinPct,
    unit: "%",
    ...classifyRange(proteinPct, proteinLow, proteinHigh, undefined, { highLabel: "Excelente" }),
    polarity: "higher_better",
    referenceRange: `${proteinLow}–${proteinHigh}%`,
  });

  indicators.push({
    key: "subcutaneousFatPct",
    label: "Gordura subcutânea",
    value: subcutaneousFatPct,
    unit: "%",
    ...classifyRange(subcutaneousFatPct, subqLow, subqHigh, subqVeryHigh),
    polarity: "balanced",
    referenceRange: `${subqLow}–${subqHigh}%`,
  });

  indicators.push({
    key: "visceralFatLevel",
    label: "Gordura visceral",
    value: visceralFatLevel,
    unit: "nível",
    ...(visceralFatLevel <= 9
      ? { status: "normal" as const, statusLabel: "Normal" }
      : visceralFatLevel <= 14
        ? { status: "high" as const, statusLabel: "Alto" }
        : { status: "very_high" as const, statusLabel: "Muito alto" }),
    polarity: "lower_better",
    referenceRange: "1–9",
  });

  indicators.push({
    key: "boneMassKg",
    label: "Massa óssea",
    value: boneMassKg,
    unit: "kg",
    ...classifyRange(boneMassKg, boneBands.low, boneBands.high, undefined, { highLabel: "Excelente" }),
    polarity: "higher_better",
    referenceRange: `${boneBands.low}–${boneBands.high} kg`,
  });

  const bmrExpectedLow = Math.round(expectedBmr * 0.9);
  const bmrExpectedHigh = Math.round(expectedBmr * 1.15);
  indicators.push({
    key: "bmrKcal",
    label: "Metabolismo basal",
    value: bmrDeviceKcal,
    unit: "kcal",
    ...classifyRange(bmrDeviceKcal, bmrExpectedLow, bmrExpectedHigh, undefined, { highLabel: "Alto" }),
    polarity: "higher_better",
    referenceRange: `≥ ${bmrExpectedLow} kcal`,
  });

  indicators.push({
    key: "metabolicAgeYears",
    label: "Idade metabólica",
    value: metabolicAgeYears,
    unit: "anos",
    ...(metabolicAgeYears <= ageYears
      ? { status: "normal" as const, statusLabel: "Saudável" }
      : metabolicAgeYears <= ageYears + 5
        ? { status: "high" as const, statusLabel: "Acima" }
        : { status: "very_high" as const, statusLabel: "Elevada" }),
    polarity: "lower_better",
    referenceRange: `≤ ${ageYears} anos`,
  });

  return {
    skeletalMusclePct,
    subcutaneousFatPct,
    proteinPct,
    proteinMassKg,
    idealWeightKg,
    weightControlKg,
    fatControlKg,
    metabolicAgeYears,
    bodyScore,
    bodyType,
    indicators,
  };
}

/**
 * Estimates full clinical body composition from foot-to-foot BIA scale readings
 * (such as B-Max BM-A15 / OKOK / Chipsea / Qingniu / standard BLE scales) or anthropometric inputs.
 *
 * Clinical equations used when valid 50 kHz impedance (150–1200 Ω) + height/age/sex are present:
 * - Fat-Free Mass (FFM / MLG): Sun et al. (2003), Am J Clin Nutr (multi-component, sex-specific)
 * - Total Body Water (TBW, L): Sun et al. (2003), bounded for physiological consistency with FFM
 * - Skeletal Muscle Mass (SMM, kg): Janssen et al. (2000), J Appl Physiol
 * - Basal Metabolic Rate (BMR): Katch-McArdle (370 + 21.6 * FFM)
 * - Derived OKOK-compatible indicators: subcutaneous fat %, body protein %/kg, bone mass,
 *   visceral fat index (1–30), ideal weight & control, metabolic age, body score (0–100) and 9-type somatotype.
 */
export function calculateBiaComposition(input: BiaScaleCalculationInput): BiaScaleCompositionResult {
  const warnings: string[] = [];

  if (!Number.isFinite(input.weightKg) || input.weightKg < 5 || input.weightKg > 350) {
    throw new Error("Peso inválido para cálculo de bioimpedância (esperado entre 5 e 350 kg).");
  }

  const weightKg = round1(input.weightKg);
  const heightCm =
    typeof input.heightCm === "number" && Number.isFinite(input.heightCm) && input.heightCm >= 80 && input.heightCm <= 250
      ? round1(input.heightCm)
      : undefined;
  const ageYears =
    typeof input.ageYears === "number" && Number.isFinite(input.ageYears)
      ? clamp(Math.round(input.ageYears), 10, 120)
      : 30;
  const sex: BiologicalSex = input.sex === "MALE" ? "MALE" : "FEMALE";
  const isMale = sex === "MALE";

  const bmiInfo = heightCm ? calculateBmi(weightKg, heightCm, ageYears) : undefined;
  const hasValidImpedance = isValidImpedanceOhm(input.impedanceOhm);
  const resistanceOhm = hasValidImpedance ? round1(input.impedanceOhm!) : undefined;

  if (input.impedanceOhm != null && !hasValidImpedance) {
    warnings.push(
      `Impedância fora da faixa fisiológica (${Math.round(input.impedanceOhm)} Ω). Verifique se o paciente subiu descalço com os pés nos eletrodos metálicos.`,
    );
  }

  const dm = input.deviceMetrics;
  const hasDeviceBodyFat = typeof dm?.bodyFatPct === "number" && Number.isFinite(dm.bodyFatPct) && dm.bodyFatPct >= 3 && dm.bodyFatPct <= 70;

  // Case 1: Device directly reported Body Composition metrics (e.g. GATT 0x2A9C or saved BIA record)
  if (hasDeviceBodyFat) {
    const bodyFatPct = round1(clamp(dm!.bodyFatPct!, 3, 70));
    const fatMassKg =
      typeof dm?.fatMassKg === "number" && dm.fatMassKg >= 0
        ? round1(dm.fatMassKg)
        : round1(weightKg * (bodyFatPct / 100));
    const leanMassKg =
      typeof dm?.leanMassKg === "number" && dm.leanMassKg > 0
        ? round1(dm.leanMassKg)
        : round1(Math.max(weightKg * 0.3, weightKg - fatMassKg));

    const boneMassKg =
      typeof dm?.boneMassKg === "number" && dm.boneMassKg > 0
        ? round1(dm.boneMassKg)
        : round1(clamp(leanMassKg * (isMale ? 0.046 : 0.043), 1.2, 5.5));

    const skeletalMuscleKg =
      typeof dm?.skeletalMuscleKg === "number" && dm.skeletalMuscleKg > 0
        ? round1(dm.skeletalMuscleKg)
        : heightCm && hasValidImpedance
          ? round1(
              clamp(
                0.401 * ((heightCm * heightCm) / resistanceOhm!) + 3.825 * (isMale ? 1 : 0) - 0.071 * ageYears + 5.102,
                5,
                leanMassKg * 0.72,
              ),
            )
          : round1(clamp(leanMassKg * (isMale ? 0.56 : 0.51), 5, leanMassKg * 0.72));

    const totalBodyWaterL =
      typeof dm?.totalBodyWaterL === "number" && dm.totalBodyWaterL > 0
        ? round1(dm.totalBodyWaterL)
        : round1(clamp(leanMassKg * 0.732, weightKg * 0.25, weightKg * 0.75));
    const bodyWaterPct = round1((totalBodyWaterL / weightKg) * 100);

    const bmrDeviceKcal =
      typeof dm?.bmrDeviceKcal === "number" && dm.bmrDeviceKcal >= 500
        ? Math.round(dm.bmrDeviceKcal)
        : Math.round(370 + 21.6 * leanMassKg);

    const visceralFatLevel =
      typeof dm?.visceralFatLevel === "number" && dm.visceralFatLevel >= 1
        ? round1(dm.visceralFatLevel)
        : estimateVisceralFat(bmiInfo?.bmi ?? 22, bodyFatPct, ageYears, isMale);

    const enriched = enrichCompositionMetrics({
      weightKg,
      heightCm,
      bmi: bmiInfo?.bmi,
      ageYears,
      isMale,
      bodyFatPct,
      fatMassKg,
      leanMassKg,
      skeletalMuscleKg,
      totalBodyWaterL,
      bodyWaterPct,
      boneMassKg,
      visceralFatLevel,
      bmrDeviceKcal,
    });

    return {
      estimationMethod: "DEVICE_DIRECT",
      weightKg,
      heightCm,
      bmi: bmiInfo?.bmi,
      bmiClassification: bmiInfo?.classification,
      resistanceOhm,
      bodyFatPct,
      fatMassKg,
      leanMassKg,
      skeletalMuscleKg,
      totalBodyWaterL,
      bodyWaterPct,
      boneMassKg,
      visceralFatLevel,
      bmrDeviceKcal,
      ...enriched,
      warnings,
    };
  }

  // Case 2: Foot-to-foot BIA scale sent raw Weight + Impedance (B-Max BM-A15 / OKOK / Chipsea / QN)
  if (hasValidImpedance && heightCm) {
    const h2OverR = (heightCm * heightCm) / resistanceOhm!;

    // Sun et al. (2003) multi-component FFM (kg)
    const rawFfm = isMale
      ? -10.678 + 0.262 * weightKg + 0.652 * h2OverR + 0.015 * resistanceOhm!
      : -9.529 + 0.168 * weightKg + 0.696 * h2OverR + 0.016 * resistanceOhm!;

    const leanMassKg = round1(clamp(rawFfm, weightKg * 0.3, weightKg * 0.96));
    const fatMassKg = round1(Math.max(weightKg * 0.03, weightKg - leanMassKg));
    const bodyFatPct = round1(clamp((fatMassKg / weightKg) * 100, 3, 70));

    // Sun et al. (2003) TBW (L), bounded to 68–76% of FFM for hydration coherence
    const rawTbw = isMale
      ? 1.203 + 0.449 * h2OverR + 0.176 * weightKg
      : 3.747 + 0.45 * h2OverR + 0.113 * weightKg;
    const totalBodyWaterL = round1(clamp(rawTbw, leanMassKg * 0.68, leanMassKg * 0.76));
    const bodyWaterPct = round1((totalBodyWaterL / weightKg) * 100);

    // Janssen et al. (2000) Skeletal Muscle Mass (kg)
    const rawSmm = 0.401 * h2OverR + 3.825 * (isMale ? 1 : 0) - 0.071 * ageYears + 5.102;
    const skeletalMuscleKg = round1(clamp(rawSmm, 5, leanMassKg * 0.72));

    // Bone mineral mass (~4.3–4.6% of FFM)
    const boneMassKg = round1(clamp(leanMassKg * (isMale ? 0.046 : 0.043), 1.2, 5.5));

    // Visceral fat clinical index (1–30)
    const visceralFatLevel = estimateVisceralFat(bmiInfo!.bmi, bodyFatPct, ageYears, isMale);

    // Katch-McArdle BMR from FFM
    const bmrDeviceKcal = Math.round(370 + 21.6 * leanMassKg);

    const enriched = enrichCompositionMetrics({
      weightKg,
      heightCm,
      bmi: bmiInfo?.bmi,
      ageYears,
      isMale,
      bodyFatPct,
      fatMassKg,
      leanMassKg,
      skeletalMuscleKg,
      totalBodyWaterL,
      bodyWaterPct,
      boneMassKg,
      visceralFatLevel,
      bmrDeviceKcal,
    });

    return {
      estimationMethod: "BIA_IMPEDANCE",
      weightKg,
      heightCm,
      bmi: bmiInfo?.bmi,
      bmiClassification: bmiInfo?.classification,
      resistanceOhm,
      bodyFatPct,
      fatMassKg,
      leanMassKg,
      skeletalMuscleKg,
      totalBodyWaterL,
      bodyWaterPct,
      boneMassKg,
      visceralFatLevel,
      bmrDeviceKcal,
      ...enriched,
      warnings,
    };
  }

  // Missing height when impedance WAS captured
  if (hasValidImpedance && !heightCm) {
    warnings.push(
      "Altura do paciente não informada. Preencha a altura (cm) abaixo e clique em 'Recalcular BIA' para gerar % de gordura, MLG, massa muscular e água a partir da impedância capturada.",
    );
    return {
      estimationMethod: "WEIGHT_ONLY",
      weightKg,
      resistanceOhm,
      warnings,
    };
  }

  // Case 3: OKOK-style anthropometric estimation (Deurenberg + 4-compartment derivations) when opted in without impedance
  if (input.allowBmiFallback && heightCm && bmiInfo) {
    const rawBf = 1.2 * bmiInfo.bmi + 0.23 * ageYears - 10.8 * (isMale ? 1 : 0) - 5.4;
    const bodyFatPct = round1(clamp(rawBf, 4, 65));
    const fatMassKg = round1(weightKg * (bodyFatPct / 100));
    const leanMassKg = round1(weightKg - fatMassKg);
    const totalBodyWaterL = round1(leanMassKg * 0.73);
    const bodyWaterPct = round1((totalBodyWaterL / weightKg) * 100);
    const skeletalMuscleKg = round1(clamp(leanMassKg * (isMale ? 0.55 : 0.5), 5, leanMassKg * 0.7));
    const boneMassKg = round1(clamp(leanMassKg * (isMale ? 0.045 : 0.042), 1.2, 5.5));
    const visceralFatLevel = estimateVisceralFat(bmiInfo.bmi, bodyFatPct, ageYears, isMale);
    const bmrDeviceKcal = Math.round(370 + 21.6 * leanMassKg);

    const enriched = enrichCompositionMetrics({
      weightKg,
      heightCm,
      bmi: bmiInfo.bmi,
      ageYears,
      isMale,
      bodyFatPct,
      fatMassKg,
      leanMassKg,
      skeletalMuscleKg,
      totalBodyWaterL,
      bodyWaterPct,
      boneMassKg,
      visceralFatLevel,
      bmrDeviceKcal,
    });

    warnings.push(
      "Estimativa calculada por antropometria (peso, altura, idade e sexo — Deurenberg) sem impedância bioelétrica.",
    );
    return {
      estimationMethod: "BMI_FALLBACK",
      weightKg,
      heightCm,
      bmi: bmiInfo.bmi,
      bmiClassification: bmiInfo.classification,
      bodyFatPct,
      fatMassKg,
      leanMassKg,
      skeletalMuscleKg,
      totalBodyWaterL,
      bodyWaterPct,
      boneMassKg,
      visceralFatLevel,
      bmrDeviceKcal,
      ...enriched,
      warnings,
    };
  }

  // Case 4: Weight-only reading (no impedance captured)
  if (!hasValidImpedance && input.impedanceOhm == null) {
    warnings.push(
      "A balança transmitiu apenas o peso (sem impedância elétrica). Para bioimpedância completa, confirme que o paciente subiu descalço sobre os sensores metálicos até a leitura estabilizar.",
    );
  }

  const heightM = heightCm ? heightCm / 100 : undefined;
  const idealWeightKg = heightM ? round1(22 * heightM * heightM) : undefined;
  const weightControlKg = idealWeightKg !== undefined ? round1(idealWeightKg - weightKg) : undefined;

  return {
    estimationMethod: "WEIGHT_ONLY",
    weightKg,
    heightCm,
    bmi: bmiInfo?.bmi,
    bmiClassification: bmiInfo?.classification,
    idealWeightKg,
    weightControlKg,
    warnings,
  };
}

/**
 * Derives full OKOK-compatible bioimpedance indicators, body score, body type, metabolic age,
 * protein %, subcutaneous fat %, and clinical ranges from any stored or in-progress measurement.
 */
export function deriveBiaCompositionSummary(input: BiaSummaryDerivationInput): BiaScaleCompositionResult | null {
  if (typeof input.weightKg !== "number" || !Number.isFinite(input.weightKg) || input.weightKg < 5 || input.weightKg > 350) {
    return null;
  }

  return calculateBiaComposition({
    weightKg: input.weightKg,
    heightCm: input.heightCm,
    ageYears: input.ageYears,
    sex: input.sex,
    impedanceOhm: input.resistanceOhm,
    deviceMetrics: {
      bodyFatPct: input.bodyFatPct,
      fatMassKg: input.fatMassKg,
      leanMassKg: input.leanMassKg,
      skeletalMuscleKg: input.skeletalMuscleKg,
      totalBodyWaterL: input.totalBodyWaterL,
      visceralFatLevel: input.visceralFatLevel,
      boneMassKg: input.boneMassKg,
      bmrDeviceKcal: input.bmrDeviceKcal,
    },
    allowBmiFallback: input.allowBmiFallback,
  });
}

function estimateVisceralFat(bmi: number, bodyFatPct: number, ageYears: number, isMale: boolean): number {
  const base = isMale
    ? bmi * 0.42 + bodyFatPct * 0.22 + ageYears * 0.09 - 9.5
    : bmi * 0.35 + bodyFatPct * 0.18 + ageYears * 0.07 - 9.2;
  return Math.round(clamp(base, 1, 30));
}
