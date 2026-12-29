import { readFileSync } from "fs";
import path from "path";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

const {
  mockMealPlanFindUnique,
  mockMealPlanUpdate,
  mockMealDeleteMany,
  mockMealCreate,
  mockMealItemCreate,
  mockSubCreateMany,
  mockTransaction,
  mockFoodFindUnique,
  mockFoodFindMany,
  mockPatientProfileFindUnique,
  mockSearchFoods,
  mockGetAuthenticatedApiUser,
  mockEmitWebhookEvent,
  mockRevalidatePath,
} = vi.hoisted(() => ({
  mockMealPlanFindUnique: vi.fn(),
  mockMealPlanUpdate: vi.fn(),
  mockMealDeleteMany: vi.fn(),
  mockMealCreate: vi.fn(),
  mockMealItemCreate: vi.fn(),
  mockSubCreateMany: vi.fn(),
  mockTransaction: vi.fn(),
  mockFoodFindUnique: vi.fn(),
  mockFoodFindMany: vi.fn(),
  mockPatientProfileFindUnique: vi.fn(),
  mockSearchFoods: vi.fn(),
  mockGetAuthenticatedApiUser: vi.fn(),
  mockEmitWebhookEvent: vi.fn(),
  mockRevalidatePath: vi.fn(),
}));

vi.mock("@apnutri/db", () => ({
  FoodSource: {
    TACO: "TACO",
    IBGE: "IBGE",
    OFF: "OFF",
    USDA: "USDA",
    CUSTOM: "CUSTOM",
    AI_ESTIMATED: "AI_ESTIMATED",
  },
  normalizeSearch: (v: string) => v.toLowerCase().trim(),
  searchFoods: mockSearchFoods,
  searchOpenFoodFactsBrazil: vi.fn().mockResolvedValue([]),
  searchUsdaFoodData: vi.fn().mockResolvedValue([]),
  prisma: {
    mealPlan: {
      findUnique: mockMealPlanFindUnique,
      update: mockMealPlanUpdate,
    },
    meal: {
      deleteMany: mockMealDeleteMany,
      create: mockMealCreate,
    },
    mealItem: {
      create: mockMealItemCreate,
    },
    mealItemSubstitution: {
      createMany: mockSubCreateMany,
    },
    food: {
      findUnique: mockFoodFindUnique,
      findMany: mockFoodFindMany,
    },
    patientProfile: {
      findUnique: mockPatientProfileFindUnique,
    },
    $transaction: mockTransaction,
  },
}));

vi.mock("@/lib/session", () => ({
  getAuthenticatedApiUser: mockGetAuthenticatedApiUser,
}));

vi.mock("@/lib/webhooks", () => ({
  emitWebhookEvent: mockEmitWebhookEvent,
}));

vi.mock("@/lib/rate-limit", () => ({
  rateLimit: vi.fn().mockResolvedValue(true),
}));

vi.mock("@/lib/settings", () => ({
  getSettings: vi.fn().mockResolvedValue({ content: { city: "São Paulo" } }),
}));

vi.mock("@/lib/cache", () => ({
  FOOD_SEARCH_CACHE_PREFIX: "foods:search:",
  FOOD_SUBSTITUTIONS_CACHE_PREFIX: "foods:subs:",
  cacheGetOrSet: async <T,>(_key: string, _ttl: number, fn: () => Promise<T>) => ({
    value: await fn(),
    hit: false,
  }),
  invalidatePatientPlanSnapshotCache: vi.fn().mockResolvedValue(undefined),
}));

vi.mock("@/lib/pdf-cache", () => ({
  invalidateMealPlanPdfCache: vi.fn().mockResolvedValue(undefined),
  invalidateConsolidatedMealPlanPdfCache: vi.fn().mockResolvedValue(undefined),
}));

vi.mock("@/lib/admin-labels", async () => vi.importActual("../lib/admin-labels"));
vi.mock("next/cache", () => ({ revalidatePath: mockRevalidatePath }));

import { PUT as putMealPlan } from "../app/api/meal-plans/[id]/route";
import { GET as searchFoodsRoute } from "../app/api/foods/search/route";
import { GET as substitutionsRoute } from "../app/api/foods/substitutions/route";
import {
  computeSubstitutionGroupPortionEstimate,
  scaleEquivalentEstimate,
  toMealItemCalcInput,
} from "../lib/equivalent-groups";
import { renderConsolidatedMealPlanPdfBuffer, renderMealPlanPdfBuffer } from "../lib/meal-plan-pdf";

