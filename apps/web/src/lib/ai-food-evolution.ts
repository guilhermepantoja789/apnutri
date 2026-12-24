import sharp from "sharp";
import {
  FoodSource,
  normalizeSearch,
  prisma,
  scoreFoodMatchRelevance,
  searchFoods,
  tokenizeFoodQuery,
} from "@apnutri/db";
import {
  sanitizeEstimatedPer100g,
  type EstimatedNutrientsPer100g,
  type PlateAnalysisItem,
} from "@apnutri/ai";
import { nutrientsForGrams } from "@apnutri/nutrition";
import { invalidateFoodSearchCaches } from "./cache";

const MATCH_RELEVANCE_THRESHOLD = 0.55;
const AI_VISION_MAX_DIMENSION = 1024;
const AI_VISION_JPEG_QUALITY = 80;

export type PlateItemResolutionSource =
  | "CATALOG_VERIFIED"
  | "CATALOG_AI_EVOLUTIONARY"
  | "AI_ESTIMATED_NEW"
  | "AI_ESTIMATED_EPHEMERAL"
  | "UNRESOLVED";

export interface ResolvedPlateItem {
  foodId: string | null;
  customLabel: string | null;
  grams: number;
  energyKcal: number;
  proteinG: number;
  carbsG: number;
  fatG: number;
  fiberG: number;
  resolution: PlateItemResolutionSource;
  notes: string;
}

function r1(v: number): number {
  return Math.round(v * 10) / 10;
}

function blendMetric(current: number, incoming: number, currentWeight: number, incomingWeight = 1): number {
  const safeWeight = Math.min(9, Math.max(1, currentWeight));
  return r1((current * safeWeight + incoming * incomingWeight) / (safeWeight + incomingWeight));
}

/**
 * Strips EXIF/GPS metadata (LGPD) and resizes meal photos to <=1024px JPEG
 * to minimize Gemini Vision token cost and latency while preserving visual fidelity.
 */
export async function optimizeImageForAiVision(rawBuf: Buffer): Promise<Buffer> {
  return sharp(rawBuf)
    .rotate()
    .resize(AI_VISION_MAX_DIMENSION, AI_VISION_MAX_DIMENSION, {
      fit: "inside",
      withoutEnlargement: true,
    })
    .jpeg({ quality: AI_VISION_JPEG_QUALITY, mozjpeg: true })
    .toBuffer();
}

interface CandidateFoodRow {
  id: string;
  name: string;
  searchName?: string;
  source?: string;
  verified?: boolean;
  priority?: number;
  energyKcal: number;
  proteinG: number;
  carbsG: number;
  fatG: number;
  fiberG: number;
  sodiumMg?: number | null;
  micronutrients?: unknown;
  aiUsageCount?: number;
  aliases?: Array<{ term: string }>;
}

async function findBestCatalogFood(
  item: PlateAnalysisItem,
  estimated: EstimatedNutrientsPer100g | null,
): Promise<{ food: CandidateFoodRow; score: number } | null> {
  const queries = Array.from(
    new Set(
      [item.searchTerm, ...(item.alternateSearchTerms || []), item.name]
        .map((q) => (q || "").trim())
        .filter((q) => q.length >= 2),
    ),
  );

  // Also add a stopword-stripped version of the primary query if different
  const primaryTokens = tokenizeFoodQuery(item.searchTerm || item.name);
  if (primaryTokens.length >= 2) {
    const compacted = primaryTokens.join(" ");
    if (!queries.some((q) => normalizeSearch(q) === compacted)) {
      queries.push(compacted);
    }
  }

  let best: { food: CandidateFoodRow; score: number; rankScore: number } | null = null;
  const seenIds = new Set<string>();

  for (const query of queries) {
    const candidates = (await searchFoods({ query, limit: 4 })) as CandidateFoodRow[];
    for (const candidate of candidates) {
      if (!candidate?.id || seenIds.has(candidate.id)) continue;
      seenIds.add(candidate.id);

      const aliasTerms = (candidate.aliases || []).map((a) => a.term);
      const relVsQuery = scoreFoodMatchRelevance(query, candidate.name, aliasTerms);
      const relVsName = scoreFoodMatchRelevance(item.name, candidate.name, aliasTerms);
      const score = Math.max(relVsQuery, relVsName);

      if (score < MATCH_RELEVANCE_THRESHOLD) continue;

      // Avoid picking a broken 0-kcal record when AI clearly detected caloric macros
      const candidateHasZeroMacros =
        candidate.energyKcal <= 0 &&
        candidate.proteinG <= 0 &&
        candidate.carbsG <= 0 &&
        candidate.fatG <= 0;
      if (candidateHasZeroMacros && estimated && estimated.energyKcal > 15) {
        continue;
      }

      const isVerified = candidate.verified !== false;
      const isAiEstimated = candidate.source === "AI_ESTIMATED";
      const rankScore = score + (isVerified ? 0.15 : 0) - (isAiEstimated && !isVerified ? 0.12 : 0);

      if (!best || rankScore > best.rankScore) {
        best = { food: candidate, score, rankScore };
      }
    }

    // Early exit when we already found a strong verified official match
    if (best && best.score >= 0.85 && best.food.verified !== false && best.food.source !== "AI_ESTIMATED") {
      break;
    }
  }

  return best ? { food: best.food, score: best.score } : null;
}

