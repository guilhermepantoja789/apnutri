import { createHash } from "crypto";
import { NextRequest, NextResponse } from "next/server";
import { getAuthenticatedApiUser } from "@/lib/session";
import { isStaffRole } from "@/lib/admin-labels";
import { getSettings } from "@/lib/settings";
import { cacheGetOrSet, FOOD_SUBSTITUTIONS_CACHE_PREFIX } from "@/lib/cache";
import { prisma } from "@apnutri/db";
import {
  filterFoodsByClinicalCriteria,
  parseClinicalFiltersParam,
  resolveEffectiveFoodRegion,
  suggestSubstitutions,
  type SubstitutionMode,
} from "@apnutri/nutrition";

const VALID_SUBSTITUTION_MODES = new Set<SubstitutionMode>(["kcal", "protein", "carbs", "fat"]);

export async function GET(req: NextRequest) {
  const auth = await getAuthenticatedApiUser();
  if (!auth) return NextResponse.json({ error: "Não autenticado" }, { status: 401 });

  const foodId = (req.nextUrl.searchParams.get("foodId") || "").trim();
  if (!foodId) {
    return NextResponse.json({ error: "Parâmetro foodId é obrigatório." }, { status: 400 });
  }

  const gramsParam = req.nextUrl.searchParams.get("grams");
  const grams = gramsParam === null || gramsParam === "" ? 100 : Number(gramsParam);
  if (!Number.isFinite(grams) || grams <= 0 || grams > 10000) {
    return NextResponse.json({ error: "Parâmetro grams inválido." }, { status: 400 });
  }

  const rawMode = req.nextUrl.searchParams.get("mode");
  if (rawMode && !VALID_SUBSTITUTION_MODES.has(rawMode as SubstitutionMode)) {
    return NextResponse.json({ error: "Parâmetro mode inválido." }, { status: 400 });
  }
  const modeParam = (rawMode || null) as SubstitutionMode | null;
  const regionParam = req.nextUrl.searchParams.get("region");
  const requestedPatientId = req.nextUrl.searchParams.get("patientId");
  const clinicalFilters = parseClinicalFiltersParam(req.nextUrl.searchParams.get("clinicalFilters"));
  const rawExcludeAllergens = req.nextUrl.searchParams.get("excludeAllergens");
  const excludeAllergens = rawExcludeAllergens !== "0" && rawExcludeAllergens !== "false";

  const targetProfileUserId =
    isStaffRole(auth.user.role) && requestedPatientId ? requestedPatientId : auth.user.id;

  const [sourceFood, patientProfile, settings] = await Promise.all([
    prisma.food.findUnique({
      where: { id: foodId },
      include: { measures: true, substitutionGroup: true },
    }),
    prisma.patientProfile.findUnique({
      where: { userId: targetProfileUserId },
      select: { region: true, allergies: true, restrictions: true },
    }),
    getSettings(),
  ]);
  if (!sourceFood) return NextResponse.json({ error: "Alimento não encontrado" }, { status: 404 });

  const effectiveRegion = resolveEffectiveFoodRegion({
    explicitRegion: regionParam,
    patientRegion: patientProfile?.region,
    clinicCity: settings.content.city,
  });

  const restrictionSignature = createHash("sha1")
    .update(
      `${clinicalFilters.slice().sort().join(",")}|${excludeAllergens ? 1 : 0}|${patientProfile?.allergies || ""}|${patientProfile?.restrictions || ""}`,
    )
    .digest("hex")
    .slice(0, 12);

  const cacheKey = `${FOOD_SUBSTITUTIONS_CACHE_PREFIX}${foodId}:${grams}:${modeParam || "auto"}:${effectiveRegion.region || "br"}:${restrictionSignature}`;
  const { value: payload, hit } = await cacheGetOrSet(cacheKey, 300, async () => {
    const rawCandidates = await prisma.food.findMany({
      where: {
        active: true,
        id: { not: sourceFood.id },
        ...(sourceFood.substitutionGroupId
          ? { substitutionGroupId: sourceFood.substitutionGroupId }
          : { category: sourceFood.category }),
      },
      include: { measures: true },
      orderBy: [{ priority: "desc" }, { name: "asc" }],
      take: 250,
    });

    const filtered = filterFoodsByClinicalCriteria(rawCandidates, {
      clinicalFilters,
      allergies: patientProfile?.allergies,
      restrictions: patientProfile?.restrictions,
      excludeAllergens,
    });
    const candidates = filtered.items;

    const mode = (modeParam || sourceFood.substitutionGroup?.primaryMacro || undefined) as SubstitutionMode | undefined;
    const suggestions = suggestSubstitutions(
      {
        id: sourceFood.id,
        name: sourceFood.name,
        category: sourceFood.category,
        energyKcal: sourceFood.energyKcal,
        proteinG: sourceFood.proteinG,
        carbsG: sourceFood.carbsG,
        fatG: sourceFood.fatG,
        fiberG: sourceFood.fiberG,
        sodiumMg: sourceFood.sodiumMg,
        micronutrients: sourceFood.micronutrients,
        measures: sourceFood.measures,
      },
      grams,
      candidates.map((c) => ({
        id: c.id,
        name: c.name,
        category: c.category,
        energyKcal: c.energyKcal,
        proteinG: c.proteinG,
        carbsG: c.carbsG,
        fatG: c.fatG,
        fiberG: c.fiberG,
        sodiumMg: c.sodiumMg,
        micronutrients: c.micronutrients,
        measures: c.measures,
      })),
      mode,
      8,
      { region: effectiveRegion.region },
    );

    const candidateById = new Map(candidates.map((c) => [c.id, c]));
    const enriched = suggestions.map((s) => {
      const c = candidateById.get(s.foodId);
      return {
        ...s,
        imagePath: c?.imagePath || null,
        category: c?.category || null,
      };
    });

    return {
      sourceFood: { id: sourceFood.id, name: sourceFood.name, imagePath: sourceFood.imagePath || null },
      suggestions: enriched,
      appliedFilters: clinicalFilters,
      excludedByAllergens: filtered.excludedByAllergens,
    };
  });

  return NextResponse.json(payload, { headers: { "X-Cache": hit ? "HIT" : "MISS" } });
}
