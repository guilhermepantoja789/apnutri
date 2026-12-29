import { describe, expect, it } from "vitest";
import {
  buildShoppingList,
  buildWeightedShoppingList,
  calculateBiaComposition,
  calculateBmi,
  calculateBmr,
  calculateBodyFat,
  calculateEnergyTargets,
  calculateSubstitution,
  calculateWhr,
  calculateWhtr,
  DEFAULT_BRAZIL_FOOD_REGION,
  deriveBiaCompositionSummary,
  evaluateFoodForRegion,
  getRegionPromptGuidance,
  inferRegionFromLocation,
  parseBiaCsv,
  resolveEffectiveFoodRegion,
  suggestSubstitutions,
  summarizeMealPlan,
  type FoodNutrientsRef,
} from "../index";

describe("Energy calculations (TMB / GET)", () => {
  const male = { sex: "MALE" as const, weightKg: 80, heightCm: 180, ageYears: 30, leanMassKg: 65 };
  const female = { sex: "FEMALE" as const, weightKg: 60, heightCm: 165, ageYears: 28, leanMassKg: 45 };

  it("calculates Mifflin-St Jeor accurately", () => {
    expect(calculateBmr("MIFFLIN_ST_JEOR", male)).toBeCloseTo(1780, 1);
    expect(calculateBmr("MIFFLIN_ST_JEOR", female)).toBeCloseTo(1330.3, 1);
  });

  it("calculates Harris-Benedict 1919 and 1984 accurately", () => {
    expect(calculateBmr("HARRIS_BENEDICT_1919", male)).toBeCloseTo(1864.5, 1);
    expect(calculateBmr("HARRIS_BENEDICT_1984", male)).toBeCloseTo(1853.6, 1);
    expect(calculateBmr("HARRIS_BENEDICT_1984", female)).toBeCloseTo(1392.3, 1);
  });

  it("calculates Cunningham, Tinsley, and FAO/OMS accurately", () => {
    expect(calculateBmr("CUNNINGHAM", male)).toBeCloseTo(1930, 1);
    expect(calculateBmr("TINSLEY_WEIGHT", male)).toBeCloseTo(1994, 1);
    expect(calculateBmr("TINSLEY_LBM", male)).toBeCloseTo(1967.5, 1);
    expect(calculateBmr("FAO_OMS", male)).toBeCloseTo(1790.9, 1);
    expect(calculateBmr("FAO_OMS", female)).toBeCloseTo(1375.7, 1);
  });

  it("calculates TDEE and macro targets in g/kg and percent modes", () => {
    const res = calculateEnergyTargets({
      ...male,
      formula: "MIFFLIN_ST_JEOR",
      activityFactor: 1.55,
      goalDeltaKcal: -400,
      macroMode: "g_per_kg",
      proteinGPerKg: 2.0,
      fatGPerKg: 0.8,
    });
    expect(res.tdeeKcal).toBe(2759);
    expect(res.targetKcal).toBe(2359);
    expect(res.proteinG).toBe(160);
    expect(res.fatG).toBe(64);
    expect(res.carbsG).toBe(Math.round((2359 - 160 * 4 - 64 * 9) / 4));
    expect(res.waterMl).toBe(2800);
    expect(res.fiberG).toBe(33);
  });
});

