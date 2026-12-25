import { describe, expect, it } from "vitest";
import {
  buildMealPlanUserPrompt,
  buildPlateAnalysisPrompts,
  DEFAULT_GEMINI_MODEL,
  groundAndScaleDraft,
  MAX_PLATE_DESCRIPTION_LEN,
  parseBiaReport,
  PlateAnalysisSchema,
  sanitizeEstimatedPer100g,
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

  it("serializes rich clinical context with PII stripping and preserves backward compatibility", () => {
    const basicPrompt = buildMealPlanUserPrompt(
      {
        targetKcal: 1900,
        targetProteinG: 130,
        targetCarbsG: 210,
        targetFatG: 55,
        candidates: [],
      },
      [],
    );
    const basic = JSON.parse(basicPrompt);
    expect(basic.metas.kcal).toBe(1900);
    expect(basic.anamnese).toBeUndefined();
    expect(basic.bioimpedanciaAntropometria).toBeUndefined();

    const richPrompt = buildMealPlanUserPrompt(
      {
        targetKcal: 1850,
        targetProteinG: 135,
        targetCarbsG: 190,
        targetFatG: 55,
        targetFiberG: 30,
        waterMl: 2500,
        allergies: "camarão",
        restrictions: "lactose",
        patientContext: { ageYears: 34, biologicalSex: "FEMALE", activityLevel: "moderate", occupation: "Médica" },
        anamnesisSummary: [
          { question: "Objetivo", answer: "Emagrecimento. Paciente: Ana Souza, CPF 123.456.789-01" },
        ],
        bodyComposition: {
          recordedAt: "2026-12-10",
          weightKg: 68.44,
          bodyFatPct: 27.9,
          leanMassKg: 49.3,
          deltaWeightKg: -1.5,
        },
        goals: [{ title: "Perder gordura", target: "23%" }],
        recentClinicalNotes: ["Contato joao@gmail.com, sono ruim"],
        labSummary: "Glicemia 102 mg/dL, ferritina 18 ng/mL",
        candidates: [],
      },
      [{ id: "f1", n: "Arroz", cat: "Cereais", kcal: 128, p: 2, c: 28, g: 0 }],
    );

    expect(richPrompt).not.toContain("Ana Souza");
    expect(richPrompt).not.toContain("123.456.789-01");
    expect(richPrompt).not.toContain("joao@gmail.com");

    const rich = JSON.parse(richPrompt);
    expect(rich.metas.fibraG).toBe(30);
    expect(rich.metas.aguaMl).toBe(2500);
    expect(rich.perfil.idadeAnos).toBe(34);
    expect(rich.bioimpedanciaAntropometria.pesoKg).toBe(68.4);
    expect(rich.bioimpedanciaAntropometria.deltaPesoKg).toBe(-1.5);
    expect(rich.objetivos[0].objetivo).toBe("Perder gordura");
    expect(rich.resumoExames).toContain("ferritina 18");
  });

  it("preserves clinicalRationale in groundAndScaleDraft output", () => {
    const candidates: CandidateFood[] = [
      { id: "taco-frango", name: "Peito de frango", energyKcal: 159, proteinG: 32, carbsG: 0, fatG: 2.5, fiberG: 0 },
    ];
    const res = groundAndScaleDraft(
      {
        title: "Plano Teste",
        notes: "Nota paciente",
        clinicalRationale: "Ajuste proteico para preservar massa magra.",
        meals: [{ name: "Almoço", items: [{ foodId: "taco-frango", grams: 150 }] }],
      },
      candidates,
      240,
    );
    expect(res.draft.notes).toBe("Nota paciente");
    expect(res.draft.clinicalRationale).toBe("Ajuste proteico para preservar massa magra.");
  });

  it("includes Brazilian food regionalization guidance defaulting to Norte/Nordeste and adapting per region", () => {
    const defaultPrompt = JSON.parse(
      buildMealPlanUserPrompt(
        {
          targetKcal: 1800,
          targetProteinG: 120,
          targetCarbsG: 180,
          targetFatG: 55,
          candidates: [],
        },
        [],
      ),
    );
    expect(defaultPrompt.regionalizacaoAlimentar.regiao).toContain("Norte e Nordeste");
    expect(defaultPrompt.regionalizacaoAlimentar.diretriz).toContain("75%");

    const sulPrompt = JSON.parse(
      buildMealPlanUserPrompt(
        {
          targetKcal: 1800,
          targetProteinG: 120,
          targetCarbsG: 180,
          targetFatG: 55,
          foodRegion: "SUL",
          candidates: [],
        },
        [],
      ),
    );
    expect(sulPrompt.regionalizacaoAlimentar.regiao).toContain("Sul");
  });

  it("builds plate analysis prompts with recipe/meal description helper, PII stripping and length cap (APN-13)", () => {
    const withoutDesc = buildPlateAnalysisPrompts();
    expect(withoutDesc.safeDescription).toBe("");
    expect(withoutDesc.userPrompt).not.toContain("<descricao_refeicao>");
    expect(withoutDesc.systemPrompt).toContain("<descricao_refeicao>");

    const rawDesc =
      "Omelete de 2 ovos com 1 col. de chá de azeite, 30g de queijo minas e frango desfiado. Paciente: João Silva, CPF 123.456.789-01, joao@example.com";
    const withDesc = buildPlateAnalysisPrompts(rawDesc);
    expect(withDesc.safeDescription).toContain("Omelete de 2 ovos");
    expect(withDesc.safeDescription).toContain("30g de queijo minas");
    expect(withDesc.safeDescription).not.toContain("João Silva");
    expect(withDesc.safeDescription).not.toContain("123.456.789-01");
    expect(withDesc.safeDescription).not.toContain("joao@example.com");
    expect(withDesc.userPrompt).toContain("<descricao_refeicao>");
    expect(withDesc.systemPrompt).toContain("ingredientes ocultos");

    const huge = "arroz ".repeat(200);
    const capped = buildPlateAnalysisPrompts(huge);
    expect(capped.safeDescription.length).toBeLessThanOrEqual(MAX_PLATE_DESCRIPTION_LEN);
  });

  it("validates single-shot estimatedPer100g and applies Atwater safeguard against zeroed calories (APN-16)", () => {
    const prompts = buildPlateAnalysisPrompts();
    expect(prompts.systemPrompt).toContain("estimatedPer100g");
    expect(prompts.systemPrompt).toContain("alternateSearchTerms");

    const parsed = PlateAnalysisSchema.parse({
      mealGuess: "Almoço",
      items: [
        {
          name: "Tapioca com queijo coalho",
          searchTerm: "tapioca queijo coalho",
          alternateSearchTerms: ["goma de tapioca", "queijo coalho"],
          category: "Preparações e receitas",
          estimatedGrams: 130,
          estimatedPer100g: { energyKcal: 265, proteinG: 9.5, carbsG: 36, fatG: 9.2, fiberG: 0.8 },
          confidence: "high",
        },
      ],
    });
    expect(parsed.items[0].estimatedPer100g?.energyKcal).toBe(265);
    expect(parsed.items[0].alternateSearchTerms).toHaveLength(2);

    // Atwater safeguard when model returns 0 kcal with positive macros
    const atwater = sanitizeEstimatedPer100g({
      energyKcal: 0,
      proteinG: 20,
      carbsG: 30,
      fatG: 10,
      fiberG: 3,
    });
    expect(atwater?.energyKcal).toBe(290); // 20*4 + 30*4 + 10*9

    // Legitimate zero-kcal item (water/plain coffee) stays 0
    const water = sanitizeEstimatedPer100g({
      energyKcal: 0,
      proteinG: 0,
      carbsG: 0,
      fatG: 0,
      fiberG: 0,
    });
    expect(water?.energyKcal).toBe(0);
  });
});
