import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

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

vi.mock("@apnutri/db", () => ({
  prisma: {
    mealPlan: { findFirst: mockFindFirst },
    foodLogEntry: { create: mockFoodLogCreate },
  },
  FoodLogSource: { AI_PHOTO: "AI_PHOTO" },
  searchFoods: mockSearchFoods,
}));

vi.mock("@/lib/session", () => ({
  getAuthenticatedApiUser: mockGetAuthenticatedApiUser,
}));

vi.mock("@/lib/ai-access", async () => vi.importActual("../lib/ai-access"));

vi.mock("@/lib/rate-limit", () => ({
  rateLimit: mockRateLimit,
}));

vi.mock("@/lib/uploads", () => ({
  saveUpload: mockSaveUpload,
}));

vi.mock("@apnutri/ai", () => ({
  getAiConfigFromEnv: mockGetAiConfigFromEnv,
  analyzePlatePhoto: mockAnalyzePlatePhoto,
}));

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
});
