import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

const {
  mockSearchFoods,
  mockFoodFindUnique,
  mockFoodCreate,
  mockFoodUpdate,
  mockAliasFindFirst,
  mockAliasCreate,
  mockFoodLogFindFirst,
  mockFoodLogUpdate,
  mockInvalidateCaches,
  mockGetAuth,
} = vi.hoisted(() => ({
  mockSearchFoods: vi.fn(),
  mockFoodFindUnique: vi.fn(),
  mockFoodCreate: vi.fn(),
  mockFoodUpdate: vi.fn(),
  mockAliasFindFirst: vi.fn(),
  mockAliasCreate: vi.fn(),
  mockFoodLogFindFirst: vi.fn(),
  mockFoodLogUpdate: vi.fn(),
  mockInvalidateCaches: vi.fn(),
  mockGetAuth: vi.fn(),
}));

vi.mock("@apnutri/db", async () => {
  const actualSearch = await vi.importActual<typeof import("../../../../packages/db/src/food-search")>(
    "../../../../packages/db/src/food-search",
  );
  const actualImport = await vi.importActual<typeof import("../../../../packages/db/src/importers/import-foods")>(
    "../../../../packages/db/src/importers/import-foods",
  );
  return {
    FoodSource: {
      TACO: "TACO",
      IBGE: "IBGE",
      OFF: "OFF",
      USDA: "USDA",
      CUSTOM: "CUSTOM",
      AI_ESTIMATED: "AI_ESTIMATED",
    },
    FoodLogSource: {
      PLAN: "PLAN",
      SEARCH: "SEARCH",
      BARCODE: "BARCODE",
      AI_PHOTO: "AI_PHOTO",
      RECALL_24H: "RECALL_24H",
    },
    normalizeSearch: actualImport.normalizeSearch,
    tokenizeFoodQuery: actualSearch.tokenizeFoodQuery,
    scoreFoodMatchRelevance: actualSearch.scoreFoodMatchRelevance,
    searchFoods: mockSearchFoods,
    prisma: {
      food: {
        findUnique: mockFoodFindUnique,
        create: mockFoodCreate,
        update: mockFoodUpdate,
      },
      foodAlias: {
        findFirst: mockAliasFindFirst,
        create: mockAliasCreate,
      },
      foodLogEntry: {
        findFirst: mockFoodLogFindFirst,
        update: mockFoodLogUpdate,
      },
    },
  };
});

vi.mock("@/lib/cache", () => ({
  invalidateFoodSearchCaches: mockInvalidateCaches,
}));

vi.mock("@/lib/session", () => ({
  getAuthenticatedApiUser: mockGetAuth,
}));

import { learnFromUserDiaryFeedback, resolvePlateItemNutrition } from "../lib/ai-food-evolution";
import { PATCH as patchDiary } from "../app/api/diary/route";