describe("Equivalent groups helper & meal item calculations", () => {
  const fruitGroup = {
    id: "grp_frutas",
    slug: "frutas",
    name: "Frutas",
    primaryMacro: "carbs",
    foods: [
      {
        id: "f_banana",
        name: "Banana prata",
        category: "Frutas",
        energyKcal: 98,
        proteinG: 1.3,
        carbsG: 26,
        fatG: 0.1,
        fiberG: 2.0,
        measures: [{ label: "Unidade média", grams: 70, isDefault: true }],
      },
      {
        id: "f_maca",
        name: "Maçã fuji",
        category: "Frutas",
        energyKcal: 56,
        proteinG: 0.3,
        carbsG: 15.2,
        fatG: 0.1,
        fiberG: 1.3,
        measures: [{ label: "Unidade média", grams: 130, isDefault: true }],
      },
    ],
  };

  it("computes representative per-portion macro estimates and scales by portion count", () => {
    const opt = computeSubstitutionGroupPortionEstimate(fruitGroup);
    // Banana 70g = 68.6 kcal, Maçã 130g = 72.8 kcal -> avg ~70.7 kcal
    expect(opt.portionEstimate.kcal).toBeCloseTo(70.7, 1);
    expect(opt.examples).toHaveLength(2);
    expect(opt.examples[0].measureLabel).toBe("1 × Unidade média");

    const twoPortions = scaleEquivalentEstimate(opt.portionEstimate, 2);
    expect(twoPortions.kcal).toBeCloseTo(141.4, 1);

    const calcInput = toMealItemCalcInput({
      mode: "EQUIVALENT_GROUP",
      quantity: 2,
      substitutionGroup: fruitGroup,
    });
    expect(calcInput.estimatedMacros?.energyKcal).toBeCloseTo(141.4, 1);

    const qualInput = toMealItemCalcInput({
      mode: "QUALITATIVE",
      qualitativeText: "Salada verde à vontade",
    });
    expect(qualInput.food).toBeNull();
    expect(qualInput.grams).toBe(0);
  });
});

describe("API contract: PUT /api/meal-plans/[id] with EQUIVALENT_GROUP & QUALITATIVE items", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockGetAuthenticatedApiUser.mockResolvedValue({
      user: { id: "nutri_1", role: "NUTRITIONIST", name: "Dra. Ana" },
    });
    mockMealPlanFindUnique.mockResolvedValue({
      id: "plan_1",
      patientId: "pat_1",
      isTemplate: false,
      isActive: true,
      publishedAt: new Date("2026-12-20T12:00:00Z"),
      variantLabel: null,
      weekdays: [],
      displayOrder: 0,
      targetKcal: 1800,
      targetProteinG: 120,
      targetCarbsG: 200,
      targetFatG: 55,
      targetFiberG: 28,
      waterMl: 2200,
    });
    mockMealCreate.mockResolvedValue({ id: "meal_1" });
    mockMealItemCreate.mockResolvedValue({ id: "item_1" });
    mockTransaction.mockImplementation(async (cb: (tx: unknown) => Promise<void>) =>
      cb({
        meal: { deleteMany: mockMealDeleteMany, create: mockMealCreate },
        mealPlan: { update: mockMealPlanUpdate },
        mealItem: { create: mockMealItemCreate },
        mealItemSubstitution: { createMany: mockSubCreateMany },
      }),
    );
  });

  it("saves QUANTITATIVE, EQUIVALENT_GROUP, and QUALITATIVE items in the same meal", async () => {
    const req = new NextRequest("http://localhost:3000/api/meal-plans/plan_1", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        title: "Plano Híbrido Equivalentes",
        meals: [
          {
            name: "Lanche da tarde",
            time: "16:00",
            items: [
              {
                mode: "QUANTITATIVE",
                foodId: "food_iogurte",
                quantity: 1,
                grams: 170,
              },
              {
                mode: "EQUIVALENT_GROUP",
                substitutionGroupId: "grp_frutas",
                quantity: 2,
                grams: 0,
                estimatedKcal: 140,
                estimatedProteinG: 2,
                estimatedCarbsG: 34,
                estimatedFatG: 0.4,
                estimatedFiberG: 4.5,
              },
              {
                mode: "QUALITATIVE",
                qualitativeText: "Hidratação com 300ml de água ou chá sem açúcar",
              },
            ],
          },
        ],
      }),
    });

    const res = await putMealPlan(req, { params: Promise.resolve({ id: "plan_1" }) });
    expect(res.status).toBe(200);
    expect(mockMealItemCreate).toHaveBeenCalledTimes(3);

    expect(mockMealItemCreate).toHaveBeenNthCalledWith(
      2,
      expect.objectContaining({
        data: expect.objectContaining({
          mode: "EQUIVALENT_GROUP",
          foodId: null,
          substitutionGroupId: "grp_frutas",
          quantity: 2,
          grams: 0,
          estimatedKcal: 140,
        }),
      }),
    );
    expect(mockMealItemCreate).toHaveBeenNthCalledWith(
      3,
      expect.objectContaining({
        data: expect.objectContaining({
          mode: "QUALITATIVE",
          foodId: null,
          substitutionGroupId: null,
          qualitativeText: "Hidratação com 300ml de água ou chá sem açúcar",
        }),
      }),
    );
  });

  it("rejects invalid EQUIVALENT_GROUP without substitutionGroupId or empty QUALITATIVE text", async () => {
    const req = new NextRequest("http://localhost:3000/api/meal-plans/plan_1", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        title: "Plano Inválido",
        meals: [
          {
            name: "Almoço",
            items: [{ mode: "EQUIVALENT_GROUP", quantity: 1 }],
          },
        ],
      }),
    });
    const res = await putMealPlan(req, { params: Promise.resolve({ id: "plan_1" }) });
    expect(res.status).toBe(400);
  });
});

