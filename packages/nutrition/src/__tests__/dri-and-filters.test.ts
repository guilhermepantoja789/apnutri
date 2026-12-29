import { describe, expect, it } from "vitest";
import {
  buildShoppingList,
  evaluateMicronutrients,
  filterFoodsByClinicalCriteria,
  getDriProfile,
  matchesClinicalFilter,
  matchesPatientAllergens,
  parseClinicalFiltersParam,
  resolveDriAgeBracket,
  summarizeMealPlan,
  type ClinicalFoodCandidate,
  type FoodNutrientsRef,
} from "../index";

describe("DRI reference tables & micronutrient evaluation (IOM/NASEM)", () => {
  it("resolves every IOM/NASEM age bracket accurately", () => {
    expect(resolveDriAgeBracket(2)).toBe("1-3");
    expect(resolveDriAgeBracket(6)).toBe("4-8");
    expect(resolveDriAgeBracket(11)).toBe("9-13");
    expect(resolveDriAgeBracket(16)).toBe("14-18");
    expect(resolveDriAgeBracket(30)).toBe("19-30");
    expect(resolveDriAgeBracket(45)).toBe("31-50");
    expect(resolveDriAgeBracket(60)).toBe("51-70");
    expect(resolveDriAgeBracket(75)).toBe("71+");
    expect(resolveDriAgeBracket(null)).toBe("19-30");
  });

  it("returns accurate sex- and age-specific RDA/AI/UL for female 30y vs male 45y", () => {
    const female30 = getDriProfile("FEMALE", 30);
    expect(female30.bracket).toBe("19-30");
    expect(female30.nutrients.ironMg.rdaOrAi).toBe(18);
    expect(female30.nutrients.ironMg.ul).toBe(45);
    expect(female30.nutrients.calciumMg.rdaOrAi).toBe(1000);
    expect(female30.nutrients.calciumMg.ul).toBe(2500);
    expect(female30.nutrients.magnesiumMg.rdaOrAi).toBe(310);
    expect(female30.nutrients.potassiumMg.rdaOrAi).toBe(2600);
    expect(female30.nutrients.potassiumMg.referenceKind).toBe("AI");
    expect(female30.nutrients.zincMg.rdaOrAi).toBe(8);
    expect(female30.nutrients.zincMg.ul).toBe(40);
    expect(female30.nutrients.vitaminCMg.rdaOrAi).toBe(75);
    expect(female30.nutrients.vitaminCMg.ul).toBe(2000);
    expect(female30.nutrients.vitaminAUg.rdaOrAi).toBe(700);
    expect(female30.nutrients.vitaminAUg.ul).toBe(3000);
    expect(female30.nutrients.fiberG.rdaOrAi).toBe(25);
    expect(female30.nutrients.sodiumMg.rdaOrAi).toBe(1500);
    expect(female30.nutrients.sodiumMg.ul).toBe(2300);

    const male45 = getDriProfile("MALE", 45);
    expect(male45.bracket).toBe("31-50");
    expect(male45.nutrients.ironMg.rdaOrAi).toBe(8);
    expect(male45.nutrients.magnesiumMg.rdaOrAi).toBe(420);
    expect(male45.nutrients.potassiumMg.rdaOrAi).toBe(3400);
    expect(male45.nutrients.zincMg.rdaOrAi).toBe(11);
    expect(male45.nutrients.vitaminCMg.rdaOrAi).toBe(90);
    expect(male45.nutrients.vitaminAUg.rdaOrAi).toBe(900);
    expect(male45.nutrients.fiberG.rdaOrAi).toBe(38);
    expect(male45.nutrients.niacinMg.rdaOrAi).toBe(16);
    expect(male45.nutrients.niacinMg.ul).toBe(35);

    const female55 = getDriProfile("FEMALE", 55);
    expect(female55.bracket).toBe("51-70");
    expect(female55.nutrients.calciumMg.rdaOrAi).toBe(1200);
    expect(female55.nutrients.calciumMg.ul).toBe(2000);
    expect(female55.nutrients.ironMg.rdaOrAi).toBe(8);
    expect(female55.nutrients.vitaminB6Mg.rdaOrAi).toBe(1.5);
  });

  it("detects low, adequate, and above_ul status including sodium and iron UL overflow", () => {
    const evalRes = evaluateMicronutrients(
      {
        calciumMg: 950, // 95% -> adequate
        ironMg: 6, // 33% for F 30y -> low
        magnesiumMg: 320, // 103% -> adequate
        potassiumMg: 2400, // 92% -> adequate
        zincMg: 45, // > 40 UL -> above_ul
        sodiumMg: 2850, // > 2300 UL -> above_ul
        vitaminCMg: 80, // 107% -> adequate
        vitaminAUg: 300, // 43% -> low
        thiamineMg: 1.1, // 100% -> adequate
        riboflavinMg: 1.2, // 109% -> adequate
        niacinMg: 15, // 107% -> adequate
        vitaminB6Mg: 1.4, // 108% -> adequate
        fiberG: 26, // 104% -> adequate
      },
      "FEMALE",
      30,
    );

    const byKey = new Map(evalRes.items.map((i) => [i.key, i]));
    expect(byKey.get("calciumMg")?.status).toBe("adequate");
    expect(byKey.get("ironMg")?.status).toBe("low");
    expect(byKey.get("ironMg")?.adequacyPct).toBe(33);
    expect(byKey.get("sodiumMg")?.status).toBe("above_ul");
    expect(byKey.get("sodiumMg")?.ul).toBe(2300);
    expect(byKey.get("zincMg")?.status).toBe("above_ul");
    expect(evalRes.summary.aboveUlCount).toBe(2);
    expect(evalRes.summary.lowCount).toBe(2);
    expect(evalRes.summary.adequateCount).toBe(9);
  });
});

