import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import sharp from "sharp";

const {
  mockFindFirst,
  mockGetAuthenticatedApiUser,
  mockRateLimit,
  mockSaveUpload,
  mockGetAiConfigFromEnv,
  mockAnalyzePlatePhoto,
  mockFoodLogCreate,
  mockSearchFoods,
  mockNutrientsForGrams,
} = vi.hoisted(() => ({
  mockFindFirst: vi.fn(),
  mockGetAuthenticatedApiUser: vi.fn(),
  mockRateLimit: vi.fn(),
  mockSaveUpload: vi.fn(),
  mockGetAiConfigFromEnv: vi.fn(),
  mockAnalyzePlatePhoto: vi.fn(),
  mockFoodLogCreate: vi.fn(),
  mockSearchFoods: vi.fn(),
  mockNutrientsForGrams: vi.fn(),
}));

vi.mock("@apnutri/db", async () => {
  const actualSearch = await vi.importActual<typeof import("../../../../packages/db/src/food-search")>(
    "../../../../packages/db/src/food-search",
  );
  const actualImport = await vi.importActual<typeof import("../../../../packages/db/src/importers/import-foods")>(
    "../../../../packages/db/src/importers/import-foods",
  );
  return {
    prisma: {
      mealPlan: { findFirst: mockFindFirst },
      foodLogEntry: { create: mockFoodLogCreate },
    },
    Channel: { WEB: "WEB", WHATSAPP: "WHATSAPP" },
    FoodLogSource: { AI_PHOTO: "AI_PHOTO" },
    FoodSource: { AI_ESTIMATED: "AI_ESTIMATED", TACO: "TACO" },
    normalizeSearch: actualImport.normalizeSearch,
    tokenizeFoodQuery: actualSearch.tokenizeFoodQuery,
    scoreFoodMatchRelevance: actualSearch.scoreFoodMatchRelevance,
    searchFoods: mockSearchFoods,
  };
});

vi.mock("@/lib/session", () => ({
  getAuthenticatedApiUser: mockGetAuthenticatedApiUser,
}));

vi.mock("@/lib/ai-access", async () => vi.importActual("../lib/ai-access"));

vi.mock("@/lib/rate-limit", () => ({
  rateLimit: mockRateLimit,
}));

vi.mock("@/lib/uploads", () => ({
  saveUpload: mockSaveUpload,
  deleteUploadFile: vi.fn(),
}));

vi.mock("@apnutri/ai", async () => {
  const actual = await vi.importActual<typeof import("../../../../packages/ai/src/index")>(
    "../../../../packages/ai/src/index",
  );
  return {
    ...actual,
    getAiConfigFromEnv: mockGetAiConfigFromEnv,
    analyzePlatePhoto: mockAnalyzePlatePhoto,
  };
});

vi.mock("@apnutri/nutrition", () => ({
  nutrientsForGrams: mockNutrientsForGrams,
}));

import { AI_MEAL_PLAN_REQUIRED_MESSAGE, hasAssignedMealPlan } from "../lib/ai-access";
import { POST as analyzePhotoPost } from "../app/api/diary/analyze-photo/route";

