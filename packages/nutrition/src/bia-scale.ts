import { calculateBmi } from "./anthropometry";
import type { BiologicalSex } from "./energy";

export const MIN_VALID_IMPEDANCE_OHM = 150;
export const MAX_VALID_IMPEDANCE_OHM = 1200;

export type BiaEstimationMethod = "DEVICE_DIRECT" | "BIA_IMPEDANCE" | "BMI_FALLBACK" | "WEIGHT_ONLY";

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
  totalBodyWaterL?: number;
  bodyWaterPct?: number;
  boneMassKg?: number;
  visceralFatLevel?: number;
  bmrDeviceKcal?: number;
  warnings: string[];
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

/**
 * Estimates full clinical body composition from foot-to-foot BIA scale readings
 * (such as B-Max BM-A15 / OKOK / Chipsea / Qingniu / standard BLE scales).
 *
 * Clinical equations used when valid 50 kHz impedance (150–1200 Ω) + height/age/sex are present:
 * - Fat-Free Mass (FFM / MLG): Sun et al. (2003), Am J Clin Nutr (multi-component, sex-specific)
 * - Total Body Water (TBW, L): Sun et al. (2003), bounded for physiological consistency with FFM
 * - Skeletal Muscle Mass (SMM, kg): Janssen et al. (2000), J Appl Physiol
 * - Basal Metabolic Rate (BMR): Katch-McArdle (370 + 21.6 * FFM)
 * - Bone Mineral Mass & Visceral Fat Index: empirical BIA derivations calibrated to 1–30 clinical scale
 */
export function calculateBiaComposition(input: BiaScaleCalculationInput): BiaScaleCompositionResult {
  const warnings: string[] = [];

  if (!Number.isFinite(input.weightKg) || input.weightKg < 15 || input.weightKg > 350) {
    throw new Error("Peso inválido para cálculo de bioimpedância (esperado entre 15 e 350 kg).");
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

  // Case 1: Device directly reported Body Composition metrics (e.g. GATT 0x2A9C)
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

  // Case 3: Optional Deurenberg BMI fallback when explicitly requested without impedance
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

    warnings.push("Estimativa calculada por IMC (Deurenberg) sem impedância bioelétrica — menos precisa que BIA.");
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
      warnings,
    };
  }

  // Case 4: Weight-only reading (no impedance captured)
  if (!hasValidImpedance && input.impedanceOhm == null) {
    warnings.push(
      "A balança transmitiu apenas o peso (sem impedância elétrica). Para bioimpedância completa, confirme que o paciente subiu descalço sobre os sensores metálicos até a leitura estabilizar.",
    );
  }

  return {
    estimationMethod: "WEIGHT_ONLY",
    weightKg,
    heightCm,
    bmi: bmiInfo?.bmi,
    bmiClassification: bmiInfo?.classification,
    warnings,
  };
}

function estimateVisceralFat(bmi: number, bodyFatPct: number, ageYears: number, isMale: boolean): number {
  const base = isMale
    ? bmi * 0.42 + bodyFatPct * 0.22 + ageYears * 0.09 - 9.5
    : bmi * 0.35 + bodyFatPct * 0.18 + ageYears * 0.07 - 9.2;
  return Math.round(clamp(base, 1, 30));
}
