import { describe, expect, it } from "vitest";
import {
  DEFAULT_GEMINI_MODEL,
  groundAndScaleDraft,
  stripPii,
  type CandidateFood,
} from "../index";

describe("@apnutri/ai grounding & LGPD PII stripping", () => {
  it("uses verified Gemini 3.8 Flash as default model", () => {
    expect(DEFAULT_GEMINI_MODEL).toBe("gemini-3.8-flash");
  });

  it("strips email, CPF, and Brazilian phone numbers before LLM calls", () => {
    const raw = "Paciente joao@gmail.com, CPF 123.456.789-01, tel +55 (11) 98765-4321, alergia a lactose";
    const cleaned = stripPii(raw);
    expect(cleaned).not.toContain("joao@gmail.com");
    expect(cleaned).not.toContain("123.456.789-01");
    expect(cleaned).not.toContain("98765-4321");
    expect(cleaned).toContain("alergia a lactose");
  });

  it("rejects hallucinated foodIds and deterministically scales valid TACO/IBGE foods", () => {
    const candidates: CandidateFood[] = [
      { id: "taco-arroz", name: "Arroz cozido", energyKcal: 128, proteinG: 2.5, carbsG: 28, fatG: 0.2, fiberG: 1.6 },
      { id: "taco-frango", name: "Peito de frango", energyKcal: 159, proteinG: 32, carbsG: 0, fatG: 2.5, fiberG: 0 },
    ];

    const { draft, summary } = groundAndScaleDraft(
      {
        title: "Plano Hipertrofia",
        meals: [
          {
            name: "Almoço",
            time: "12:30",
            items: [
              { foodId: "taco-arroz", grams: 150 },
              { foodId: "taco-frango", grams: 120 },
              { foodId: "alimento-inventado-999", grams: 200 },
            ],
          },
        ],
      },
      candidates,
      500,
    );

    expect(draft.meals[0].items).toHaveLength(2);
    expect(draft.meals[0].items.some((i) => i.foodId === "alimento-inventado-999")).toBe(false);
    expect(summary.total.energyKcal).toBeGreaterThan(400);
    expect(summary.total.energyKcal).toBeLessThan(600);
  });
});