describe("API contract: clinical filters & allergen exclusion in search and substitutions", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockGetAuthenticatedApiUser.mockResolvedValue({
      user: { id: "nutri_1", role: "NUTRITIONIST", name: "Dra. Ana" },
    });
    mockPatientProfileFindUnique.mockResolvedValue({
      region: "SUDESTE",
      allergies: "Amendoim",
      restrictions: "Sem lactose",
    });
  });

  it("applies clinicalFilters and excludes PatientProfile allergens on GET /api/foods/search", async () => {
    mockSearchFoods.mockResolvedValue([
      {
        id: "f1",
        name: "Iogurte integral",
        category: "Leite e derivados",
        fiberG: 0,
        sodiumMg: 50,
        micronutrients: { ironMg: 0.1 },
      },
      {
        id: "f2",
        name: "Pasta de amendoim",
        category: "Nozes e sementes",
        fiberG: 6,
        sodiumMg: 5,
        micronutrients: { ironMg: 2.5 },
      },
      {
        id: "f3",
        name: "Feijão preto cozido",
        category: "Leguminosas",
        fiberG: 8.4,
        sodiumMg: 2,
        micronutrients: { ironMg: 2.6 },
      },
    ]);

    const req = new NextRequest(
      "http://localhost:3000/api/foods/search?q=feijao&clinicalFilters=lactose_free,iron_rich&patientId=pat_1",
    );
    const res = await searchFoodsRoute(req);
    expect(res.status).toBe(200);
    const data = await res.json();
    expect(data.items.map((i: { id: string }) => i.id)).toEqual(["f3"]);
    expect(data.appliedFilters).toEqual(["lactose_free", "iron_rich"]);
    expect(data.excludedByAllergens).toBe(2);
  });

  it("filters substitution candidates by clinicalFilters and PatientProfile allergens", async () => {
    mockFoodFindUnique.mockResolvedValue({
      id: "src_1",
      name: "Arroz branco cozido",
      category: "Cereais e derivados",
      substitutionGroupId: "grp_carbs",
      substitutionGroup: { primaryMacro: "carbs" },
      energyKcal: 128,
      proteinG: 2.5,
      carbsG: 28,
      fatG: 0.2,
      fiberG: 1.6,
      sodiumMg: 1,
      measures: [{ id: "m1", label: "Colher de sopa", grams: 25, isDefault: true }],
    });
    mockFoodFindMany.mockResolvedValue([
      {
        id: "cand_gluten",
        name: "Pão francês",
        category: "Cereais e derivados",
        energyKcal: 300,
        proteinG: 8,
        carbsG: 58,
        fatG: 3,
        fiberG: 2.3,
        sodiumMg: 648,
        measures: [{ id: "m2", label: "Unidade", grams: 50, isDefault: true }],
      },
      {
        id: "cand_safe",
        name: "Batata doce cozida",
        category: "Cereais e derivados",
        energyKcal: 77,
        proteinG: 0.6,
        carbsG: 18.4,
        fatG: 0.1,
        fiberG: 2.2,
        sodiumMg: 9,
        measures: [{ id: "m3", label: "Fatia média", grams: 70, isDefault: true }],
      },
    ]);

    const req = new NextRequest(
      "http://localhost:3000/api/foods/substitutions?foodId=src_1&grams=100&clinicalFilters=gluten_free&patientId=pat_1",
    );
    const res = await substitutionsRoute(req);
    expect(res.status).toBe(200);
    const data = await res.json();
    expect(data.suggestions.map((s: { foodId: string }) => s.foodId)).toEqual(["cand_safe"]);
  });
});