describe("Anthropometry & Skinfolds (Adults)", () => {
  it("classifies BMI using OMS for adults and Lipschitz for >= 60", () => {
    expect(calculateBmi(70, 175, 30)).toEqual({ bmi: 22.9, classification: "Eutrofia", standard: "OMS_ADULT" });
    expect(calculateBmi(95, 175, 30).classification).toBe("Obesidade grau I");
    expect(calculateBmi(66, 175, 65)).toEqual({
      bmi: 21.6,
      classification: "Baixo peso",
      standard: "LIPSCHITZ_ELDERLY",
    });
    expect(calculateBmi(78, 175, 68).classification).toBe("Eutrofia");
  });

  it("calculates WHR and WHtR", () => {
    expect(calculateWhr(96, 100, "MALE")).toEqual({ whr: 0.96, risk: "Alto" });
    expect(calculateWhr(72, 98, "FEMALE")).toEqual({ whr: 0.73, risk: "Baixo" });
    expect(calculateWhtr(92, 175)).toEqual({ whtr: 0.53, elevatedRisk: true });
  });

  it("computes Pollock 3, Pollock 7, Faulkner, Guedes, and Petroski body fat", () => {
    const p3 = calculateBodyFat({
      protocol: "POLLOCK_3",
      sex: "MALE",
      ageYears: 30,
      weightKg: 80,
      chestMm: 12,
      abdominalMm: 18,
      thighMm: 15,
    });
    expect(p3.sumSkinfoldsMm).toBe(45);
    expect(p3.bodyFatPct).toBeGreaterThan(10);
    expect(p3.bodyFatPct).toBeLessThan(18);
    expect(p3.fatMassKg + p3.leanMassKg).toBeCloseTo(80, 1);

    const p7 = calculateBodyFat({
      protocol: "POLLOCK_7",
      sex: "FEMALE",
      ageYears: 28,
      weightKg: 60,
      chestMm: 10,
      midaxillaryMm: 12,
      tricepsMm: 16,
      subscapularMm: 14,
      abdominalMm: 18,
      suprailiacMm: 15,
      thighMm: 22,
    });
    expect(p7.bodyFatPct).toBeGreaterThan(18);
    expect(p7.bodyFatPct).toBeLessThan(28);

    const faulkner = calculateBodyFat({
      protocol: "FAULKNER",
      sex: "MALE",
      ageYears: 25,
      weightKg: 75,
      tricepsMm: 10,
      subscapularMm: 12,
      suprailiacMm: 10,
      abdominalMm: 14,
    });
    expect(faulkner.bodyFatPct).toBeCloseTo(46 * 0.153 + 5.783, 1);

    const guedes = calculateBodyFat({
      protocol: "GUEDES",
      sex: "MALE",
      ageYears: 30,
      weightKg: 80,
      tricepsMm: 12,
      suprailiacMm: 16,
      abdominalMm: 20,
    });
    expect(guedes.bodyFatPct).toBeGreaterThan(12);
    expect(guedes.bodyFatPct).toBeLessThan(24);

    const petroski = calculateBodyFat({
      protocol: "PETROSKI",
      sex: "FEMALE",
      ageYears: 32,
      weightKg: 62,
      heightCm: 165,
      midaxillaryMm: 12,
      suprailiacMm: 16,
      thighMm: 24,
      calfMm: 14,
    });
    expect(petroski.bodyFatPct).toBeGreaterThan(15);
    expect(petroski.bodyFatPct).toBeLessThan(35);
  });
});

