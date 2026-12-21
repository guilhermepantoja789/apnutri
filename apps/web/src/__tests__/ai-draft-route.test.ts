import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

const {
  mockGetAuthenticatedApiUser,
  mockMealPlanFindUnique,
  mockFoodFindMany,
  mockAuditLogCreate,
  mockGetAiConfigFromEnv,
  mockGenerateGroundedMealPlanDraft,
} = vi.hoisted(() => ({
  mockGetAuthenticatedApiUser: vi.fn(),
  mockMealPlanFindUnique: vi.fn(),
  mockFoodFindMany: vi.fn(),
  mockAuditLogCreate: vi.fn(),
  mockGetAiConfigFromEnv: vi.fn(),
  mockGenerateGroundedMealPlanDraft: vi.fn(),
}));

vi.mock("@/lib/session", () => ({
  getAuthenticatedApiUser: mockGetAuthenticatedApiUser,
}));

vi.mock("@/lib/admin-labels", async () => vi.importActual("../lib/admin-labels"));

vi.mock("@/lib/meal-plan-ai-context", async () => vi.importActual("../lib/meal-plan-ai-context"));

vi.mock("@/lib/settings", () => ({
  getSettings: vi.fn().mockResolvedValue({ content: { city: "" } }),
}));

vi.mock("@apnutri/db", () => ({
  prisma: {
    mealPlan: { findUnique: mockMealPlanFindUnique },
    food: { findMany: mockFoodFindMany },
    auditLog: { create: mockAuditLogCreate },
  },
}));

vi.mock("@apnutri/ai", async () => {
  const actual = await vi.importActual<typeof import("@apnutri/ai")>("@apnutri/ai");
  return {
    ...actual,
    getAiConfigFromEnv: mockGetAiConfigFromEnv,
    generateGroundedMealPlanDraft: mockGenerateGroundedMealPlanDraft,
  };
});

import { GET as contextGet } from "../app/api/meal-plans/[id]/ai-draft/context/route";
import { POST as aiDraftPost } from "../app/api/meal-plans/[id]/ai-draft/route";

const basePlan = {
  id: "plan_1",
  patientId: "pat_1",
  isTemplate: false,
  notes: "Preferir jantar leve",
  targetKcal: 1800,
  targetProteinG: 130,
  targetCarbsG: 180,
  targetFatG: 55,
  targetFiberG: 28,
  waterMl: 2400,
  patient: {
    dateOfBirth: new Date("1992-01-10T00:00:00Z"),
    profile: {
      biologicalSex: "MALE",
      activityLevel: "moderate",
      occupation: "Engenheiro",
      allergies: "amendoim",
      restrictions: "sem glúten",
    },
    anamnesis: [
      {
        submittedAt: new Date("2026-12-01T00:00:00Z"),
        form: { questions: [{ id: "objetivo", label: "Objetivo" }] },
        answers: { objetivo: "Ganho de massa magra" },
      },
    ],
    measurements: [
      {
        recordedAt: new Date("2026-12-10T00:00:00Z"),
        source: "BIA_REPORT_AI",
        deviceModel: "InBody",
        weightKg: 78,
        heightCm: 178,
        bmi: 24.6,
        waistCm: 84,
        hipCm: 98,
        whr: 0.86,
        whtr: 0.47,
        bodyFatPct: 18.2,
        fatMassKg: 14.2,
        leanMassKg: 63.8,
        skeletalMuscleKg: 35.1,
        totalBodyWaterL: 46.5,
        visceralFatLevel: 5,
        boneMassKg: 3.1,
        bmrDeviceKcal: 1750,
        phaseAngleDeg: 6.4,
      },
    ],
    goals: [{ title: "Hipertrofia limpa", target: "+2 kg MM", status: "active" }],
    notes: [{ body: "Nota clínica privada sensível", private: true, createdAt: new Date("2026-12-12T00:00:00Z") }],
  },
};