/**
 * Persists or refines an evolutionary AI-estimated Food entry (source=AI_ESTIMATED, verified=false)
 * so repeated detections converge via running average and become instantly reusable in future analyses.
 */
async function upsertEvolutionaryFood(
  item: PlateAnalysisItem,
  estimated: EstimatedNutrientsPer100g,
): Promise<{
  id: string;
  energyKcal: number;
  proteinG: number;
  carbsG: number;
  fatG: number;
  fiberG: number;
  verified: boolean;
  isNew: boolean;
} | null> {
  // Guard for unit tests that partially mock prisma without prisma.food
  const foodDelegate = (prisma as unknown as { food?: typeof prisma.food }).food;
  if (!foodDelegate?.findUnique || !foodDelegate?.create || !foodDelegate?.update) {
    return null;
  }

  const cleanName = item.name.trim().slice(0, 120);
  const externalId = normalizeSearch(cleanName).slice(0, 120);
  if (externalId.length < 2) return null;

  const aliasTerms = Array.from(
    new Set(
      [item.searchTerm, ...(item.alternateSearchTerms || [])]
        .map((t) => normalizeSearch(t || ""))
        .filter((t) => t.length >= 2 && t !== externalId),
    ),
  ).slice(0, 5);

  try {
    const existing = await foodDelegate.findUnique({
      where: {
        source_externalId: {
          source: FoodSource.AI_ESTIMATED,
          externalId,
        },
      },
      include: { aliases: true },
    });

    if (existing) {
      if (existing.verified) {
        // Human-verified foods are authoritative: never overwrite their macros
        await foodDelegate
          .update({
            where: { id: existing.id },
            data: { aiUsageCount: { increment: 1 } },
          })
          .catch(() => null);
        return {
          id: existing.id,
          energyKcal: existing.energyKcal,
          proteinG: existing.proteinG,
          carbsG: existing.carbsG,
          fatG: existing.fatG,
          fiberG: existing.fiberG,
          verified: true,
          isNew: false,
        };
      }

      const nextCount = (existing.aiUsageCount || 0) + 1;
      const blended = {
        energyKcal: blendMetric(existing.energyKcal, estimated.energyKcal, existing.aiUsageCount || 1),
        proteinG: blendMetric(existing.proteinG, estimated.proteinG, existing.aiUsageCount || 1),
        carbsG: blendMetric(existing.carbsG, estimated.carbsG, existing.aiUsageCount || 1),
        fatG: blendMetric(existing.fatG, estimated.fatG, existing.aiUsageCount || 1),
        fiberG: blendMetric(existing.fiberG, estimated.fiberG, existing.aiUsageCount || 1),
      };

      const existingAliases = new Set((existing.aliases || []).map((a) => a.term));
      const missingAliases = aliasTerms.filter((t) => !existingAliases.has(t));

      const updated = await foodDelegate.update({
        where: { id: existing.id },
        data: {
          ...blended,
          aiUsageCount: nextCount,
          aiConfidence: item.confidence,
          active: true,
          ...(missingAliases.length > 0
            ? { aliases: { create: missingAliases.map((term) => ({ term })) } }
            : {}),
        },
      });

      await invalidateFoodSearchCaches().catch(() => null);
      return {
        id: updated.id,
        energyKcal: updated.energyKcal,
        proteinG: updated.proteinG,
        carbsG: updated.carbsG,
        fatG: updated.fatG,
        fiberG: updated.fiberG,
        verified: false,
        isNew: false,
      };
    }

    const roundedPortion = Math.max(10, Math.round(item.estimatedGrams));
    const measuresToCreate =
      roundedPortion === 100
        ? [{ label: "Porção (100g)", grams: 100, isDefault: true, source: "AI_ESTIMATED" }]
        : [
            { label: `Porção média (${roundedPortion}g)`, grams: roundedPortion, isDefault: true, source: "AI_ESTIMATED" },
            { label: "Base 100g", grams: 100, isDefault: false, source: "AI_ESTIMATED" },
          ];

    const created = await foodDelegate.create({
      data: {
        source: FoodSource.AI_ESTIMATED,
        externalId,
        name: cleanName,
        searchName: externalId,
        category: item.category?.trim().slice(0, 80) || "Estimativas IA (em validação)",
        priority: 20,
        energyKcal: estimated.energyKcal,
        proteinG: estimated.proteinG,
        carbsG: estimated.carbsG,
        fatG: estimated.fatG,
        fiberG: estimated.fiberG,
        verified: false,
        active: true,
        aiUsageCount: 1,
        aiConfidence: item.confidence,
        measures: { create: measuresToCreate },
        ...(aliasTerms.length > 0 ? { aliases: { create: aliasTerms.map((term) => ({ term })) } } : {}),
      },
    });

    await invalidateFoodSearchCaches().catch(() => null);
    return {
      id: created.id,
      energyKcal: created.energyKcal,
      proteinG: created.proteinG,
      carbsG: created.carbsG,
      fatG: created.fatG,
      fiberG: created.fiberG,
      verified: false,
      isNew: true,
    };
  } catch (err) {
    console.warn("[ai-food-evolution] upsertEvolutionaryFood fallback:", err instanceof Error ? err.message : err);
    return null;
  }
}