describe("Substitutions, Macro Summary & Shopping List", () => {
  const rice: FoodNutrientsRef = {
    id: "rice",
    name: "Arroz, tipo 1, cozido",
    category: "Cereais e derivados",
    energyKcal: 128,
    proteinG: 2.5,
    carbsG: 28.1,
    fatG: 0.2,
    fiberG: 1.6,
    measures: [{ id: "m1", label: "Colher de sopa cheia", grams: 25, isDefault: true }],
  };
  const potato: FoodNutrientsRef = {
    id: "potato",
    name: "Batata, inglesa, cozida",
    category: "Verduras e tubérculos",
    energyKcal: 52,
    proteinG: 1.2,
    carbsG: 11.9,
    fatG: 0.1,
    fiberG: 1.3,
    measures: [{ id: "m2", label: "Unidade média", grams: 120, isDefault: true }],
  };
  const sweetPotato: FoodNutrientsRef = {
    id: "sweet",
    name: "Batata, doce, cozida",
    category: "Verduras e tubérculos",
    energyKcal: 77,
    proteinG: 0.6,
    carbsG: 18.4,
    fatG: 0.1,
    fiberG: 2.2,
    measures: [{ id: "m3", label: "Fatia média", grams: 50, isDefault: true }],
  };

  it("calculates carb-equivalent substitution with household measure rounding", () => {
    const sub = calculateSubstitution(rice, 100, sweetPotato, "carbs");
    expect(sub).not.toBeNull();
    // 28.1g carbs / 18.4g per 100g = 152.7g -> 3 slices of 50g = 150g
    expect(sub!.exactGrams).toBeCloseTo(152.7, 1);
    expect(sub!.measure?.quantity).toBe(3);
    expect(sub!.grams).toBe(150);
    expect(Math.abs(sub!.deltaPct)).toBeLessThan(5);

    const list = suggestSubstitutions(rice, 100, [potato, sweetPotato], "carbs");
    expect(list.length).toBe(2);
  });

  it("summarizes meal plans and builds categorized shopping list", () => {
    const summary = summarizeMealPlan(
      [{ name: "Almoço", items: [{ food: rice, grams: 150 }, { food: potato, grams: 100 }] }],
      70,
      { kcal: 1800, proteinG: 120, carbsG: 200, fatG: 50 },
    );
    expect(summary.total.energyKcal).toBeCloseTo(128 * 1.5 + 52, 1);
    expect(summary.perKg?.kcal).toBeGreaterThan(0);

    const shopping = buildShoppingList(
      [{ name: "Almoço", items: [{ food: rice, grams: 150 }] }, { name: "Jantar", items: [{ food: rice, grams: 100 }] }],
      7,
    );
    expect(shopping[0].items[0].totalGrams).toBe(1750);
    expect(shopping[0].items[0].displayAmount).toBe("1,75 kg");

    const weighted = buildWeightedShoppingList([
      {
        days: 4,
        meals: [{ name: "Almoço", items: [{ food: rice, grams: 200 }, { food: potato, grams: 100 }] }],
      },
      {
        days: 3,
        meals: [{ name: "Almoço", items: [{ food: rice, grams: 100 }] }],
      },
    ]);
    const weightedItems = new Map(weighted.flatMap((g) => g.items).map((i) => [i.foodId, i]));
    expect(weightedItems.get("rice")?.totalGrams).toBe(1100);
    expect(weightedItems.get("rice")?.displayAmount).toBe("1,1 kg");
    expect(weightedItems.get("potato")?.totalGrams).toBe(400);
    expect(weightedItems.get("potato")?.displayAmount).toBe("400 g");
  });
});

describe("Bioimpedance CSV Parser (InBody & Generic)", () => {
  it("parses InBody LookinBody 120 CSV with segmental data", () => {
    const csv = [
      "Test Date;Weight (kg);Height (cm);SMM (kg);BFM (kg);PBF (%);TBW (L);VFL;BMR (kcal);Phase Angle;Right Arm;Left Arm;Trunk;Right Leg;Left Leg",
      "2026-10-10;78,5;178;35,2;15,7;20,0;46,1;7;1720;6,4;3,5;3,4;26,2;9,8;9,7",
    ].join("\n");
    const parsed = parseBiaCsv(csv);
    expect(parsed).toHaveLength(1);
    expect(parsed[0].weightKg).toBe(78.5);
    expect(parsed[0].skeletalMuscleKg).toBe(35.2);
    expect(parsed[0].bodyFatPct).toBe(20);
    expect(parsed[0].phaseAngleDeg).toBe(6.4);
    expect(parsed[0].segmentalData?.trunkKg).toBe(26.2);
  });

  it("handles Brazilian thousand separators and neutralizes CSV formula injection", () => {
    const csv = [
      "Device;Weight (kg);BMR (kcal);PBF (%)",
      "=CMD|' /C calc'!A0;78,5;1.720,5;20,0",
    ].join("\n");
    const parsed = parseBiaCsv(csv);
    expect(parsed).toHaveLength(1);
    expect(parsed[0].bmrDeviceKcal).toBe(1720.5);
    expect(parsed[0].deviceModel?.startsWith("=")).toBe(false);
  });

  it("parses OKOK International (PT-BR) CSV converting water/muscle % to L/kg and reading impedance", () => {
    const csv = [
      "Data da medição;Peso(kg);IMC;Gordura(%);Músculo(%);Umidade(%);Osso(kg);Gordura visceral;Metabolismo;Impedância",
      "2026-12-20;70,0;23,4;22,0;44,0;56,0;2,8;6;1580;515",
    ].join("\n");
    const parsed = parseBiaCsv(csv);
    expect(parsed).toHaveLength(1);
    expect(parsed[0].deviceModel).toBe("B-Max BM-A15 / OKOK (CSV)");
    expect(parsed[0].weightKg).toBe(70);
    expect(parsed[0].bodyFatPct).toBe(22);
    expect(parsed[0].fatMassKg).toBe(15.4);
    expect(parsed[0].leanMassKg).toBe(54.6);
    expect(parsed[0].skeletalMuscleKg).toBe(30.8);
    expect(parsed[0].totalBodyWaterL).toBe(39.2);
    expect(parsed[0].boneMassKg).toBe(2.8);
    expect(parsed[0].visceralFatLevel).toBe(6);
    expect(parsed[0].bmrDeviceKcal).toBe(1580);
    expect(parsed[0].resistanceOhm).toBe(515);
  });
});

