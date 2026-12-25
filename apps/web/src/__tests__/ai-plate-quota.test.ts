import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import sharp from "sharp";

const {
  mockGetAuth,
  mockRateLimit,
  mockMealPlanFindFirst,
  mockUserFindUnique,
  mockUsageCount,
  mockUsageCreate,
  mockUsageDeleteMany,
  mockFoodLogCreate,
  mockFoodLogFindMany,
  mockFoodLogDeleteMany,
  mockSaveUpload,
  mockDeleteUploadFile,
  mockGetAiConfigFromEnv,
  mockAnalyzePlatePhoto,
  mockGetSettings,
} = vi.hoisted(() => ({
  mockGetAuth: vi.fn(),
  mockRateLimit: vi.fn(),
  mockMealPlanFindFirst: vi.fn(),
  mockUserFindUnique: vi.fn(),
  mockUsageCount: vi.fn(),
  mockUsageCreate: vi.fn(),
  mockUsageDeleteMany: vi.fn(),
  mockFoodLogCreate: vi.fn(),
  mockFoodLogFindMany: vi.fn(),
  mockFoodLogDeleteMany: vi.fn(),
  mockSaveUpload: vi.fn(),
  mockDeleteUploadFile: vi.fn(),
  mockGetAiConfigFromEnv: vi.fn(),
  mockAnalyzePlatePhoto: vi.fn(),
  mockGetSettings: vi.fn(),
}));

vi.mock("@apnutri/db", async () => {
  const actualSearch = await vi.importActual<typeof import("../../../../packages/db/src/food-search")>(
    "../../../../packages/db/src/food-search",
  );
  const actualImport = await vi.importActual<typeof import("../../../../packages/db/src/importers/import-foods")>(
    "../../../../packages/db/src/importers/import-foods",
  );
  return {
    Channel: { WEB: "WEB", WHATSAPP: "WHATSAPP" },
    FoodLogSource: { AI_PHOTO: "AI_PHOTO", SEARCH: "SEARCH" },
    FoodSource: { TACO: "TACO", AI_ESTIMATED: "AI_ESTIMATED" },
    normalizeSearch: actualImport.normalizeSearch,
    tokenizeFoodQuery: actualSearch.tokenizeFoodQuery,
    scoreFoodMatchRelevance: actualSearch.scoreFoodMatchRelevance,
    searchFoods: vi.fn().mockResolvedValue([]),
    prisma: {
      mealPlan: { findFirst: mockMealPlanFindFirst },
      user: { findUnique: mockUserFindUnique },
      aiUsageLog: {
        count: mockUsageCount,
        create: mockUsageCreate,
        deleteMany: mockUsageDeleteMany,
      },
      foodLogEntry: {
        create: mockFoodLogCreate,
        findMany: mockFoodLogFindMany,
        deleteMany: mockFoodLogDeleteMany,
        findFirst: vi.fn().mockResolvedValue(null),
      },
    },
  };
});

vi.mock("@/lib/session", () => ({
  getAuthenticatedApiUser: mockGetAuth,
}));

vi.mock("@/lib/rate-limit", () => ({
  rateLimit: mockRateLimit,
}));

vi.mock("@/lib/uploads", () => ({
  saveUpload: mockSaveUpload,
  deleteUploadFile: mockDeleteUploadFile,
}));

vi.mock("@/lib/settings", () => ({
  getSettings: mockGetSettings,
}));

vi.mock("@/lib/ai-access", async () => vi.importActual("../lib/ai-access"));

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

import {
  clampDailyLimit,
  DEFAULT_AI_PLATE_DAILY_LIMIT,
  getTimezoneDayBounds,
  resolveEnvDailyLimit,
} from "../lib/ai-plate-quota";
import { deletePatientFoodLogs } from "../lib/diary-deletion";
import { GET as getAnalyzeQuota, POST as postAnalyzePhoto } from "../app/api/diary/analyze-photo/route";

async function buildPhotoRequest() {
  const tinyJpeg = await sharp({
    create: { width: 4, height: 4, channels: 3, background: { r: 160, g: 120, b: 90 } },
  })
    .jpeg()
    .toBuffer();
  const fd = new FormData();
  fd.append("file", new File([new Uint8Array(tinyJpeg)], "meal.jpg", { type: "image/jpeg" }));
  fd.append("mealName", "Almoço");
  return new NextRequest("http://localhost/api/diary/analyze-photo", {
    method: "POST",
    body: fd,
  });
}