describe("summarizeMealPlan micronutrients, equivalents & qualitative mode", () => {
  const spinach: FoodNutrientsRef = {
    id: "spinach",
    name: "Espinafre cru",
    category: "Verduras e legumes",
    energyKcal: 23,
    proteinG: 2.9,
    carbsG: 3.6,
    fatG: 0.4,
    fiberG: 2.2,
    sodiumMg: 79,
    micronutrients: {
      calciumMg: 99,
      ironMg: 2.7,
      magnesiumMg: 79,
      potassiumMg: 558,
      zincMg: 0.53,
      vitaminCMg: 28.1,
      vitaminAUg: 469,
      thiamineMg: 0.08,
      riboflavinMg: 0.19,
      niacinMg: 0.72,
      vitaminB6Mg: 0.2,
    },
  };

  const chicken: FoodNutrientsRef = {
    id: "chicken",
    name: "Peito de frango grelhado",
    category: "Carnes",
    energyKcal: 159,
    proteinG: 32,
    carbsG: 0,
    fatG: 2.5,
    fiberG: 0,
    sodiumMg: 50,
    micronutrients: {
      ironMg: 0.9,
      magnesiumMg: 29,
      potassiumMg: 330,
      zincMg: 1.0,
      niacinMg: 13.7,
      vitaminB6Mg: 0.6,
    },
  };

  it("aggregates all 13 micronutrients and includes EQUIVALENT_GROUP estimatedMacros while ignoring QUALITATIVE", () => {
    const summary = summarizeMealPlan([
      {
        name: "Almoço",
        items: [
          { mode: "QUANTITATIVE", food: spinach, grams: 100 },
          { mode: "QUANTITATIVE", food: chicken, grams: 150 },
          {
            mode: "EQUIVALENT_GROUP",
            food: null,
            grams: 0,
            estimatedMacros: {
              energyKcal: 150,
              proteinG: 3.5,
              carbsG: 32,
              fatG: 0.8,
              fiberG: 2.5,
            },
          },
          { mode: "QUALITATIVE", food: null, grams: 0 },
        ],
      },
    ]);

    // 23 + 238.5 + 150 = 411.5 kcal
    expect(summary.total.energyKcal).toBeCloseTo(411.5, 1);
    expect(summary.total.proteinG).toBeCloseTo(2.9 + 48 + 3.5, 1);
    expect(summary.total.carbsG).toBeCloseTo(3.6 + 32, 1);
    expect(summary.total.fiberG).toBeCloseTo(2.2 + 2.5, 1);

    // Micronutrients from spinach (100g) + chicken (150g) + equivalent fiber (2.5g)
    expect(summary.micronutrients.calciumMg).toBeCloseTo(99, 1);
    expect(summary.micronutrients.ironMg).toBeCloseTo(2.7 + 1.35, 2);
    expect(summary.micronutrients.magnesiumMg).toBeCloseTo(79 + 43.5, 1);
    expect(summary.micronutrients.potassiumMg).toBeCloseTo(558 + 495, 1);
    expect(summary.micronutrients.zincMg).toBeCloseTo(0.53 + 1.5, 2);
    expect(summary.micronutrients.sodiumMg).toBeCloseTo(79 + 75, 1);
    expect(summary.micronutrients.vitaminCMg).toBeCloseTo(28.1, 1);
    expect(summary.micronutrients.vitaminAUg).toBeCloseTo(469, 1);
    expect(summary.micronutrients.thiamineMg).toBeCloseTo(0.08, 2);
    expect(summary.micronutrients.riboflavinMg).toBeCloseTo(0.19, 2);
    expect(summary.micronutrients.niacinMg).toBeCloseTo(0.72 + 20.55, 1);
    expect(summary.micronutrients.vitaminB6Mg).toBeCloseTo(0.2 + 0.9, 2);
    expect(summary.micronutrients.fiberG).toBeCloseTo(4.7, 1);

    // Shopping list only includes quantitative items with food
    const shopping = buildShoppingList([
      {
        name: "Almoço",
        items: [
          { mode: "QUANTITATIVE", food: spinach, grams: 100 },
          { mode: "EQUIVALENT_GROUP", food: null, grams: 0, estimatedMacros: { energyKcal: 150, proteinG: 3, carbsG: 30, fatG: 1 } },
          { mode: "QUALITATIVE", food: null, grams: 0 },
        ],
      },
    ]);
    expect(shopping).toHaveLength(1);
    expect(shopping[0].items).toHaveLength(1);
    expect(shopping[0].items[0].foodId).toBe("spinach");
  });
});