describe("B-Max BM-A15 Clinical BIA Composition Engine (Sun et al. / Janssen)", () => {
  it("computes full clinically consistent BIA metrics from weight + 50 kHz impedance (male & female)", () => {
    const male = calculateBiaComposition({
      weightKg: 75,
      heightCm: 178,
      ageYears: 30,
      sex: "MALE",
      impedanceOhm: 500,
    });
    expect(male.estimationMethod).toBe("BIA_IMPEDANCE");
    expect(male.warnings).toHaveLength(0);
    expect(male.bmi).toBe(23.7);
    expect(male.leanMassKg).toBeCloseTo(57.8, 0);
    expect(male.bodyFatPct).toBeCloseTo(22.9, 0);
    expect(male.skeletalMuscleKg).toBeGreaterThan(28);
    expect(male.totalBodyWaterL).toBeGreaterThan(38);
    expect(male.boneMassKg).toBeGreaterThan(2);
    expect(male.bmrDeviceKcal).toBeGreaterThan(1500);

    const female = calculateBiaComposition({
      weightKg: 62,
      heightCm: 165,
      ageYears: 28,
      sex: "FEMALE",
      impedanceOhm: 580,
    });
    expect(female.estimationMethod).toBe("BIA_IMPEDANCE");
    expect(female.leanMassKg).toBeCloseTo(42.8, 0);
    expect(female.bodyFatPct).toBeCloseTo(30.9, 0);
    expect(female.skeletalMuscleKg).toBeGreaterThan(19);
    expect(female.totalBodyWaterL).toBeGreaterThan(28);
  });

  it("does not fabricate BIA metrics when impedance is missing unless BMI fallback is opted in", () => {
    const weightOnly = calculateBiaComposition({
      weightKg: 70,
      heightCm: 170,
      ageYears: 32,
      sex: "FEMALE",
    });
    expect(weightOnly.estimationMethod).toBe("WEIGHT_ONLY");
    expect(weightOnly.weightKg).toBe(70);
    expect(weightOnly.bmi).toBe(24.2);
    expect(weightOnly.bodyFatPct).toBeUndefined();
    expect(weightOnly.warnings.length).toBeGreaterThan(0);

    const fallback = calculateBiaComposition({
      weightKg: 70,
      heightCm: 170,
      ageYears: 32,
      sex: "FEMALE",
      allowBmiFallback: true,
    });
    expect(fallback.estimationMethod).toBe("BMI_FALLBACK");
    expect(fallback.bodyFatPct).toBeGreaterThan(20);
  });

  it("preserves direct scale metrics from GATT 0x2A9C and warns on out-of-range impedance", () => {
    const direct = calculateBiaComposition({
      weightKg: 74,
      heightCm: 178,
      ageYears: 34,
      sex: "MALE",
      impedanceOhm: 512,
      deviceMetrics: { bodyFatPct: 19.5, skeletalMuscleKg: 34.1, totalBodyWaterL: 43.2, bmrDeviceKcal: 1680 },
    });
    expect(direct.estimationMethod).toBe("DEVICE_DIRECT");
    expect(direct.bodyFatPct).toBe(19.5);
    expect(direct.skeletalMuscleKg).toBe(34.1);
    expect(direct.totalBodyWaterL).toBe(43.2);
    expect(direct.bmrDeviceKcal).toBe(1680);

    const badImp = calculateBiaComposition({
      weightKg: 74,
      heightCm: 178,
      ageYears: 34,
      sex: "MALE",
      impedanceOhm: 50, // wearing socks / electrode error
    });
    expect(badImp.estimationMethod).toBe("WEIGHT_ONLY");
    expect(badImp.resistanceOhm).toBeUndefined();
    expect(badImp.warnings[0]).toContain("faixa fisiológica");
  });

  it("computes full OKOK-style derived BIA indicators, body score, body type, metabolic age and clinical bands (APN-12)", () => {
    // 1. With 50 kHz impedance
    const maleBia = calculateBiaComposition({
      weightKg: 75,
      heightCm: 178,
      ageYears: 30,
      sex: "MALE",
      impedanceOhm: 500,
    });
    expect(maleBia.estimationMethod).toBe("BIA_IMPEDANCE");
    expect(maleBia.skeletalMusclePct).toBeGreaterThan(35);
    expect(maleBia.subcutaneousFatPct).toBeGreaterThan(5);
    expect(maleBia.subcutaneousFatPct!).toBeLessThan(maleBia.bodyFatPct!);
    expect(maleBia.proteinPct).toBeGreaterThanOrEqual(12);
    expect(maleBia.proteinPct).toBeLessThanOrEqual(24);
    expect(maleBia.proteinMassKg).toBeGreaterThan(8);
    expect(maleBia.idealWeightKg).toBeCloseTo(69.7, 0);
    expect(maleBia.weightControlKg).toBeCloseTo(-5.3, 0);
    expect(maleBia.metabolicAgeYears).toBeGreaterThanOrEqual(15);
    expect(maleBia.metabolicAgeYears).toBeLessThanOrEqual(50);
    expect(maleBia.bodyScore).toBeGreaterThanOrEqual(50);
    expect(maleBia.bodyScore).toBeLessThanOrEqual(100);
    expect(maleBia.bodyType).toBeTruthy();
    expect(maleBia.indicators?.length).toBe(10);
    expect(maleBia.indicators?.map((i) => i.key)).toEqual([
      "bmi",
      "bodyFatPct",
      "skeletalMusclePct",
      "bodyWaterPct",
      "proteinPct",
      "subcutaneousFatPct",
      "visceralFatLevel",
      "boneMassKg",
      "bmrKcal",
      "metabolicAgeYears",
    ]);

    // 2. Anthropometric OKOK-style estimation when scale sends weight only (no impedance)
    const femaleEst = calculateBiaComposition({
      weightKg: 64,
      heightCm: 165,
      ageYears: 32,
      sex: "FEMALE",
      allowBmiFallback: true,
    });
    expect(femaleEst.estimationMethod).toBe("BMI_FALLBACK");
    expect(femaleEst.bodyFatPct).toBeGreaterThan(22);
    expect(femaleEst.subcutaneousFatPct).toBeGreaterThan(18);
    expect(femaleEst.proteinPct).toBeGreaterThanOrEqual(12);
    expect(femaleEst.idealWeightKg).toBeCloseTo(59.9, 0);
    expect(femaleEst.bodyScore).toBeGreaterThanOrEqual(50);
    expect(femaleEst.indicators?.length).toBe(10);

    // 3. High-BMI case reflects elevated body fat, visceral risk, and lower body score
    const highBmi = calculateBiaComposition({
      weightKg: 112,
      heightCm: 172,
      ageYears: 45,
      sex: "MALE",
      allowBmiFallback: true,
    });
    expect(highBmi.bodyScore!).toBeLessThan(maleBia.bodyScore!);
    expect(["Sobrepeso", "Obeso"]).toContain(highBmi.bodyType);
    expect(highBmi.visceralFatLevel!).toBeGreaterThanOrEqual(10);
    expect(highBmi.metabolicAgeYears!).toBeGreaterThan(45);

    // 4. deriveBiaCompositionSummary enriches persisted measurements cleanly
    const derived = deriveBiaCompositionSummary({
      weightKg: 70,
      heightCm: 175,
      ageYears: 29,
      sex: "MALE",
      bodyFatPct: 16.5,
      skeletalMuscleKg: 34.5,
    });
    expect(derived).not.toBeNull();
    expect(derived?.estimationMethod).toBe("DEVICE_DIRECT");
    expect(derived?.bodyScore).toBeGreaterThanOrEqual(80);
    expect(["Atlético", "Padrão musculoso", "Padrão"]).toContain(derived?.bodyType);
    expect(deriveBiaCompositionSummary({ weightKg: null })).toBeNull();
  });
});

