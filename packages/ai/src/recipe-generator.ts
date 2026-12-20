import { z } from "zod";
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
): Promise<GeneratedRecipes> {
  const systemPrompt = `Você é um nutricionista brasileiro criando receitas rápidas e práticas usando EXCLUSIVAMENTE os alimentos do plano alimentar fornecido (e temperos naturais básicos como sal, alho, cebola, ervas, limão).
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