describe("AI access guard (assigned meal plan)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockRateLimit.mockResolvedValue(true);
    mockGetAiConfigFromEnv.mockReturnValue(null);
    mockSearchFoods.mockResolvedValue([]);
  });

  it("returns false without querying when userId is missing", async () => {
    expect(await hasAssignedMealPlan(null)).toBe(false);
    expect(await hasAssignedMealPlan(undefined)).toBe(false);
    expect(await hasAssignedMealPlan("")).toBe(false);
    expect(mockFindFirst).not.toHaveBeenCalled();
  });

  it("checks for an active, published, non-template meal plan assigned to the user", async () => {
    mockFindFirst.mockResolvedValueOnce({ id: "plan_1" });
    expect(await hasAssignedMealPlan("user_1")).toBe(true);
    expect(mockFindFirst).toHaveBeenCalledWith({
      where: {
        patientId: "user_1",
        isTemplate: false,
        isActive: true,
        publishedAt: { not: null },
      },
      select: { id: true },
    });

    mockFindFirst.mockResolvedValueOnce(null);
    expect(await hasAssignedMealPlan("user_2")).toBe(false);
  });

  it("rejects unauthenticated requests to /api/diary/analyze-photo with 401", async () => {
    mockGetAuthenticatedApiUser.mockResolvedValueOnce(null);
    const req = new NextRequest("http://localhost/api/diary/analyze-photo", { method: "POST" });
    const res = await analyzePhotoPost(req);
    expect(res.status).toBe(401);
    expect(mockFindFirst).not.toHaveBeenCalled();
    expect(mockSaveUpload).not.toHaveBeenCalled();
    expect(mockAnalyzePlatePhoto).not.toHaveBeenCalled();
  });

  it("returns 429 when rate limited before querying meal plan", async () => {
    mockGetAuthenticatedApiUser.mockResolvedValueOnce({ user: { id: "user_1", role: "PATIENT" } });
    mockRateLimit.mockResolvedValueOnce(false);
    const req = new NextRequest("http://localhost/api/diary/analyze-photo", { method: "POST" });
    const res = await analyzePhotoPost(req);
    expect(res.status).toBe(429);
    expect(mockFindFirst).not.toHaveBeenCalled();
    expect(mockSaveUpload).not.toHaveBeenCalled();
    expect(mockAnalyzePlatePhoto).not.toHaveBeenCalled();
  });

  it("blocks logged-in users without an assigned meal plan with 403 before upload or AI call", async () => {
    mockGetAuthenticatedApiUser.mockResolvedValueOnce({ user: { id: "user_no_plan", role: "PATIENT" } });
    mockFindFirst.mockResolvedValueOnce(null);

    const req = new NextRequest("http://localhost/api/diary/analyze-photo", { method: "POST" });
    const res = await analyzePhotoPost(req);
    const body = await res.json();

    expect(res.status).toBe(403);
    expect(body.error).toBe(AI_MEAL_PLAN_REQUIRED_MESSAGE);
    expect(mockSaveUpload).not.toHaveBeenCalled();
    expect(mockAnalyzePlatePhoto).not.toHaveBeenCalled();
  });

  it("allows logged-in users with an assigned meal plan to proceed past the guard", async () => {
    mockGetAuthenticatedApiUser.mockResolvedValueOnce({ user: { id: "user_with_plan", role: "PATIENT" } });
    mockFindFirst.mockResolvedValueOnce({ id: "plan_1" });
    mockSaveUpload.mockResolvedValueOnce("/api/files/meals/photo.jpg");
    mockFoodLogCreate.mockResolvedValueOnce({ id: "log_1" });

    const formData = new FormData();
    formData.append("file", new File(["fake-image"], "plate.jpg", { type: "image/jpeg" }));
    const req = new NextRequest("http://localhost/api/diary/analyze-photo", {
      method: "POST",
      body: formData,
    });

    const res = await analyzePhotoPost(req);
    expect(res.status).toBe(200);
    expect(mockSaveUpload).toHaveBeenCalledTimes(1);
  });

  it("forwards meal/recipe description helper and loggedAt to analyzePlatePhoto (APN-13)", async () => {
    mockGetAuthenticatedApiUser.mockResolvedValueOnce({ user: { id: "user_with_plan", role: "PATIENT" } });
    mockFindFirst.mockResolvedValueOnce({ id: "plan_1" });
    mockSaveUpload.mockResolvedValueOnce("/api/files/meals/plate.webp");
    mockGetAiConfigFromEnv.mockReturnValueOnce({
      provider: "gemini",
      apiKey: "test-key",
      model: "gemini-2.5-flash",
    });
    mockAnalyzePlatePhoto.mockResolvedValueOnce({
      mealGuess: "Almoço",
      summaryNote: "Prato com boa densidade proteica.",
      items: [
        {
          name: "Frango desfiado com azeite",
          searchTerm: "peito de frango cozido",
          estimatedGrams: 120,
          confidence: "high",
          notes: "120g conforme descrição",
        },
      ],
    });
    mockSearchFoods.mockResolvedValueOnce([
      { id: "food_1", name: "Frango, peito, cozido", energyKcal: 163, proteinG: 31, carbsG: 0, fatG: 3.2, fiberG: 0 },
    ]);
    mockNutrientsForGrams.mockReturnValueOnce({
      energyKcal: 196,
      proteinG: 37.2,
      carbsG: 0,
      fatG: 3.8,
      fiberG: 0,
    });
    mockFoodLogCreate.mockResolvedValueOnce({ id: "log_ai_1", mealName: "Almoço", grams: 120 });

    const tinyJpeg = await sharp({
      create: { width: 4, height: 4, channels: 3, background: { r: 180, g: 120, b: 80 } },
    })
      .jpeg()
      .toBuffer();

    const formData = new FormData();
    formData.append("file", new File([new Uint8Array(tinyJpeg)], "plate.jpg", { type: "image/jpeg" }));
    formData.append("mealName", "Almoço");
    formData.append("description", "120g de frango desfiado refogado em 1 col. chá de azeite");
    formData.append("loggedAt", "2026-12-20T12:00:00");

    const req = new NextRequest("http://localhost/api/diary/analyze-photo", {
      method: "POST",
      body: formData,
    });

    const res = await analyzePhotoPost(req);
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(body.aiEnabled).toBe(true);
    expect(body.descriptionUsed).toBe(true);
    expect(mockAnalyzePlatePhoto).toHaveBeenCalledTimes(1);
    expect(mockAnalyzePlatePhoto.mock.calls[0][2]).toBe(
      "120g de frango desfiado refogado em 1 col. chá de azeite",
    );
    expect(mockFoodLogCreate).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          mealName: "Almoço",
          loggedAt: new Date("2026-12-20T12:00:00"),
          notes: "120g conforme descrição",
        }),
      }),
    );
  });

  it("keeps backward compatibility with legacy caption field in /api/diary/analyze-photo (APN-13)", async () => {
    mockGetAuthenticatedApiUser.mockResolvedValueOnce({ user: { id: "user_with_plan", role: "PATIENT" } });
    mockFindFirst.mockResolvedValueOnce({ id: "plan_1" });
    mockSaveUpload.mockResolvedValueOnce("/api/files/meals/plate2.webp");
    mockFoodLogCreate.mockResolvedValueOnce({ id: "log_legacy_1" });

    const formData = new FormData();
    formData.append("file", new File(["fake-image"], "plate.jpg", { type: "image/jpeg" }));
    formData.append("caption", "Panqueca de banana com 2 ovos e aveia");

    const req = new NextRequest("http://localhost/api/diary/analyze-photo", {
      method: "POST",
      body: formData,
    });

    const res = await analyzePhotoPost(req);
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(body.descriptionUsed).toBe(true);
    expect(mockFoodLogCreate).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          customLabel: "Panqueca de banana com 2 ovos e aveia",
          notes: "Panqueca de banana com 2 ovos e aveia",
        }),
      }),
    );
  });

  it("uses AI estimatedPer100g fallback so /api/diary/analyze-photo never logs 0 kcal when catalog misses (APN-16)", async () => {
    mockGetAuthenticatedApiUser.mockResolvedValueOnce({ user: { id: "user_with_plan", role: "PATIENT" } });
    mockFindFirst.mockResolvedValueOnce({ id: "plan_1" });
    mockSaveUpload.mockResolvedValueOnce("/api/files/meals/plate3.webp");
    mockGetAiConfigFromEnv.mockReturnValueOnce({
      provider: "gemini",
      apiKey: "test-key",
      model: "gemini-2.5-flash",
    });
    mockAnalyzePlatePhoto.mockResolvedValueOnce({
      mealGuess: "Lanche da tarde",
      summaryNote: "Tapioca com queijo coalho.",
      items: [
        {
          name: "Tapioca com queijo coalho",
          searchTerm: "tapioca queijo coalho",
          estimatedGrams: 120,
          estimatedPer100g: { energyKcal: 265, proteinG: 9.5, carbsG: 36, fatG: 9.2, fiberG: 0.8 },
          confidence: "high",
        },
      ],
    });
    mockSearchFoods.mockResolvedValue([]);
    mockNutrientsForGrams.mockImplementation((food, grams) => ({
      grams,
      energyKcal: Math.round(((food.energyKcal * grams) / 100) * 10) / 10,
      proteinG: Math.round(((food.proteinG * grams) / 100) * 10) / 10,
      carbsG: Math.round(((food.carbsG * grams) / 100) * 10) / 10,
      fatG: Math.round(((food.fatG * grams) / 100) * 10) / 10,
      fiberG: Math.round(((food.fiberG * grams) / 100) * 10) / 10,
    }));
    mockFoodLogCreate.mockResolvedValueOnce({ id: "log_ai_est", energyKcal: 318 });

    const tinyJpeg = await sharp({
      create: { width: 4, height: 4, channels: 3, background: { r: 220, g: 190, b: 140 } },
    })
      .jpeg()
      .toBuffer();

    const formData = new FormData();
    formData.append("file", new File([new Uint8Array(tinyJpeg)], "tapioca.jpg", { type: "image/jpeg" }));
    const req = new NextRequest("http://localhost/api/diary/analyze-photo", {
      method: "POST",
      body: formData,
    });

    const res = await analyzePhotoPost(req);
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(body.totalKcal).toBe(318);
    expect(mockFoodLogCreate).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          energyKcal: 318,
          proteinG: 11.4,
          carbsG: 43.2,
          fatG: 11,
        }),
      }),
    );
  });
});