describe("Daily AI plate analysis usage limit (APN-18)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockGetAuth.mockResolvedValue({ user: { id: "patient_1", role: "PATIENT" } });
    mockRateLimit.mockResolvedValue(true);
    mockMealPlanFindFirst.mockResolvedValue({ id: "plan_1" });
    mockUserFindUnique.mockResolvedValue({ timezone: "America/Sao_Paulo" });
    mockGetSettings.mockResolvedValue({ integrations: { aiPlateDailyLimit: 3 } });
    mockSaveUpload.mockResolvedValue("/api/files/meals/0123456789abcdef01234567.webp");
    mockDeleteUploadFile.mockResolvedValue(undefined);
    mockGetAiConfigFromEnv.mockReturnValue({
      provider: "gemini",
      apiKey: "test-key",
      model: "gemini-2.5-flash",
    });
    mockUsageCreate.mockResolvedValue({ id: "usage_1" });
    mockUsageDeleteMany.mockResolvedValue({ count: 1 });
  });

  it("clamps daily limits safely and computes 24h timezone day bounds", () => {
    expect(DEFAULT_AI_PLATE_DAILY_LIMIT).toBe(5);
    expect(clampDailyLimit(-10)).toBe(0);
    expect(clampDailyLimit(250)).toBe(100);
    expect(clampDailyLimit("7")).toBe(7);
    expect(resolveEnvDailyLimit({} as NodeJS.ProcessEnv)).toBe(5);
    expect(resolveEnvDailyLimit({ AI_PLATE_DAILY_LIMIT: "8" } as unknown as NodeJS.ProcessEnv)).toBe(8);

    const bounds = getTimezoneDayBounds(new Date("2026-12-24T15:30:00.000Z"), "America/Sao_Paulo");
    expect(bounds.timezone).toBe("America/Sao_Paulo");
    expect(bounds.end.getTime() - bounds.start.getTime()).toBe(86_400_000);
    expect(bounds.start.toISOString()).toBe("2026-12-24T03:00:00.000Z");
  });

  it("returns current quota status from GET /api/diary/analyze-photo", async () => {
    mockUsageCount.mockResolvedValueOnce(2);
    const res = await getAnalyzeQuota();
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(body.quota.limit).toBe(3);
    expect(body.quota.used).toBe(2);
    expect(body.quota.remaining).toBe(1);
    expect(typeof body.quota.resetsAt).toBe("string");
  });

  it("blocks POST /api/diary/analyze-photo with 429 AI_DAILY_LIMIT_REACHED before upload or Gemini call", async () => {
    mockUsageCount.mockResolvedValueOnce(3);

    const req = await buildPhotoRequest();
    const res = await postAnalyzePhoto(req);
    const body = await res.json();

    expect(res.status).toBe(429);
    expect(body.code).toBe("AI_DAILY_LIMIT_REACHED");
    expect(body.quota).toMatchObject({ limit: 3, used: 3, remaining: 0 });
    expect(mockSaveUpload).not.toHaveBeenCalled();
    expect(mockAnalyzePlatePhoto).not.toHaveBeenCalled();
    expect(mockUsageCreate).not.toHaveBeenCalled();
  });

  it("reserves quota on success and returns updated remaining count", async () => {
    mockUsageCount.mockResolvedValue(1);
    mockAnalyzePlatePhoto.mockResolvedValueOnce({
      mealGuess: "Almoço",
      summaryNote: "Ótima refeição.",
      items: [
        {
          name: "Arroz com feijão",
          searchTerm: "arroz cozido",
          estimatedGrams: 150,
          estimatedPer100g: { energyKcal: 130, proteinG: 4, carbsG: 26, fatG: 1, fiberG: 3 },
          confidence: "high",
        },
      ],
    });
    mockFoodLogCreate.mockResolvedValueOnce({ id: "log_1", energyKcal: 195 });

    const req = await buildPhotoRequest();
    const res = await postAnalyzePhoto(req);
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(mockUsageCreate).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          userId: "patient_1",
          feature: "PLATE_PHOTO",
          channel: "WEB",
          model: "gemini-2.5-flash",
        }),
      }),
    );
    expect(body.quota).toMatchObject({ limit: 3, used: 2, remaining: 1 });
  });

  it("releases reserved quota slot and cleans uploaded photo when Gemini provider fails", async () => {
    mockUsageCount.mockResolvedValue(1);
    mockAnalyzePlatePhoto.mockRejectedValueOnce(new Error("Gemini 503 overloaded"));

    const req = await buildPhotoRequest();
    const res = await postAnalyzePhoto(req);

    expect(res.status).toBe(502);
    expect(mockUsageDeleteMany).toHaveBeenCalledWith({ where: { id: "usage_1" } });
    expect(mockDeleteUploadFile).toHaveBeenCalledWith(
      "/api/files/meals/0123456789abcdef01234567.webp",
      "meals",
    );
  });

  it("does NOT reset daily AI usage quota when a meal log is deleted (APN-17 + APN-18 integrity)", async () => {
    mockFoodLogFindMany.mockResolvedValueOnce([
      { id: "log_ai_1", photoPath: "/api/files/meals/0123456789abcdef01234567.webp" },
    ]);
    mockFoodLogDeleteMany.mockResolvedValueOnce({ count: 1 });

    const result = await deletePatientFoodLogs("patient_1", { id: "log_ai_1" });
    expect(result.deletedCount).toBe(1);
    expect(mockUsageDeleteMany).not.toHaveBeenCalled();
  });
});