describe("Brazilian Food Regionalization", () => {
  it("infers macro-region from Brazilian city/UF strings and resolves precedence with Norte/Nordeste default", () => {
    expect(inferRegionFromLocation("Belém - PA")).toBe("NORTE");
    expect(inferRegionFromLocation("Manaus/AM")).toBe("NORTE");
    expect(inferRegionFromLocation("Fortaleza - CE")).toBe("NORDESTE");
    expect(inferRegionFromLocation("Recife, PE")).toBe("NORDESTE");
    expect(inferRegionFromLocation("Salvador")).toBe("NORDESTE");
    expect(inferRegionFromLocation("Brasília - DF")).toBe("CENTRO_OESTE");
    expect(inferRegionFromLocation("São Paulo - SP")).toBe("SUDESTE");
    expect(inferRegionFromLocation("Porto Alegre - RS")).toBe("SUL");
    expect(inferRegionFromLocation("")).toBeNull();

    // Default fallback when nothing is configured
    expect(resolveEffectiveFoodRegion({}).region).toBe(DEFAULT_BRAZIL_FOOD_REGION);
    expect(resolveEffectiveFoodRegion({}).source).toBe("default");

    // Clinic city fallback
    expect(resolveEffectiveFoodRegion({ clinicCity: "Belém - PA" })).toMatchObject({
      region: "NORTE",
      source: "clinic",
    });

    // Patient profile overrides clinic city
    expect(resolveEffectiveFoodRegion({ patientRegion: "NORDESTE", clinicCity: "São Paulo - SP" })).toMatchObject({
      region: "NORDESTE",
      source: "patient_profile",
    });

    // Explicit override wins over patient profile
    expect(
      resolveEffectiveFoodRegion({ explicitRegion: "SUL", patientRegion: "NORTE", clinicCity: "Belém - PA" }),
    ).toMatchObject({
      region: "SUL",
      source: "override",
    });
  });

  it("scores everyday Brazilian staples high, boosts patient-region staples, and flags raw/atypical/other-region foods", () => {
    const chicken = evaluateFoodForRegion({ name: "Frango, peito, sem pele, grelhado" }, "NORTE_NORDESTE");
    expect(chicken.tier).toBe("national_staple");
    expect(chicken.isAvoided).toBe(false);

    const acai = evaluateFoodForRegion({ name: "Açaí, polpa pura congelada (sem açúcar)" }, "NORTE");
    expect(acai.tier).toBe("regional_staple");
    expect(acai.isRegionalMatch).toBe(true);

    const feijaoFradinho = evaluateFoodForRegion({ name: "Feijão, fradinho, cozido" }, "NORDESTE");
    expect(feijaoFradinho.tier).toBe("regional_staple");
    expect(feijaoFradinho.isRegionalMatch).toBe(true);

    // Other-region exclusive item penalized for Norte/Nordeste
    const pinhaoInNE = evaluateFoodForRegion({ name: "Pinhão, cozido" }, "NORDESTE");
    expect(pinhaoInNE.tier).toBe("regional_other");
    expect(pinhaoInNE.score).toBeLessThan(0);

    // Same item boosted in Sul
    const pinhaoInSul = evaluateFoodForRegion({ name: "Pinhão, cozido" }, "SUL");
    expect(pinhaoInSul.tier).toBe("regional_staple");
    expect(pinhaoInSul.isRegionalMatch).toBe(true);

    // Raw uncooked and atypical items are avoided
    for (const badName of [
      "Arroz, tipo 1, cru",
      "Frango, peito, sem pele, cru",
      "Abadejo, filé, congelado, assado",
      "Abiu, cru",
      "Atemóia, crua",
      "Leite, de cabra",
      "Caldo de carne, tablete",
      "Barreado",
    ]) {
      const res = evaluateFoodForRegion({ name: badName }, "NORTE_NORDESTE");
      expect(res.isAvoided, `Expected ${badName} to be avoided`).toBe(true);
    }

    expect(getRegionPromptGuidance("NORTE_NORDESTE").guidance).toContain("sutil");
  });

  it("regionalizes substitution suggestions by filtering out atypical/raw items when everyday equivalents exist", () => {
    const chicken: FoodNutrientsRef = {
      id: "chicken",
      name: "Frango, peito, sem pele, grelhado",
      category: "Carnes e derivados",
      energyKcal: 159,
      proteinG: 32,
      carbsG: 0,
      fatG: 2.5,
      fiberG: 0,
      measures: [{ id: "m1", label: "Filé médio", grams: 120, isDefault: true }],
    };
    const candidates: FoodNutrientsRef[] = [
      {
        id: "abadejo",
        name: "Abadejo, filé, congelado, assado",
        category: "Pescados e frutos do mar",
        energyKcal: 112,
        proteinG: 23.5,
        carbsG: 0,
        fatG: 1.2,
        fiberG: 0,
        measures: [{ id: "m2", label: "Filé", grams: 120, isDefault: true }],
      },
      {
        id: "raw-chicken",
        name: "Frango, peito, sem pele, cru",
        category: "Carnes e derivados",
        energyKcal: 119,
        proteinG: 21.5,
        carbsG: 0,
        fatG: 3.0,
        fiberG: 0,
        measures: [{ id: "m3", label: "Filé", grams: 120, isDefault: true }],
      },
      {
        id: "tilapia",
        name: "Tilápia, filé, grelhado",
        category: "Pescados e frutos do mar",
        energyKcal: 128,
        proteinG: 26.2,
        carbsG: 0,
        fatG: 2.7,
        fiberG: 0,
        measures: [{ id: "m4", label: "Filé médio", grams: 120, isDefault: true }],
      },
      {
        id: "patinho",
        name: "Carne, bovina, patinho, sem gordura, grelhado",
        category: "Carnes e derivados",
        energyKcal: 219,
        proteinG: 35.9,
        carbsG: 0,
        fatG: 7.3,
        fiberG: 0,
        measures: [{ id: "m5", label: "Bife médio", grams: 100, isDefault: true }],
      },
      {
        id: "corvina",
        name: "Corvina grande, assada",
        category: "Pescados e frutos do mar",
        energyKcal: 147,
        proteinG: 26.8,
        carbsG: 0,
        fatG: 3.6,
        fiberG: 0,
        measures: [{ id: "m6", label: "Posta média", grams: 120, isDefault: true }],
      },
    ];

    const subs = suggestSubstitutions(chicken, 120, candidates, "protein", 3, { region: "NORTE_NORDESTE" });
    const ids = subs.map((s) => s.foodId);
    expect(ids).toContain("tilapia");
    expect(ids).toContain("patinho");
    expect(ids).toContain("corvina");
    expect(ids).not.toContain("abadejo");
    expect(ids).not.toContain("raw-chicken");
  });
});