describe("AI plate calorie resolution & evolutionary food catalog (APN-16)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockSearchFoods.mockResolvedValue([]);
    mockFoodFindUnique.mockResolvedValue(null);
    mockInvalidateCaches.mockResolvedValue(undefined);
  });

  it("uses authoritative catalog values when a strong official TACO/IBGE match exists", async () => {
    mockSearchFoods.mockResolvedValueOnce([
      {
        id: "taco_frango",
        name: "Frango, peito, sem pele, grelhado",
        source: "TACO",
        verified: true,
        energyKcal: 159,
        proteinG: 32,
        carbsG: 0,
        fatG: 2.5,
        fiberG: 0,
      },
    ]);

    const resolved = await resolvePlateItemNutrition({
      name: "Peito de frango grelhado",
      searchTerm: "frango peito grelhado",
      estimatedGrams: 150,
      estimatedPer100g: { energyKcal: 180, proteinG: 28, carbsG: 0, fatG: 5, fiberG: 0 },
      confidence: "high",
    });

    expect(resolved.resolution).toBe("CATALOG_VERIFIED");
    expect(resolved.foodId).toBe("taco_frango");
    expect(resolved.energyKcal).toBe(238.5); // 159 * 1.5 from TACO, not 180*1.5
    expect(mockFoodCreate).not.toHaveBeenCalled();
  });

  it("never zeroes calories when DB has no match and persists new evolutionary AI_ESTIMATED food", async () => {
    mockSearchFoods.mockResolvedValue([]);
    mockFoodFindUnique.mockResolvedValueOnce(null);
    mockFoodCreate.mockResolvedValueOnce({
      id: "ai_food_1",
      energyKcal: 265,
      proteinG: 9.5,
      carbsG: 36,
      fatG: 9.2,
      fiberG: 0.8,
      verified: false,
    });

    const resolved = await resolvePlateItemNutrition({
      name: "Tapioca com queijo coalho",
      searchTerm: "tapioca queijo coalho",
      alternateSearchTerms: ["beiju queijo"],
      category: "Preparações regionais",
      estimatedGrams: 120,
      estimatedPer100g: { energyKcal: 265, proteinG: 9.5, carbsG: 36, fatG: 9.2, fiberG: 0.8 },
      confidence: "medium",
    });

    expect(resolved.resolution).toBe("AI_ESTIMATED_NEW");
    expect(resolved.foodId).toBe("ai_food_1");
    expect(resolved.energyKcal).toBe(318); // 265 * 1.2
    expect(resolved.proteinG).toBe(11.4);
    expect(mockFoodCreate).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          source: "AI_ESTIMATED",
          verified: false,
          priority: 20,
          aiUsageCount: 1,
        }),
      }),
    );
  });

  it("rejects low-relevance false positive matches (e.g. 'bolo de cenoura' vs 'cenoura crua') and falls back to AI estimate", async () => {
    mockSearchFoods.mockResolvedValue([
      {
        id: "taco_cenoura",
        name: "Cenoura, crua",
        source: "TACO",
        verified: true,
        energyKcal: 34,
        proteinG: 1.3,
        carbsG: 7.7,
        fatG: 0.2,
        fiberG: 3.2,
      },
    ]);
    mockFoodFindUnique.mockResolvedValueOnce(null);
    mockFoodCreate.mockResolvedValueOnce({
      id: "ai_bolo_cenoura",
      energyKcal: 340,
      proteinG: 5,
      carbsG: 52,
      fatG: 12,
      fiberG: 1.5,
      verified: false,
    });

    const resolved = await resolvePlateItemNutrition({
      name: "Bolo de cenoura com cobertura de chocolate",
      searchTerm: "bolo de cenoura com cobertura",
      estimatedGrams: 100,
      estimatedPer100g: { energyKcal: 340, proteinG: 5, carbsG: 52, fatG: 12, fiberG: 1.5 },
      confidence: "high",
    });

    expect(resolved.foodId).toBe("ai_bolo_cenoura");
    expect(resolved.energyKcal).toBe(340);
    expect(resolved.foodId).not.toBe("taco_cenoura");
  });

  it("refines existing unverified AI_ESTIMATED food via running average and never overwrites verified foods", async () => {
    mockSearchFoods.mockResolvedValue([]);
    mockFoodFindUnique.mockResolvedValueOnce({
      id: "ai_food_existing",
      energyKcal: 200,
      proteinG: 10,
      carbsG: 20,
      fatG: 8,
      fiberG: 2,
      verified: false,
      aiUsageCount: 1,
      aliases: [],
    });
    mockFoodUpdate.mockResolvedValueOnce({
      id: "ai_food_existing",
      energyKcal: 220,
      proteinG: 12,
      carbsG: 22,
      fatG: 9,
      fiberG: 2,
      verified: false,
    });

    const resolved = await resolvePlateItemNutrition({
      name: "Crepioca de frango",
      searchTerm: "crepioca frango",
      estimatedGrams: 100,
      estimatedPer100g: { energyKcal: 240, proteinG: 14, carbsG: 24, fatG: 10, fiberG: 2 },
      confidence: "high",
    });

    expect(resolved.resolution).toBe("CATALOG_AI_EVOLUTIONARY");
    expect(resolved.energyKcal).toBe(220);
    expect(mockFoodUpdate).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: "ai_food_existing" },
        data: expect.objectContaining({
          energyKcal: 220, // average of 200 and 240
          aiUsageCount: 2,
        }),
      }),
    );

    // Verified food must NOT have its macros overwritten
    mockFoodFindUnique.mockResolvedValueOnce({
      id: "ai_food_verified",
      energyKcal: 215,
      proteinG: 15,
      carbsG: 20,
      fatG: 8,
      fiberG: 1.5,
      verified: true,
      aiUsageCount: 5,
      aliases: [],
    });
    mockFoodUpdate.mockResolvedValueOnce({ id: "ai_food_verified" });

    const verifiedResolved = await resolvePlateItemNutrition({
      name: "Crepioca de frango",
      searchTerm: "crepioca frango",
      estimatedGrams: 100,
      estimatedPer100g: { energyKcal: 400, proteinG: 5, carbsG: 50, fatG: 20, fiberG: 0 },
      confidence: "low",
    });
    expect(verifiedResolved.energyKcal).toBe(215);
  });

  it("learns FoodAlias when user remaps an AI diary entry to an official food via PATCH /api/diary", async () => {
    mockGetAuth.mockResolvedValueOnce({ user: { id: "patient_1", role: "PATIENT" } });
    mockFoodLogFindFirst.mockResolvedValueOnce({
      id: "entry_1",
      patientId: "patient_1",
      foodId: null,
      customLabel: "Frango na airfryer",
      quantity: 1,
      grams: 120,
      energyKcal: 190,
      proteinG: 35,
      carbsG: 0,
      fatG: 4,
      fiberG: 0,
      food: null,
      measure: null,
    });
    mockFoodFindUnique
      .mockResolvedValueOnce({
        id: "taco_frango",
        name: "Frango, peito, grelhado",
        energyKcal: 159,
        proteinG: 32,
        carbsG: 0,
        fatG: 2.5,
        fiberG: 0,
        measures: [],
      })
      .mockResolvedValueOnce({
        id: "taco_frango",
        searchName: "frango peito grelhado",
      });
    mockFoodLogUpdate.mockResolvedValueOnce({
      id: "entry_1",
      foodId: "taco_frango",
      grams: 120,
      energyKcal: 190.8,
      confirmed: true,
    });
    mockAliasFindFirst.mockResolvedValueOnce(null);
    mockAliasCreate.mockResolvedValueOnce({ id: "alias_1" });

    const req = new NextRequest("http://localhost/api/diary", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id: "entry_1", foodId: "taco_frango", grams: 120 }),
    });
    const res = await patchDiary(req);
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(body.feedback.aliasLearned).toBe(true);
    expect(mockAliasCreate).toHaveBeenCalledWith({
      data: { foodId: "taco_frango", term: "frango na airfryer" },
    });
  });

  it("refines unverified AI_ESTIMATED food when patient corrects macros", async () => {
    mockFoodFindUnique.mockResolvedValueOnce({
      id: "ai_food_2",
      source: "AI_ESTIMATED",
      verified: false,
      energyKcal: 200,
      proteinG: 10,
      carbsG: 20,
      fatG: 8,
      fiberG: 2,
      aiUsageCount: 1,
    });
    mockFoodUpdate.mockResolvedValueOnce({ id: "ai_food_2" });

    const feedback = await learnFromUserDiaryFeedback({
      previousFoodId: "ai_food_2",
      previousLabel: "Bolo fit",
      grams: 100,
      energyKcal: 260,
      proteinG: 13,
      carbsG: 26,
      fatG: 11,
    });

    expect(feedback.catalogRefined).toBe(true);
    expect(mockFoodUpdate).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: "ai_food_2" },
        data: expect.objectContaining({
          energyKcal: 240, // (200*1 + 260*2) / 3
        }),
      }),
    );
  });
});
