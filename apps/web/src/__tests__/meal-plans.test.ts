import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

const {
  mockFindUnique,
  mockUpdateMany,
  mockUpdate,
  mockCreate,
  mockDelete,
  mockMealDeleteMany,
  mockMealCreate,
  mockMealItemCreate,
  mockSubCreateMany,
  mockTransaction,
  mockGetAuthenticatedApiUser,
  mockEmitWebhookEvent,
  mockRevalidatePath,
} = vi.hoisted(() => ({
  mockFindUnique: vi.fn(),
  mockUpdateMany: vi.fn(),
  mockUpdate: vi.fn(),
  mockCreate: vi.fn(),
  mockDelete: vi.fn(),
  mockMealDeleteMany: vi.fn(),
  mockMealCreate: vi.fn(),
  mockMealItemCreate: vi.fn(),
  mockSubCreateMany: vi.fn(),
  mockTransaction: vi.fn(),
  mockGetAuthenticatedApiUser: vi.fn(),
  mockEmitWebhookEvent: vi.fn(),
  mockRevalidatePath: vi.fn(),
}));

vi.mock("@apnutri/db", () => ({
  prisma: {
    mealPlan: {
      findUnique: mockFindUnique,
      updateMany: mockUpdateMany,
      update: mockUpdate,
      create: mockCreate,
      delete: mockDelete,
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
    $transaction: mockTransaction,
  },
}));

vi.mock("@/lib/session", () => ({
  getAuthenticatedApiUser: mockGetAuthenticatedApiUser,
}));

vi.mock("@/lib/webhooks", () => ({
  emitWebhookEvent: mockEmitWebhookEvent,
}));

vi.mock("@/lib/cache", () => ({
  invalidatePatientPlanSnapshotCache: vi.fn().mockResolvedValue(undefined),
}));

vi.mock("@/lib/pdf-cache", () => ({
  invalidateMealPlanPdfCache: vi.fn().mockResolvedValue(undefined),
}));

vi.mock("@/lib/admin-labels", async () => vi.importActual("../lib/admin-labels"));
vi.mock("@/lib/meal-plans", async () => vi.importActual("../lib/meal-plans"));

vi.mock("next/cache", () => ({
  revalidatePath: mockRevalidatePath,
}));

import {
  computeGramsForMeasure,
  computeQuantityForMeasure,
  formatQuantityPtBr,
  getMealPlanStatus,
  parseFlexiblePositiveNumber,
  sortPatientMealPlans,
  stepMealQuantity,
} from "../lib/meal-plan-utils";
import {
  activatePatientMealPlan,
  deactivatePatientMealPlan,
  deleteMealPlanById,
} from "../lib/meal-plans";
import { DELETE, PATCH, PUT } from "../app/api/meal-plans/[id]/route";

describe("meal-plan-utils", () => {
  it("resolves active, history, and draft statuses accurately", () => {
    expect(getMealPlanStatus({ isActive: true, publishedAt: "2026-12-20T12:00:00Z" })).toBe("active");
    expect(getMealPlanStatus({ isActive: false, publishedAt: "2026-12-20T12:00:00Z" })).toBe("history");
    expect(getMealPlanStatus({ isActive: false, publishedAt: null })).toBe("draft");
    expect(getMealPlanStatus({ isActive: true, publishedAt: null })).toBe("draft");
  });

  it("sorts active plan first, followed by most recently updated", () => {
    const sorted = sortPatientMealPlans([
      { id: "old", isActive: false, updatedAt: "2026-12-01T10:00:00Z" },
      { id: "newest_draft", isActive: false, updatedAt: "2026-12-20T10:00:00Z" },
      { id: "active_older", isActive: true, updatedAt: "2026-12-10T10:00:00Z" },
    ]);
    expect(sorted.map((p) => p.id)).toEqual(["active_older", "newest_draft", "old"]);
  });

  it("formats and parses pt-BR quantities flexibly", () => {
    expect(formatQuantityPtBr(1)).toBe("1");
    expect(formatQuantityPtBr(1.5)).toBe("1,5");
    expect(formatQuantityPtBr(0.25000001)).toBe("0,25");
    expect(parseFlexiblePositiveNumber("1,5")).toBe(1.5);
    expect(parseFlexiblePositiveNumber("2.25")).toBe(2.25);
    expect(parseFlexiblePositiveNumber("150")).toBe(150);
    expect(parseFlexiblePositiveNumber("")).toBeNull();
    expect(parseFlexiblePositiveNumber("0")).toBeNull();
    expect(parseFlexiblePositiveNumber("-2")).toBeNull();
  });

  it("steps quantities cleanly for both household measures and grams mode", () => {
    expect(stepMealQuantity(1, 1, false)).toBe(1.5);
    expect(stepMealQuantity(1, -1, false)).toBe(0.75);
    expect(stepMealQuantity(0.25, -1, false)).toBe(0.25);
    expect(stepMealQuantity(100, 1, true)).toBe(110);
    expect(stepMealQuantity(100, -1, true)).toBe(90);
    expect(stepMealQuantity(50, -1, true)).toBe(45);
    expect(stepMealQuantity(3, -1, true)).toBe(1);
  });

  it("converts grams and household measures accurately", () => {
    expect(computeGramsForMeasure(2, 45)).toBe(90);
    expect(computeGramsForMeasure(120, null)).toBe(120);
    expect(computeQuantityForMeasure(90, 45)).toEqual({ quantity: 2, grams: 90 });
    expect(computeQuantityForMeasure(25, 100)).toEqual({ quantity: 0.25, grams: 25 });
  });
});

describe("meal-plans active lifecycle & API routes", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockTransaction.mockImplementation(async (cb: (tx: unknown) => Promise<unknown>) =>
      cb({
        mealPlan: {
          updateMany: mockUpdateMany,
          update: mockUpdate,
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
      }),
    );
  });

  it("deactivates previous active plans and publishes when activating a patient plan", async () => {
    mockFindUnique.mockResolvedValueOnce({
      id: "plan_2",
      patientId: "patient_1",
      isTemplate: false,
      isActive: false,
      publishedAt: null,
      title: "Fase 2",
    });
    mockUpdate.mockResolvedValueOnce({
      id: "plan_2",
      patientId: "patient_1",
      isActive: true,
      publishedAt: new Date("2026-12-20T12:00:00Z"),
      title: "Fase 2",
    });

    const res = await activatePatientMealPlan("plan_2");
    expect(res.ok).toBe(true);
    expect(mockUpdateMany).toHaveBeenCalledWith({
      where: {
        patientId: "patient_1",
        isTemplate: false,
        id: { not: "plan_2" },
        isActive: true,
      },
      data: { isActive: false },
    });
    expect(mockUpdate).toHaveBeenCalledWith({
      where: { id: "plan_2" },
      data: expect.objectContaining({ isActive: true, publishedAt: expect.any(Date) }),
    });
    expect(mockEmitWebhookEvent).toHaveBeenCalledWith(
      "mealplan.published",
      expect.objectContaining({ mealPlanId: "plan_2", patientId: "patient_1" }),
    );
  });

  it("rejects activating a template as a patient active plan", async () => {
    mockFindUnique.mockResolvedValueOnce({
      id: "tpl_1",
      patientId: null,
      isTemplate: true,
      isActive: false,
      publishedAt: null,
      title: "Template Base",
    });
    const res = await activatePatientMealPlan("tpl_1");
    expect(res.ok).toBe(false);
    if (!res.ok) expect(res.status).toBe(400);
    expect(mockTransaction).not.toHaveBeenCalled();
  });

  it("deactivates a patient plan without clearing publishedAt", async () => {
    mockFindUnique.mockResolvedValueOnce({
      id: "plan_1",
      patientId: "patient_1",
      isTemplate: false,
      isActive: true,
      publishedAt: new Date("2026-12-10T10:00:00Z"),
    });
    mockUpdate.mockResolvedValueOnce({ id: "plan_1", patientId: "patient_1", isActive: false });

    const res = await deactivatePatientMealPlan("plan_1");
    expect(res.ok).toBe(true);
    expect(mockUpdate).toHaveBeenCalledWith({
      where: { id: "plan_1" },
      data: { isActive: false },
    });
  });

  it("returns 404 when deleting a non-existent meal plan", async () => {
    mockFindUnique.mockResolvedValueOnce(null);
    const res = await deleteMealPlanById("missing");
    expect(res.ok).toBe(false);
    if (!res.ok) expect(res.status).toBe(404);
    expect(mockDelete).not.toHaveBeenCalled();
  });

  it("preserves isActive and publishedAt when PUT saves without publish/activate flags", async () => {
    mockGetAuthenticatedApiUser.mockResolvedValueOnce({ user: { id: "nutri_1", role: "NUTRITIONIST" } });
    const existingPublished = new Date("2026-12-18T10:00:00Z");
    mockFindUnique
      .mockResolvedValueOnce({
        id: "plan_1",
        patientId: "patient_1",
        isTemplate: false,
        isActive: true,
        publishedAt: existingPublished,
        targetKcal: 1800,
        targetProteinG: 120,
        targetCarbsG: 200,
        targetFatG: 50,
        targetFiberG: 28,
        waterMl: 2200,
      })
      .mockResolvedValueOnce({ id: "plan_1", isActive: true, publishedAt: existingPublished, meals: [] });

    const req = new NextRequest("http://localhost/api/meal-plans/plan_1", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ title: "Plano atualizado", meals: [] }),
    });
    const res = await PUT(req, { params: Promise.resolve({ id: "plan_1" }) });
    expect(res.status).toBe(200);
    expect(mockUpdate).toHaveBeenCalledWith({
      where: { id: "plan_1" },
      data: expect.objectContaining({
        title: "Plano atualizado",
        isActive: true,
        publishedAt: existingPublished,
      }),
    });
  });

  it("blocks patients from calling PATCH or DELETE on meal plans", async () => {
    mockGetAuthenticatedApiUser.mockResolvedValueOnce({ user: { id: "pat_1", role: "PATIENT" } });
    const patchReq = new NextRequest("http://localhost/api/meal-plans/plan_1", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "activate" }),
    });
    const patchRes = await PATCH(patchReq, { params: Promise.resolve({ id: "plan_1" }) });
    expect(patchRes.status).toBe(403);

    mockGetAuthenticatedApiUser.mockResolvedValueOnce({ user: { id: "pat_1", role: "PATIENT" } });
    const delReq = new NextRequest("http://localhost/api/meal-plans/plan_1", { method: "DELETE" });
    const delRes = await DELETE(delReq, { params: Promise.resolve({ id: "plan_1" }) });
    expect(delRes.status).toBe(403);
  });
});