describe("ai-draft context & generation routes", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockGetAiConfigFromEnv.mockReturnValue({ provider: "gemini", apiKey: "k", model: "gemini-2.5-flash" });
    mockAuditLogCreate.mockResolvedValue({ id: "audit_1" });
    mockFoodFindMany.mockResolvedValue([
      {
        id: "f1",
        name: "Peito de frango grelhado",
        category: "Carnes",
        priority: 95,
        substitutionGroupId: "grp_prot",
        energyKcal: 159,
        proteinG: 32,
        carbsG: 0,
        fatG: 2.5,
        fiberG: 0,
        measures: [{ id: "m1", label: "filé", grams: 100, isDefault: true }],
      },
    ]);
    mockGenerateGroundedMealPlanDraft.mockResolvedValue({
      draft: {
        title: "Plano Hipertrofia",
        notes: "Beba água ao longo do dia.",
        clinicalRationale: "Proteína priorizada para hipertrofia conforme bioimpedância.",
        meals: [
          {
            name: "Almoço",
            time: "12:30",
            notes: "",
            items: [{ foodId: "f1", grams: 150, notes: "" }],
          },
        ],
      },
      summary: { total: { energyKcal: 238, proteinG: 48, carbsG: 0, fatG: 3.8, fiberG: 0 }, byMeal: [] },
    });
  });

  it("blocks non-staff access to context and draft endpoints with 403", async () => {
    mockGetAuthenticatedApiUser.mockResolvedValue({ user: { id: "pat_1", role: "PATIENT" } });

    const r1 = await contextGet(new NextRequest("http://localhost/api/meal-plans/plan_1/ai-draft/context"), {
      params: Promise.resolve({ id: "plan_1" }),
    });
    const r2 = await aiDraftPost(new NextRequest("http://localhost/api/meal-plans/plan_1/ai-draft", { method: "POST" }), {
      params: Promise.resolve({ id: "plan_1" }),
    });

    expect(r1.status).toBe(403);
    expect(r2.status).toBe(403);
  });

  it("returns anonymized preview snapshot with clinicalNotes off by default on GET /context", async () => {
    mockGetAuthenticatedApiUser.mockResolvedValue({ user: { id: "nutri_1", role: "NUTRITIONIST" } });
    mockMealPlanFindUnique.mockResolvedValue(basePlan);

    const res = await contextGet(new NextRequest("http://localhost/api/meal-plans/plan_1/ai-draft/context"), {
      params: Promise.resolve({ id: "plan_1" }),
    });
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(body.defaultInclude.clinicalNotes).toBe(false);
    expect(body.isLocalProvider).toBe(false);
    expect(body.snapshot.anamnesis.available).toBe(true);
    expect(body.snapshot.bodyComposition.available).toBe(true);
    expect(body.snapshot.goals.count).toBe(1);
    expect(body.snapshot.allergies).toBe("amendoim");
    expect(body.regionalization.region).toBe("NORTE_NORDESTE");
    expect(body.regionalization.source).toBe("default");
  });

  it("passes anamnesis, BIA, fiber/water, foodRegion and lab summary to AI, excludes clinicalNotes by default, and logs metadata-only AuditLog", async () => {
    mockGetAuthenticatedApiUser.mockResolvedValue({ user: { id: "nutri_1", role: "NUTRITIONIST" } });
    mockMealPlanFindUnique.mockResolvedValue(basePlan);

    const req = new NextRequest("http://localhost/api/meal-plans/plan_1/ai-draft", {
      method: "POST",
      body: JSON.stringify({
        mealsCount: 5,
        region: "NORTE",
        labSummary: "Ferritina 18 ng/mL, LDL 145 mg/dL",
      }),
      headers: { "Content-Type": "application/json" },
    });

    const res = await aiDraftPost(req, { params: Promise.resolve({ id: "plan_1" }) });
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(body.clinicalRationale).toContain("hipertrofia");
    expect(body.foodRegion).toBe("NORTE");
    expect(body.sourcesUsed).toContain("anamnese");
    expect(body.sourcesUsed).toContain("bioimpedancia");
    expect(body.sourcesUsed).toContain("exames");
    expect(body.sourcesUsed).not.toContain("notas_clinicas");

    const aiCallInput = mockGenerateGroundedMealPlanDraft.mock.calls[0][1];
    expect(aiCallInput.allergies).toBe("amendoim");
    expect(aiCallInput.restrictions).toBe("sem glúten");
    expect(aiCallInput.foodRegion).toBe("NORTE");
    expect(aiCallInput.targetFiberG).toBe(28);
    expect(aiCallInput.waterMl).toBe(2400);
    expect(aiCallInput.anamnesisSummary).toEqual([{ question: "Objetivo", answer: "Ganho de massa magra" }]);
    expect(aiCallInput.bodyComposition.bodyFatPct).toBe(18.2);
    expect(aiCallInput.recentClinicalNotes).toBeNull();
    expect(aiCallInput.labSummary).toBe("Ferritina 18 ng/mL, LDL 145 mg/dL");

    expect(mockAuditLogCreate).toHaveBeenCalledTimes(1);
    const auditData = mockAuditLogCreate.mock.calls[0][0].data;
    expect(auditData.action).toBe("meal_plan.ai_draft_generated");
    expect(auditData.meta.foodRegion).toBe("NORTE");
    expect(JSON.stringify(auditData.meta)).not.toContain("Ferritina");
    expect(JSON.stringify(auditData.meta)).not.toContain("Nota clínica privada");
  });

  it("rejects malformed JSON and invalid body schema with 400 on POST /ai-draft", async () => {
    mockGetAuthenticatedApiUser.mockResolvedValue({ user: { id: "nutri_1", role: "NUTRITIONIST" } });
    mockMealPlanFindUnique.mockResolvedValue(basePlan);

    const badJsonReq = new NextRequest("http://localhost/api/meal-plans/plan_1/ai-draft", {
      method: "POST",
      body: "{invalid-json",
      headers: { "Content-Type": "application/json" },
    });
    const badJsonRes = await aiDraftPost(badJsonReq, { params: Promise.resolve({ id: "plan_1" }) });
    expect(badJsonRes.status).toBe(400);

    const badSchemaReq = new NextRequest("http://localhost/api/meal-plans/plan_1/ai-draft", {
      method: "POST",
      body: JSON.stringify({ mealsCount: 99 }),
      headers: { "Content-Type": "application/json" },
    });
    const badSchemaRes = await aiDraftPost(badSchemaReq, { params: Promise.resolve({ id: "plan_1" }) });
    expect(badSchemaRes.status).toBe(400);

    expect(mockGenerateGroundedMealPlanDraft).not.toHaveBeenCalled();
  });

  it("accepts an empty POST /ai-draft body using default parameters", async () => {
    mockGetAuthenticatedApiUser.mockResolvedValue({ user: { id: "nutri_1", role: "NUTRITIONIST" } });
    mockMealPlanFindUnique.mockResolvedValue(basePlan);

    const req = new NextRequest("http://localhost/api/meal-plans/plan_1/ai-draft", { method: "POST" });
    const res = await aiDraftPost(req, { params: Promise.resolve({ id: "plan_1" }) });
    expect(res.status).toBe(200);
    expect(mockGenerateGroundedMealPlanDraft).toHaveBeenCalledTimes(1);
    expect(mockGenerateGroundedMealPlanDraft.mock.calls[0][1].mealsCount).toBe(5);
  });
});