/**
 * Resolves nutritional values for a single plate analysis item:
 * 1. Grounded lookup against official/verified TACO/IBGE/CUSTOM/OFF/USDA catalog (multi-query + token-aware).
 * 2. Fallback to Gemini's single-shot `estimatedPer100g` (with Atwater safeguard) so calories are never zeroed.
 * 3. Persists/refines unmatched items into the evolutionary catalog (`FoodSource.AI_ESTIMATED`) for future reuse.
 */
export async function resolvePlateItemNutrition(item: PlateAnalysisItem): Promise<ResolvedPlateItem> {
  const grams = Math.max(1, r1(item.estimatedGrams));
  const estimated = sanitizeEstimatedPer100g(item.estimatedPer100g);
  const catalogMatch = await findBestCatalogFood(item, estimated);

  if (catalogMatch) {
    const food = catalogMatch.food;
    const calc = nutrientsForGrams(food, grams);
    const isUnverifiedAi = food.source === "AI_ESTIMATED" && food.verified === false;

    if (isUnverifiedAi && estimated) {
      // Gently refine evolutionary average when the same unverified item reappears
      await upsertEvolutionaryFood(item, estimated).catch(() => null);
    }

    return {
      foodId: food.id,
      customLabel: null,
      grams,
      energyKcal: calc.energyKcal,
      proteinG: calc.proteinG,
      carbsG: calc.carbsG,
      fatG: calc.fatG,
      fiberG: calc.fiberG,
      resolution: isUnverifiedAi ? "CATALOG_AI_EVOLUTIONARY" : "CATALOG_VERIFIED",
      notes: item.notes || `Estimativa IA (${item.confidence})`,
    };
  }

  if (estimated) {
    const evolved =
      estimated.energyKcal > 0 || estimated.proteinG > 0 || estimated.carbsG > 0 || estimated.fatG > 0
        ? await upsertEvolutionaryFood(item, estimated)
        : null;

    const per100 = evolved ?? estimated;
    const calc = nutrientsForGrams(
      {
        id: evolved?.id ?? "ai-estimate",
        name: item.name,
        energyKcal: per100.energyKcal,
        proteinG: per100.proteinG,
        carbsG: per100.carbsG,
        fatG: per100.fatG,
        fiberG: per100.fiberG,
      },
      grams,
    );

    const baseNote = item.notes || `Estimativa nutricional IA (${item.confidence})`;
    const suffix = evolved?.verified
      ? ""
      : " · Estimativa IA (pendente revisão na base)";

    return {
      foodId: evolved?.id ?? null,
      customLabel: evolved ? null : item.name,
      grams,
      energyKcal: calc.energyKcal,
      proteinG: calc.proteinG,
      carbsG: calc.carbsG,
      fatG: calc.fatG,
      fiberG: calc.fiberG,
      resolution: evolved
        ? evolved.isNew
          ? "AI_ESTIMATED_NEW"
          : "CATALOG_AI_EVOLUTIONARY"
        : "AI_ESTIMATED_EPHEMERAL",
      notes: `${baseNote}${suffix}`.slice(0, 240),
    };
  }

  return {
    foodId: null,
    customLabel: item.name,
    grams,
    energyKcal: 0,
    proteinG: 0,
    carbsG: 0,
    fatG: 0,
    fiberG: 0,
    resolution: "UNRESOLVED",
    notes: item.notes || `Estimativa IA (${item.confidence})`,
  };
}

