import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { buildWeightedShoppingList } from "@apnutri/nutrition";

const {
  mockFindUnique,
  mockFindMany,
  mockFindFirst,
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
  mockFindMany: vi.fn(),
  mockFindFirst: vi.fn(),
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
      findMany: mockFindMany,
      findFirst: mockFindFirst,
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
  invalidateConsolidatedMealPlanPdfCache: vi.fn().mockResolvedValue(undefined),
}));

vi.mock("@/lib/admin-labels", async () => vi.importActual("../lib/admin-labels"));
vi.mock("@/lib/meal-plans", async () => vi.importActual("../lib/meal-plans"));

vi.mock("next/cache", () => ({
  revalidatePath: mockRevalidatePath,
}));

import {
  computeGramsForMeasure,
  computePlanVariantWeights,
  computeQuantityForMeasure,
  formatQuantityPtBr,
  formatShoppingBreakdown,
  formatWeekdaysLabel,
  getComplementaryWeekdays,
  getMealPlanStatus,
  parseFlexiblePositiveNumber,
  selectActiveMealPlanForWeekday,
  sortPatientMealPlans,
  stepMealQuantity,
} from "../lib/meal-plan-utils";
import {
  activatePatientMealPlan,
  cloneMealPlanAsVariant,
  deactivatePatientMealPlan,
  deleteMealPlanById,
  getActiveMealPlans,
} from "../lib/meal-plans";
import { renderConsolidatedMealPlanPdfBuffer, renderMealPlanPdfBuffer } from "../lib/meal-plan-pdf";
import { DELETE, PATCH, PUT } from "../app/api/meal-plans/[id]/route";

