import { describe, expect, it } from "vitest";
import {
  DEFAULT_GEMINI_MODEL,
  groundAndScaleDraft,
  parseBiaReport,
  stripPii,
  validateAiBaseUrl,
  type CandidateFood,
} from "../index";

describe("@apnutri/ai grounding & LGPD PII stripping", () => {
  it("uses verified Gemini 2.5 Flash as default model", () => {
    expect(DEFAULT_GEMINI_MODEL).toBe("gemini-2.5-flash");
  });

  it("strips email, CPF, RG, CEP, labeled name, DOB, and Brazilian phone numbers before LLM calls", () => {
    const raw =
      "Paciente: Maria Silva, joao@gmail.com, CPF 123.456.789-01, RG 12.345.678-9, CEP 01310-100, nasc: 12/05/1990, tel +55 (11) 98765-4321, alergia a lactose";
    const cleaned = stripPii(raw);
    expect(cleaned).not.toContain("Maria Silva");
    expect(cleaned).not.toContain("joao@gmail.com");
    expect(cleaned).not.toContain("123.456.789-01");
    expect(cleaned).not.toContain("12.345.678-9");
    expect(cleaned).not.toContain("01310-100");
    expect(cleaned).not.toContain("12/05/1990");
    expect(cleaned).not.toContain("98765-4321");
    expect(cleaned).toContain("alergia a lactose");
  });

  it("rejects hallucinated foodIds, filters allergens deterministically, and scales valid TACO/IBGE foods", () => {
    const candidates: CandidateFood[] = [
      { id: "taco-arroz", name: "Arroz cozido", energyKcal: 128, proteinG: 2.5, carbsG: 28, fatG: 0.2, fiberG: 1.6 },
      { id: "taco-frango", name: "Peito de frango", energyKcal: 159, proteinG: 32, carbsG: 0, fatG: 2.5, fiberG: 0 },
      { id: "taco-amendoim", name: "Amendoim torrado", energyKcal: 567, proteinG: 26, carbsG: 16, fatG: 49, fiberG: 8 },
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
              { foodId: "taco-amendoim", grams: 50 },
              { foodId: "alimento-inventado-999", grams: 200 },
            ],
          },
        ],
      },
      candidates,
      500,
      "amendoim, camarão",
    );

    expect(draft.meals[0].items).toHaveLength(2);
    expect(draft.meals[0].items.some((i) => i.foodId === "alimento-inventado-999")).toBe(false);
    expect(draft.meals[0].items.some((i) => i.foodId === "taco-amendoim")).toBe(false);
    expect(summary.total.energyKcal).toBeGreaterThan(400);
    expect(summary.total.energyKcal).toBeLessThan(600);
  });

  it("blocks sending unredacted BIA reports to external cloud LLMs by default (LGPD Art. 11/33)", async () => {
    await expect(
      parseBiaReport(
        { provider: "gemini", apiKey: "test-key", model: DEFAULT_GEMINI_MODEL },
        { mimeType: "application/pdf", base64Data: Buffer.from("%PDF-1.4 test").toString("base64") },
      ),
    ).rejects.toThrow(/LGPD/);
  });

  it("validates AI baseUrl against plaintext remote HTTP and cloud metadata", () => {
    expect(validateAiBaseUrl("ollama", "http://127.0.0.1:11434/v1")).toBe("http://127.0.0.1:11434/v1");
    expect(validateAiBaseUrl("openai", "https://api.openai.com/v1")).toBe("https://api.openai.com/v1");
    expect(() => validateAiBaseUrl("openai", "http://api.openai.com/v1")).toThrow(/HTTPS/);
    expect(() => validateAiBaseUrl("openai", "https://169.254.169.254/latest")).toThrow(/bloqueado/);
  });
});
