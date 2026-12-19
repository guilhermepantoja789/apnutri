import { z } from "zod";
import { summarizeMealPlan, type FoodNutrientsRef } from "@apnutri/nutrition";
import { generateStructuredJson, stripPii, type AiConfig } from "./client";

export interface CandidateFood extends FoodNutrientsRef {
  source?: string;
}

export interface MealPlanDraftInput {
  targetKcal: number;
  targetProteinG: number;
  targetCarbsG: number;
  targetFatG: number;
  mealsCount?: number;
  allergies?: string | null;
  restrictions?: string | null;
  clinicalNotes?: string | null;
  candidates: CandidateFood[];
}

export const DraftSchema = z.object({
  title: z.string().min(2),
  notes: z.string().optional(),
  meals: z
    .array(
      z.object({
        name: z.string().min(1),
        time: z.string().optional(),
        notes: z.string().optional(),
        items: z
          .array(
            z.object({
              foodId: z.string().min(1),
              grams: z.number().min(5).max(800),
              notes: z.string().optional(),
            }),
          )
          .min(1),
      }),
    )
    .min(1),
});

export type GroundedMealPlanDraft = z.infer<typeof DraftSchema>;

/**
 * Ensures every foodId exists in the local TACO/IBGE catalog and scales grams
 * deterministically so the total kcal stays close to targetKcal.
 */
export function groundAndScaleDraft(
  raw: GroundedMealPlanDraft,
  candidates: CandidateFood[],
  targetKcal: number,
) {
  const byId = new Map(candidates.map((c) => [c.id, c]));
  const meals = raw.meals
    .map((m) => ({
      ...m,
      items: m.items
        .filter((it) => byId.has(it.foodId))
        .map((it) => ({
          ...it,
          grams: Math.max(5, Math.round(it.grams / 5) * 5),
        })),
    }))
    .filter((m) => m.items.length > 0);

  if (meals.length === 0) {
    throw new Error("A IA não selecionou alimentos válidos da base nutricional.");
  }

  const calcInput = meals.map((m) => ({
    name: m.name,
    items: m.items.map((it) => ({ food: byId.get(it.foodId)!, grams: it.grams })),
  }));
  const before = summarizeMealPlan(calcInput);

  // Gentle proportional scaling if off by more than 8%
  if (before.total.energyKcal > 0 && targetKcal > 0) {
    const ratio = targetKcal / before.total.energyKcal;
    if (ratio < 0.92 || ratio > 1.08) {
      const clamped = Math.max(0.65, Math.min(1.45, ratio));
      for (const m of meals) {
        for (const it of m.items) {
          it.grams = Math.max(5, Math.round((it.grams * clamped) / 5) * 5);
        }
      }
    }
  }

  const finalSummary = summarizeMealPlan(
    meals.map((m) => ({
      name: m.name,
      items: m.items.map((it) => ({ food: byId.get(it.foodId)!, grams: it.grams })),
    })),
  );

  return {
    draft: { title: raw.title, notes: raw.notes, meals },
    summary: finalSummary,
  };
}

export async function generateGroundedMealPlanDraft(config: AiConfig, input: MealPlanDraftInput) {
  const compactCatalog = input.candidates.slice(0, 90).map((f) => ({
    id: f.id,
    n: f.name,
    cat: f.category,
    kcal: Math.round(f.energyKcal),
    p: Math.round(f.proteinG),
    c: Math.round(f.carbsG),
    g: Math.round(f.fatG),
  }));

  const systemPrompt = `Você é um nutricionista clínico brasileiro criando um rascunho de plano alimentar para adulto.
REGRAS OBRIGATÓRIAS:
1. Use EXCLUSIVAMENTE os IDs ("id") presentes no catálogo fornecido (TACO/IBGE). Nunca invente foodId.
2. Respeite estritamente alergias e restrições informadas.
3. Retorne JSON válido no formato:
{
  "title": "Plano alimentar personalizado",
  "notes": "Orientações gerais breves",
  "meals": [
    {
      "name": "Café da manhã",
      "time": "07:30",
      "notes": "Opcional",
      "items": [{ "foodId": "...", "grams": 100, "notes": "Opcional" }]
    }
  ]
}`;

  const userPrompt = JSON.stringify({
    metas: {
      kcal: Math.round(input.targetKcal),
      proteinaG: Math.round(input.targetProteinG),
      carboidratoG: Math.round(input.targetCarbsG),
      gorduraG: Math.round(input.targetFatG),
      refeicoes: input.mealsCount || 5,
    },
    restricoes: {
      alergias: stripPii(input.allergies || "nenhuma"),
      restricoes: stripPii(input.restrictions || "nenhuma"),
      observacoes: stripPii(input.clinicalNotes || ""),
    },
    catalogo: compactCatalog,
  });

  const raw = await generateStructuredJson({
    config,
    systemPrompt,
    userPrompt,
    schema: DraftSchema,
    temperature: 0.3,
  });

  return groundAndScaleDraft(raw, input.candidates, input.targetKcal);
}
