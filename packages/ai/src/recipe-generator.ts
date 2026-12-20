import { z } from "zod";
import {
  DEFAULT_BRAZIL_FOOD_REGION,
  getRegionPromptGuidance,
  normalizeFoodRegionalScope,
  type FoodRegionalScope,
} from "@apnutri/nutrition";
import { generateStructuredJson, type AiConfig } from "./client";

export const RecipesSchema = z.object({
  recipes: z
    .array(
      z.object({
        title: z.string().min(2).max(160),
        mealName: z.string().max(80).optional(),
        prepTimeMin: z.number().int().min(1).max(180),
        ingredients: z.array(z.string().max(160)).min(1).max(25),
        steps: z.array(z.string().max(400)).min(1).max(20),
        tip: z.string().max(300).optional(),
      }),
    )
    .min(1)
    .max(8),
});

export type GeneratedRecipes = z.infer<typeof RecipesSchema>;

export async function generateRecipesForPlan(
  config: AiConfig,
  meals: Array<{ name: string; items: Array<{ foodName: string; grams: number; measureLabel?: string }> }>,
  restrictions?: string | null,
  foodRegion?: FoodRegionalScope | null,
): Promise<GeneratedRecipes> {
  const effectiveRegion = normalizeFoodRegionalScope(foodRegion) ?? DEFAULT_BRAZIL_FOOD_REGION;
  const regionGuidance = getRegionPromptGuidance(effectiveRegion);

  const systemPrompt = `Você é um nutricionista brasileiro criando receitas rápidas, caseiras e práticas usando EXCLUSIVAMENTE os alimentos do plano alimentar fornecido (e temperos naturais básicos comuns no Brasil como sal, alho, cebola, cheiro-verde/coentro/salsinha, ervas simples, limão, azeite).
Mantenha um estilo culinário cotidiano brasileiro compatível com a região informada (de forma natural, sem ingredientes importados/atípicos e sem estereótipos).
Retorne JSON válido no formato:
{
  "recipes": [
    {
      "title": "Nome da receita",
      "mealName": "Café da manhã",
      "prepTimeMin": 10,
      "ingredients": ["2 ovos", "2 colheres de sopa de goma de tapioca"],
      "steps": ["Misture...", "Doure em frigideira antiaderente..."],
      "tip": "Dica prática opcional"
    }
  ]
}`;

  const userPrompt = JSON.stringify({
    restricoes: restrictions || "nenhuma",
    regiaoCulinaria: regionGuidance.regionLabel,
    refeicoes: meals,
    quantidadeReceitas: 4,
  });

  return generateStructuredJson({
    config,
    systemPrompt,
    userPrompt,
    schema: RecipesSchema,
    temperature: 0.4,
  });
}