describe("meal-plan-utils", () => {
  it("resolves active, history, and draft statuses accurately", () => {
    expect(getMealPlanStatus({ isActive: true, publishedAt: "2026-12-20T12:00:00Z" })).toBe("active");
    expect(getMealPlanStatus({ isActive: false, publishedAt: "2026-12-20T12:00:00Z" })).toBe("history");
    expect(getMealPlanStatus({ isActive: false, publishedAt: null })).toBe("draft");
    expect(getMealPlanStatus({ isActive: true, publishedAt: null })).toBe("draft");
  });

  it("sorts active plan first (respecting displayOrder among active), followed by most recently updated", () => {
    const sorted = sortPatientMealPlans([
      { id: "old", isActive: false, updatedAt: "2026-12-01T10:00:00Z" },
      { id: "newest_draft", isActive: false, updatedAt: "2026-12-20T10:00:00Z" },
      { id: "active_older", isActive: true, updatedAt: "2026-12-10T10:00:00Z" },
    ]);
    expect(sorted.map((p) => p.id)).toEqual(["active_older", "newest_draft", "old"]);

    const multiActive = sortPatientMealPlans([
      { id: "rest", isActive: true, displayOrder: 2, updatedAt: "2026-12-21T10:00:00Z" },
      { id: "training", isActive: true, displayOrder: 0, updatedAt: "2026-12-20T10:00:00Z" },
      { id: "draft", isActive: false, displayOrder: 0, updatedAt: "2026-12-22T10:00:00Z" },
    ]);
    expect(multiActive.map((p) => p.id)).toEqual(["training", "rest", "draft"]);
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

  it("selects active meal plan by weekday with legacy single-plan and displayOrder fallbacks", () => {
    const legacySingle = [{ id: "legacy", weekdays: [] as number[], displayOrder: 0 }];
    expect(selectActiveMealPlanForWeekday(legacySingle, 0)?.id).toBe("legacy");
    expect(selectActiveMealPlanForWeekday(legacySingle, 3)?.id).toBe("legacy");

    const routine = [
      { id: "rest", weekdays: [0, 6], displayOrder: 1 },
      { id: "train", weekdays: [1, 2, 3, 4, 5], displayOrder: 0 },
    ];
    expect(selectActiveMealPlanForWeekday(routine, 1)?.id).toBe("train"); // Monday
    expect(selectActiveMealPlanForWeekday(routine, 5)?.id).toBe("train"); // Friday
    expect(selectActiveMealPlanForWeekday(routine, 6)?.id).toBe("rest"); // Saturday
    expect(selectActiveMealPlanForWeekday(routine, 0)?.id).toBe("rest"); // Sunday

    // Unassigned weekday falls back to wildcard plan (empty weekdays) or lowest displayOrder
    const withWildcard = [
      { id: "train", weekdays: [1, 3, 5], displayOrder: 0 },
      { id: "default_rest", weekdays: [], displayOrder: 1 },
    ];
    expect(selectActiveMealPlanForWeekday(withWildcard, 1)?.id).toBe("train");
    expect(selectActiveMealPlanForWeekday(withWildcard, 2)?.id).toBe("default_rest");

    const partialNoWildcard = [
      { id: "b", weekdays: [5, 6], displayOrder: 2 },
      { id: "a", weekdays: [1, 2, 3], displayOrder: 0 },
    ];
    expect(selectActiveMealPlanForWeekday(partialNoWildcard, 4)?.id).toBe("a"); // Thursday -> lowest displayOrder
  });

  it("computes variant weights and complementary weekdays accurately", () => {
    expect(getComplementaryWeekdays([1, 2, 3, 4, 5])).toEqual([0, 6]);
    expect(formatWeekdaysLabel([1, 2, 3, 4, 5])).toBe("Seg a Sex");
    expect(formatWeekdaysLabel([0, 6])).toBe("Sáb e Dom");
    expect(formatWeekdaysLabel([])).toBe("Todos os dias");

    // Legacy single plan -> weight 7
    const singleWeights = computePlanVariantWeights([
      { id: "single", title: "Plano Único", variantLabel: null, weekdays: [], displayOrder: 0 },
    ]);
    expect(singleWeights).toHaveLength(1);
    expect(singleWeights[0].days).toBe(7);

    // 4 days Training + 3 days Rest -> exact 4 and 3
    const fourThree = computePlanVariantWeights([
      {
        id: "train",
        title: "Hipertrofia — Treino",
        variantLabel: "Dia de Treino",
        weekdays: [1, 2, 4, 5],
        displayOrder: 0,
      },
      {
        id: "rest",
        title: "Hipertrofia — Descanso",
        variantLabel: "Dia de Descanso",
        weekdays: [0, 3, 6],
        displayOrder: 1,
      },
    ]);
    expect(fourThree.map((w) => ({ id: w.plan.id, days: w.days, label: w.label }))).toEqual([
      { id: "train", days: 4, label: "Dia de Treino" },
      { id: "rest", days: 3, label: "Dia de Descanso" },
    ]);
    expect(formatShoppingBreakdown(fourThree)).toBe("4× Dia de Treino + 3× Dia de Descanso");
  });

  it("computes exact weighted shopping list sums for 4x Training + 3x Rest", () => {
    const rice = {
      id: "rice",
      name: "Arroz branco cozido",
      category: "Cereais",
      energyKcal: 128,
      proteinG: 2.5,
      carbsG: 28,
      fatG: 0.2,
      fiberG: 1.6,
    };
    const chicken = {
      id: "chicken",
      name: "Peito de frango grelhado",
      category: "Carnes",
      energyKcal: 159,
      proteinG: 32,
      carbsG: 0,
      fatG: 2.5,
      fiberG: 0,
    };
    const whey = {
      id: "whey",
      name: "Whey protein isolado",
      category: "Suplementos",
      energyKcal: 370,
      proteinG: 85,
      carbsG: 3,
      fatG: 1,
      fiberG: 0,
    };

    const trainingMeals = [
      { name: "Almoço", items: [{ food: rice, grams: 250 }, { food: chicken, grams: 150 }] },
      { name: "Pós-treino", items: [{ food: whey, grams: 30 }] },
    ];
    const restMeals = [
      { name: "Almoço", items: [{ food: rice, grams: 100 }, { food: chicken, grams: 150 }] },
    ];

    const groups = buildWeightedShoppingList([
      { meals: trainingMeals, days: 4 },
      { meals: restMeals, days: 3 },
    ]);

    const byId = new Map(groups.flatMap((g) => g.items).map((i) => [i.foodId, i]));
    // Rice: 4*250 + 3*100 = 1300g = 1,3 kg
    expect(byId.get("rice")?.totalGrams).toBe(1300);
    expect(byId.get("rice")?.displayAmount).toBe("1,3 kg");
    // Chicken: 4*150 + 3*150 = 1050g = 1,05 kg
    expect(byId.get("chicken")?.totalGrams).toBe(1050);
    expect(byId.get("chicken")?.displayAmount).toBe("1,05 kg");
    // Whey: 4*30 + 3*0 = 120g
    expect(byId.get("whey")?.totalGrams).toBe(120);
    expect(byId.get("whey")?.displayAmount).toBe("120 g");
  });
});

describe("meal-plans multi-active lifecycle & API routes", () => {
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

  it("activates and publishes a patient plan WITHOUT deactivating other active plans (APN-23 multi-active coexistence)", async () => {
    mockFindUnique.mockResolvedValueOnce({
      id: "plan_2",
      patientId: "patient_1",
      isTemplate: false,
      isActive: false,
      publishedAt: null,
      title: "Dia de Descanso",
    });
    mockUpdate.mockResolvedValueOnce({
      id: "plan_2",
      patientId: "patient_1",
      isActive: true,
      publishedAt: new Date("2026-12-20T12:00:00Z"),
      title: "Dia de Descanso",
    });

    const res = await activatePatientMealPlan("plan_2");
    expect(res.ok).toBe(true);
    expect(mockUpdateMany).not.toHaveBeenCalled();
    expect(mockUpdate).toHaveBeenCalledWith({
      where: { id: "plan_2" },
      data: expect.objectContaining({ isActive: true, publishedAt: expect.any(Date) }),
    });
    expect(mockEmitWebhookEvent).toHaveBeenCalledWith(
      "mealplan.published",
      expect.objectContaining({ mealPlanId: "plan_2", patientId: "patient_1" }),
    );
  });

  it("returns all active plans ordered by displayOrder and falls back to latest published legacy plan when none isActive", async () => {
    mockFindMany.mockResolvedValueOnce([
      { id: "p_train", displayOrder: 0, isActive: true, meals: [] },
      { id: "p_rest", displayOrder: 1, isActive: true, meals: [] },
    ]);
    const active = await getActiveMealPlans("patient_1");
    expect(active.map((p) => p.id)).toEqual(["p_train", "p_rest"]);
    expect(mockFindFirst).not.toHaveBeenCalled();

    // Legacy fallback when no plan has isActive=true
    mockFindMany.mockResolvedValueOnce([]);
    mockFindFirst.mockResolvedValueOnce({ id: "p_legacy", isActive: false, publishedAt: new Date(), meals: [] });
    const legacy = await getActiveMealPlans("patient_legacy");
    expect(legacy.map((p) => p.id)).toEqual(["p_legacy"]);
  });

  it("clones a plan as a complementary routine variation", async () => {
    mockFindUnique
      .mockResolvedValueOnce({
        id: "plan_train",
        title: "Hipertrofia — Dia de Treino",
        patientId: "patient_1",
        isTemplate: false,
        variantLabel: "Dia de Treino",
        weekdays: [1, 2, 3, 4, 5],
        displayOrder: 0,
      })
      .mockResolvedValueOnce({
        id: "plan_train",
        title: "Hipertrofia — Dia de Treino",
        patientId: "patient_1",
        isTemplate: false,
        calculationId: null,
        variantLabel: "Dia de Treino",
        weekdays: [1, 2, 3, 4, 5],
        displayOrder: 0,
        notes: "Beber água",
        bodyMd: null,
        recipesJson: null,
        targetKcal: 2400,
        targetProteinG: 160,
        targetCarbsG: 280,
        targetFatG: 70,
        targetFiberG: 30,
        waterMl: 3000,
        meals: [],
      });
    mockCreate.mockResolvedValueOnce({
      id: "plan_rest",
      patientId: "patient_1",
      title: "Hipertrofia — Dia de Descanso",
      variantLabel: "Dia de Descanso",
      weekdays: [0, 6],
      displayOrder: 1,
      isActive: true,
      publishedAt: new Date(),
    });

    const res = await cloneMealPlanAsVariant("plan_train", { activate: true });
    expect(res.ok).toBe(true);
    expect(mockCreate).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          title: "Hipertrofia — Dia de Descanso",
          variantLabel: "Dia de Descanso",
          weekdays: [0, 6],
          displayOrder: 1,
          isActive: true,
        }),
      }),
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
    expect(mockUpdate).not.toHaveBeenCalled();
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

  it("preserves isActive and publishedAt when PUT saves without publish/activate flags, and updates variant fields without deactivating siblings", async () => {
    mockGetAuthenticatedApiUser.mockResolvedValueOnce({ user: { id: "nutri_1", role: "NUTRITIONIST" } });
    const existingPublished = new Date("2026-12-18T10:00:00Z");
    mockFindUnique
      .mockResolvedValueOnce({
        id: "plan_1",
        patientId: "patient_1",
        isTemplate: false,
        isActive: true,
        publishedAt: existingPublished,
        variantLabel: null,
        weekdays: [],
        displayOrder: 0,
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
      body: JSON.stringify({
        title: "Plano atualizado",
        variantLabel: "Dia de Treino",
        weekdays: [5, 1, 3, 1],
        displayOrder: 0,
        meals: [],
      }),
    });
    const res = await PUT(req, { params: Promise.resolve({ id: "plan_1" }) });
    expect(res.status).toBe(200);
    expect(mockUpdateMany).not.toHaveBeenCalled();
    expect(mockUpdate).toHaveBeenCalledWith({
      where: { id: "plan_1" },
      data: expect.objectContaining({
        title: "Plano atualizado",
        variantLabel: "Dia de Treino",
        weekdays: [1, 3, 5],
        displayOrder: 0,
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

  it("generates valid PDF buffers for both individual variation and consolidated multi-variation plans", async () => {
    const sampleFood = {
      id: "food_1",
      name: "Arroz integral cozido",
      category: "Cereais",
      energyKcal: 124,
      proteinG: 2.6,
      carbsG: 25.8,
      fatG: 1.0,
      fiberG: 2.7,
    };

    const singlePdf = await renderMealPlanPdfBuffer({
      clinicName: "AP Nutri",
      tagline: "Nutrição Clínica",
      primaryColor: "#3F6B4B",
      accentColor: "#C4785A",
      patientName: "Paciente Teste",
      title: "Plano Hipertrofia",
      variantLabel: "Dia de Treino",
      weekdays: [1, 2, 4, 5],
      createdAt: new Date("2026-12-29T12:00:00Z"),
      waterMl: 2800,
      meals: [
        {
          name: "Almoço",
          time: "12:30",
          items: [{ food: sampleFood, grams: 200, quantity: 2, measure: { label: "escumadeira" }, substitutions: [] }],
        },
      ],
    });
    expect(singlePdf.length).toBeGreaterThan(500);
    expect(singlePdf.subarray(0, 5).toString("ascii")).toBe("%PDF-");

    const consolidatedPdf = await renderConsolidatedMealPlanPdfBuffer({
      clinicName: "AP Nutri",
      tagline: "Nutrição Clínica",
      primaryColor: "#3F6B4B",
      accentColor: "#C4785A",
      patientName: "Paciente Teste",
      createdAt: new Date("2026-12-29T12:00:00Z"),
      variants: [
        {
          id: "v1",
          title: "Plano Hipertrofia — Treino",
          variantLabel: "Dia de Treino",
          weekdays: [1, 2, 4, 5],
          days: 4,
          waterMl: 3000,
          meals: [
            {
              name: "Almoço",
              time: "12:30",
              items: [{ food: sampleFood, grams: 250, quantity: 2.5, measure: null, substitutions: [] }],
            },
          ],
        },
        {
          id: "v2",
          title: "Plano Hipertrofia — Descanso",
          variantLabel: "Dia de Descanso",
          weekdays: [0, 3, 6],
          days: 3,
          waterMl: 2200,
          meals: [
            {
              name: "Almoço",
              time: "12:30",
              items: [{ food: sampleFood, grams: 120, quantity: 120, measure: null, substitutions: [] }],
            },
          ],
        },
      ],
    });
    expect(consolidatedPdf.length).toBeGreaterThan(500);
    expect(consolidatedPdf.subarray(0, 5).toString("ascii")).toBe("%PDF-");
  });
});
