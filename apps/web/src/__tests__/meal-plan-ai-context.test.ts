import { describe, expect, it } from "vitest";
import {
  buildAvailableAiContext,
  computeAgeYears,
  resolveSelectedAiContext,
  selectBalancedCandidateFoods,
  type RawPatientForAiContext,
} from "../lib/meal-plan-ai-context";

function makePatient(): RawPatientForAiContext {
  return {
    dateOfBirth: new Date("1990-06-15T00:00:00Z"),
    profile: {
      biologicalSex: "FEMALE",
      activityLevel: "moderate",
      occupation: "Professora",
      allergies: "camarão",
      restrictions: "intolerância à lactose",
      adminNotes: "SEGREDO ADMINISTRATIVO - não enviar para IA",
    },
    anamnesis: [
      {
        submittedAt: new Date("2026-12-01T10:00:00Z"),
        form: {
          questions: [
            { id: "objetivo", label: "Principal objetivo" },
            { id: "rotina", label: "Rotina alimentar" },
            { id: "vazio", label: "Pergunta sem resposta" },
          ],
        },
        answers: {
          objetivo: "Reduzir gordura corporal. Paciente: Maria Silva, CPF 123.456.789-01",
          rotina: "Café da manhã às 7h e almoço às 12h30",
          vazio: "   ",
        },
      },
    ],
    measurements: [
      {
        recordedAt: new Date("2026-12-10T10:00:00Z"),
        source: "BIA_REPORT_AI",
        deviceModel: "InBody 270",
        weightKg: 68.4,
        heightCm: 165,
        bmi: 25.1,
        waistCm: 78,
        hipCm: 99,
        whr: 0.79,
        whtr: 0.47,
        bodyFatPct: 28.5,
        fatMassKg: 19.5,
        leanMassKg: 48.9,
        skeletalMuscleKg: 26.8,
        totalBodyWaterL: 35.8,
        visceralFatLevel: 7,
        boneMassKg: 2.5,
        bmrDeviceKcal: 1410,
        phaseAngleDeg: 5.9,
      },
      {
        recordedAt: new Date("2026-11-10T10:00:00Z"),
        source: "BIA_REPORT_AI",
        deviceModel: "InBody 270",
        weightKg: 70.0,
        heightCm: 165,
        bmi: 25.7,
        waistCm: 80,
        hipCm: 100,
        whr: 0.8,
        whtr: 0.48,
        bodyFatPct: 30.0,
        fatMassKg: 21.0,
        leanMassKg: 49.0,
        skeletalMuscleKg: 26.9,
        totalBodyWaterL: 35.9,
        visceralFatLevel: 8,
        boneMassKg: 2.5,
        bmrDeviceKcal: 1420,
        phaseAngleDeg: 5.8,
      },
    ],
    goals: [
      { title: "Reduzir gordura visceral", target: "nível 5", status: "active" },
      { title: "Meta concluída antiga", target: "x", status: "done" },
    ],
    notes: [
      {
        body: "Queixa de compulsão noturna; contato joao@gmail.com",
        private: true,
        createdAt: new Date("2026-12-12T10:00:00Z"),
      },
    ],
  };
}