/**
 * Evolutionary learning from patient diary feedback:
 * - When a patient remaps an AI item to an official Food, learns a FoodAlias automatically.
 * - When a patient adjusts nutrition on an unverified AI_ESTIMATED food, blends the correction into the catalog.
 */
export async function learnFromUserDiaryFeedback(params: {
  previousFoodId: string | null;
  previousLabel: string | null;
  nextFoodId?: string | null;
  grams: number;
  energyKcal?: number;
  proteinG?: number;
  carbsG?: number;
  fatG?: number;
  fiberG?: number;
}): Promise<{ aliasLearned: boolean; catalogRefined: boolean }> {
  let aliasLearned = false;
  let catalogRefined = false;

  const foodDelegate = (prisma as unknown as { food?: typeof prisma.food }).food;
  const aliasDelegate = (prisma as unknown as { foodAlias?: typeof prisma.foodAlias }).foodAlias;
  if (!foodDelegate || !aliasDelegate) {
    return { aliasLearned, catalogRefined };
  }

  // 1. Remapped to another food -> learn search alias on the target food
  if (params.nextFoodId && params.nextFoodId !== params.previousFoodId && params.previousLabel) {
    const term = normalizeSearch(params.previousLabel).slice(0, 120);
    if (term.length >= 3) {
      const targetFood = await foodDelegate.findUnique({
        where: { id: params.nextFoodId },
        select: { id: true, searchName: true },
      });
      if (targetFood && targetFood.searchName !== term) {
        const existingAlias = await aliasDelegate.findFirst({
          where: { foodId: targetFood.id, term },
          select: { id: true },
        });
        if (!existingAlias) {
          await aliasDelegate.create({ data: { foodId: targetFood.id, term } }).catch(() => null);
          await invalidateFoodSearchCaches().catch(() => null);
          aliasLearned = true;
        }
      }
    }
    return { aliasLearned, catalogRefined };
  }

  // 2. Nutrition correction on an unverified AI_ESTIMATED food -> refine per-100g values (2x human weight)
  const targetId = params.nextFoodId ?? params.previousFoodId;
  if (
    targetId &&
    params.grams >= 10 &&
    params.energyKcal !== undefined &&
    Number.isFinite(params.energyKcal) &&
    params.energyKcal >= 0
  ) {
    const food = await foodDelegate.findUnique({
      where: { id: targetId },
      select: {
        id: true,
        source: true,
        verified: true,
        energyKcal: true,
        proteinG: true,
        carbsG: true,
        fatG: true,
        fiberG: true,
        aiUsageCount: true,
      },
    });

    if (food && food.source === FoodSource.AI_ESTIMATED && !food.verified) {
      const factor = 100 / params.grams;
      const sanitized = sanitizeEstimatedPer100g({
        energyKcal: params.energyKcal * factor,
        proteinG: (params.proteinG ?? (food.proteinG * params.grams) / 100) * factor,
        carbsG: (params.carbsG ?? (food.carbsG * params.grams) / 100) * factor,
        fatG: (params.fatG ?? (food.fatG * params.grams) / 100) * factor,
        fiberG: (params.fiberG ?? (food.fiberG * params.grams) / 100) * factor,
      });

      if (sanitized) {
        await foodDelegate.update({
          where: { id: food.id },
          data: {
            energyKcal: blendMetric(food.energyKcal, sanitized.energyKcal, food.aiUsageCount || 1, 2),
            proteinG: blendMetric(food.proteinG, sanitized.proteinG, food.aiUsageCount || 1, 2),
            carbsG: blendMetric(food.carbsG, sanitized.carbsG, food.aiUsageCount || 1, 2),
            fatG: blendMetric(food.fatG, sanitized.fatG, food.aiUsageCount || 1, 2),
            fiberG: blendMetric(food.fiberG, sanitized.fiberG, food.aiUsageCount || 1, 2),
            aiUsageCount: { increment: 1 },
          },
        });
        await invalidateFoodSearchCaches().catch(() => null);
        catalogRefined = true;
      }
    }
  }

  return { aliasLearned, catalogRefined };
}