describe("Clinical filters & patient allergen exclusion", () => {
  const catalog: ClinicalFoodCandidate[] = [
    {
      name: "Pão francês",
      category: "Cereais e derivados",
      fiberG: 2.3,
      sodiumMg: 648,
      micronutrients: { ironMg: 1.0, calciumMg: 16 },
    },
    {
      name: "Iogurte natural integral",
      category: "Leite e derivados",
      fiberG: 0,
      sodiumMg: 52,
      micronutrients: { calciumMg: 143, ironMg: 0.1 },
    },
    {
      name: "Iogurte zero lactose natural",
      category: "Leite e derivados",
      fiberG: 0,
      sodiumMg: 50,
      micronutrients: { calciumMg: 160, ironMg: 0.1 },
    },
    {
      name: "Feijão carioca cozido",
      category: "Leguminosas",
      fiberG: 8.5,
      sodiumMg: 2,
      micronutrients: { ironMg: 2.4, calciumMg: 27 },
    },
    {
      name: "Peito de frango grelhado",
      category: "Carnes e derivados",
      fiberG: 0,
      sodiumMg: 50,
      micronutrients: { ironMg: 0.9, calciumMg: 12 },
    },
    {
      name: "Tofu firme",
      category: "Leguminosas",
      fiberG: 1.2,
      sodiumMg: 7,
      micronutrients: { calciumMg: 350, ironMg: 2.7 },
    },
    {
      name: "Pasta de amendoim integral",
      category: "Nozes e sementes",
      fiberG: 6.0,
      sodiumMg: 5,
      micronutrients: { ironMg: 2.2, calciumMg: 49 },
    },
    {
      name: "Arroz branco cozido",
      category: "Cereais e derivados",
      fiberG: 1.6,
      sodiumMg: 1,
      micronutrients: { ironMg: 0.1, calciumMg: 4 },
    },
    {
      name: "Ovo de galinha cozido",
      category: "Ovos e derivados",
      fiberG: 0,
      sodiumMg: 146,
      micronutrients: { ironMg: 1.5, calciumMg: 49 },
    },
  ];

  it("evaluates all 9 clinical filters deterministically", () => {
    expect(parseClinicalFiltersParam("gluten_free,lactose_free,invalid_key")).toEqual([
      "gluten_free",
      "lactose_free",
    ]);

    expect(matchesClinicalFilter(catalog[0], "gluten_free")).toBe(false); // Pão francês
    expect(matchesClinicalFilter(catalog[7], "gluten_free")).toBe(true); // Arroz branco

    expect(matchesClinicalFilter(catalog[1], "lactose_free")).toBe(false); // Iogurte integral
    expect(matchesClinicalFilter(catalog[2], "lactose_free")).toBe(true); // Iogurte zero lactose
    expect(matchesClinicalFilter(catalog[5], "lactose_free")).toBe(true); // Tofu

    expect(matchesClinicalFilter(catalog[4], "vegetarian")).toBe(false); // Frango
    expect(matchesClinicalFilter(catalog[8], "vegetarian")).toBe(true); // Ovo
    expect(matchesClinicalFilter(catalog[8], "vegan")).toBe(false); // Ovo
    expect(matchesClinicalFilter(catalog[3], "vegan")).toBe(true); // Feijão

    expect(matchesClinicalFilter(catalog[3], "iron_rich")).toBe(true); // Feijão 2.4mg
    expect(matchesClinicalFilter(catalog[7], "iron_rich")).toBe(false); // Arroz 0.1mg

    expect(matchesClinicalFilter(catalog[5], "calcium_rich")).toBe(true); // Tofu 350mg
    expect(matchesClinicalFilter(catalog[2], "calcium_rich")).toBe(true); // Iogurte zero lactose 160mg
    expect(matchesClinicalFilter(catalog[7], "calcium_rich")).toBe(false);

    expect(matchesClinicalFilter(catalog[3], "fiber_rich")).toBe(true); // 8.5g
    expect(matchesClinicalFilter(catalog[7], "fiber_rich")).toBe(false); // 1.6g

    expect(matchesClinicalFilter(catalog[0], "low_sodium")).toBe(false); // 648mg
    expect(matchesClinicalFilter(catalog[7], "low_sodium")).toBe(true); // 1mg

    expect(matchesClinicalFilter(catalog[3], "low_fodmap")).toBe(false); // Feijão (leguminosa)
    expect(matchesClinicalFilter(catalog[7], "low_fodmap")).toBe(true); // Arroz branco
    expect(matchesClinicalFilter(catalog[4], "low_fodmap")).toBe(true); // Frango grelhado
  });

  it("excludes patient allergens and restrictions accurately across search & substitutions", () => {
    expect(matchesPatientAllergens(catalog[1], "Intolerância à lactose", null)).toBe(true);
    expect(matchesPatientAllergens(catalog[2], "Intolerância à lactose", null)).toBe(false);
    expect(matchesPatientAllergens(catalog[6], "Alergia a amendoim", null)).toBe(true);
    expect(matchesPatientAllergens(catalog[0], null, "Doença celíaca / sem glúten")).toBe(true);
    expect(matchesPatientAllergens(catalog[4], null, "Vegetariano")).toBe(true);

    const res = filterFoodsByClinicalCriteria(catalog, {
      clinicalFilters: ["lactose_free", "iron_rich"],
      allergies: "Amendoim",
      restrictions: "Sem glúten",
    });

    // Only Feijão carioca and Tofu pass lactose_free + iron_rich + no peanut + no gluten
    expect(res.items.map((i) => i.name)).toEqual(["Feijão carioca cozido", "Tofu firme"]);
    expect(res.excludedByAllergens).toBeGreaterThanOrEqual(2); // Pão francês + Pasta de amendoim
  });
});