describe("meal-plan-ai-context helpers", () => {
  it("computes ageYears accurately without leaking exact birth date", () => {
    expect(computeAgeYears(new Date("1990-06-15T00:00:00Z"), new Date("2026-12-20T00:00:00Z"))).toBe(36);
    expect(computeAgeYears(new Date("1990-12-25T00:00:00Z"), new Date("2026-12-20T00:00:00Z"))).toBe(35);
    expect(computeAgeYears(null)).toBeNull();
  });

  it("builds sanitized snapshot resolving anamnesis labels, BIA deltas and omitting adminNotes/PII", () => {
    const snap = buildAvailableAiContext(makePatient(), new Date("2026-12-20T00:00:00Z"));
    const serialized = JSON.stringify(snap);

    expect(snap.hasPatient).toBe(true);
    expect(snap.profileSummary?.ageYears).toBe(36);
    expect(snap.profileSummary?.biologicalSex).toBe("FEMALE");
    expect(serialized).not.toContain("SEGREDO ADMINISTRATIVO");
    expect(serialized).not.toContain("Maria Silva");
    expect(serialized).not.toContain("123.456.789-01");
    expect(serialized).not.toContain("joao@gmail.com");

    expect(snap.anamnesis.available).toBe(true);
    expect(snap.anamnesis.items).toHaveLength(2);
    expect(snap.anamnesis.items[0].question).toBe("Principal objetivo");

    expect(snap.bodyComposition.available).toBe(true);
    expect(snap.bodyComposition.data?.deltaWeightKg).toBe(-1.6);
    expect(snap.bodyComposition.data?.deltaBodyFatPct).toBe(-1.5);
    expect(snap.bodyComposition.data?.deltaLeanMassKg).toBe(-0.1);

    expect(snap.goals.count).toBe(1);
    expect(snap.goals.items[0].title).toBe("Reduzir gordura visceral");
  });

  it("keeps clinicalNotes opt-in (excluded by default) and allergies always included", () => {
    const snap = buildAvailableAiContext(makePatient(), new Date("2026-12-20T00:00:00Z"));

    const defaultSelected = resolveSelectedAiContext(snap, { labSummary: "Glicemia 104, ferritina 18" });
    expect(defaultSelected.allergies).toBe("camarão");
    expect(defaultSelected.restrictions).toBe("intolerância à lactose");
    expect(defaultSelected.anamnesisSummary).not.toBeNull();
    expect(defaultSelected.bodyComposition).not.toBeNull();
    expect(defaultSelected.recentClinicalNotes).toBeNull();
    expect(defaultSelected.labSummary).toBe("Glicemia 104, ferritina 18");
    expect(defaultSelected.sourcesUsed).toContain("alergias_restricoes");
    expect(defaultSelected.sourcesUsed).toContain("anamnese");
    expect(defaultSelected.sourcesUsed).toContain("bioimpedancia");
    expect(defaultSelected.sourcesUsed).toContain("exames");
    expect(defaultSelected.sourcesUsed).not.toContain("notas_clinicas");

    const optInNotes = resolveSelectedAiContext(snap, {
      include: { clinicalNotes: true, anamnesis: false, bodyComposition: false },
    });
    expect(optInNotes.recentClinicalNotes).toHaveLength(1);
    expect(optInNotes.anamnesisSummary).toBeNull();
    expect(optInNotes.bodyComposition).toBeNull();
    expect(optInNotes.sourcesUsed).toContain("notas_clinicas");
  });

  it("selects balanced candidate foods across categories and excludes allergens", () => {
    const foods = [
      ...Array.from({ length: 10 }, (_, i) => ({
        id: `a-${i}`,
        name: `Alface ${i}`,
        category: "Verduras",
        priority: 95,
      })),
      { id: "p-1", name: "Peito de frango", category: "Carnes", priority: 95 },
      { id: "c-1", name: "Arroz integral", category: "Cereais", priority: 95 },
      { id: "f-1", name: "Banana prata", category: "Frutas", priority: 95 },
      { id: "al-1", name: "Camarão cozido", category: "Peixes e frutos do mar", priority: 100 },
    ];

    const picked = selectBalancedCandidateFoods(foods, { limit: 6, allergies: "camarão" });
    const categories = new Set(picked.map((f) => f.category));

    expect(picked.some((f) => f.id === "al-1")).toBe(false);
    expect(categories.has("Verduras")).toBe(true);
    expect(categories.has("Carnes")).toBe(true);
    expect(categories.has("Cereais")).toBe(true);
    expect(categories.has("Frutas")).toBe(true);
  });
});
