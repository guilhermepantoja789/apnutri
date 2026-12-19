import { z } from "zod";
import { generateStructuredJson, type AiConfig, type MultimodalPart } from "./client";

export const PlateAnalysisSchema = z.object({
  mealGuess: z.string().optional(),
  items: z
    .array(
      z.object({
        name: z.string().min(1),
        searchTerm: z.string().min(1),
        estimatedGrams: z.number().min(5).max(1200),
        confidence: z.enum(["high", "medium", "low"]).default("medium"),
        notes: z.string().optional(),
      }),
    )
    .min(1),
  summaryNote: z.string().optional(),
});

export type PlateAnalysisResult = z.infer<typeof PlateAnalysisSchema>;

export async function analyzePlatePhoto(
  config: AiConfig,
  media: MultimodalPart,
  caption?: string,
): Promise<PlateAnalysisResult> {
  const systemPrompt = `Você é um nutricionista brasileiro analisando a foto de uma refeição de paciente adulto.
Identifique cada alimento visível no prato e estime a gramatura aproximada em gramas.
Use nomes simples da culinária brasileira em "searchTerm" para facilitar busca na tabela TACO/IBGE (ex.: "arroz tipo 1 cozido", "feijao carioca cozido", "peito de frango grelhado", "alface").
Retorne JSON válido:
{
  "mealGuess": "Almoço",
  "items": [
    { "name": "Arroz branco cozido", "searchTerm": "arroz tipo 1 cozido", "estimatedGrams": 120, "confidence": "high", "notes": "aprox. 4 colheres de sopa" }
  ],
  "summaryNote": "Prato equilibrado..."
}`;

  const userPrompt = caption
    ? `Analise a foto desta refeição. Observação do paciente: ${caption}`
    : "Analise a foto desta refeição e estime os alimentos e porções em gramas.";

  return generateStructuredJson({
    config,
    systemPrompt,
    userPrompt,
    media,
    schema: PlateAnalysisSchema,
    temperature: 0.2,
  });
}