describe("React-PDF rendering with EQUIVALENT_GROUP & QUALITATIVE items + SQL migration integrity", () => {
  const mixedMeals = [
    {
      name: "Café da manhã",
      time: "07:30",
      items: [
        {
          mode: "QUANTITATIVE" as const,
          quantity: 2,
          grams: 100,
          measure: { label: "Unidade" },
          food: {
            id: "f_ovo",
            name: "Ovo mexido",
            category: "Ovos",
            energyKcal: 155,
            proteinG: 13,
            carbsG: 1.1,
            fatG: 11,
            fiberG: 0,
          },
          substitutions: [],
        },
        {
          mode: "EQUIVALENT_GROUP" as const,
          quantity: 1,
          grams: 0,
          estimatedKcal: 70,
          estimatedProteinG: 1,
          estimatedCarbsG: 17,
          estimatedFatG: 0.2,
          estimatedFiberG: 2.5,
          food: null,
          substitutionGroup: {
            id: "grp_frutas",
            slug: "frutas",
            name: "Frutas",
            primaryMacro: "carbs",
            foods: [
              {
                id: "f_ban",
                name: "Banana prata",
                energyKcal: 98,
                proteinG: 1.3,
                carbsG: 26,
                fatG: 0.1,
                fiberG: 2,
                measures: [{ label: "Unidade média", grams: 70, isDefault: true }],
              },
            ],
          },
          substitutions: [],
        },
        {
          mode: "QUALITATIVE" as const,
          quantity: 1,
          grams: 0,
          food: null,
          qualitativeText: "Café preto ou chá sem açúcar à vontade",
          substitutions: [],
        },
      ],
    },
  ];

  it("renders valid single and consolidated PDF buffers with equivalent and qualitative items", async () => {
    const singleBuf = await renderMealPlanPdfBuffer({
      clinicName: "Ap Nutri",
      tagline: "Nutrição Clínica",
      primaryColor: "#3F6B4B",
      accentColor: "#C4785A",
      patientName: "Maria Silva",
      title: "Plano com Lista de Equivalentes",
      createdAt: new Date("2026-12-29T10:00:00Z"),
      waterMl: 2200,
      meals: mixedMeals,
    });
    expect(singleBuf.subarray(0, 5).toString("utf8")).toBe("%PDF-");
    expect(singleBuf.length).toBeGreaterThan(1500);

    const consolidatedBuf = await renderConsolidatedMealPlanPdfBuffer({
      clinicName: "Ap Nutri",
      tagline: "Nutrição Clínica",
      primaryColor: "#3F6B4B",
      accentColor: "#C4785A",
      patientName: "Maria Silva",
      createdAt: new Date("2026-12-29T10:00:00Z"),
      variants: [
        {
          id: "v1",
          title: "Rotina Semana",
          variantLabel: "Dia Útil",
          weekdays: [1, 2, 3, 4, 5],
          days: 5,
          meals: mixedMeals,
        },
        {
          id: "v2",
          title: "Rotina Fim de Semana",
          variantLabel: "Fim de Semana",
          weekdays: [0, 6],
          days: 2,
          meals: mixedMeals,
        },
      ],
    });
    expect(consolidatedBuf.subarray(0, 5).toString("utf8")).toBe("%PDF-");
    expect(consolidatedBuf.length).toBeGreaterThan(2000);
  });

  it("has an idempotent SQL migration for MealItemMode and nullable foodId", () => {
    const sqlPath = path.resolve(
      __dirname,
      "../../../../packages/db/prisma/migrations/20261229060000_equivalents_qualitative_meal_items/migration.sql",
    );
    const sql = readFileSync(sqlPath, "utf8");
    expect(sql).toContain('CREATE TYPE "MealItemMode"');
    expect(sql).toContain("duplicate_object");
    expect(sql).toContain('ADD COLUMN IF NOT EXISTS "mode"');
    expect(sql).toContain('ADD COLUMN IF NOT EXISTS "substitutionGroupId"');
    expect(sql).toContain('ADD COLUMN IF NOT EXISTS "qualitativeText"');
    expect(sql).toContain('ALTER COLUMN "foodId" DROP NOT NULL');
    expect(sql).toContain("MealItem_substitutionGroupId_fkey");
    expect(sql).toContain("CREATE INDEX IF NOT EXISTS");
  });
});
