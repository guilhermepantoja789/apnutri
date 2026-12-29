import { createHash } from "crypto";
import { NextRequest, NextResponse } from "next/server";
import { getAuthenticatedApiUser } from "@/lib/session";
import { isStaffRole } from "@/lib/admin-labels";
import {
  FoodSource,
  normalizeSearch,
  prisma,
  searchFoods,
  searchOpenFoodFactsBrazil,
  searchUsdaFoodData,
} from "@apnutri/db";
import { filterFoodsByClinicalCriteria, parseClinicalFiltersParam } from "@apnutri/nutrition";
import { rateLimit } from "@/lib/rate-limit";
import { cacheGetOrSet, FOOD_SEARCH_CACHE_PREFIX } from "@/lib/cache";

const VALID_SOURCES = new Set<string>(Object.values(FoodSource));

export async function GET(req: NextRequest) {
  const auth = await getAuthenticatedApiUser();
  if (!auth) return NextResponse.json({ error: "Não autenticado" }, { status: 401 });

  if (!(await rateLimit(`foods:search:${auth.user.id}`, 60, 60))) {
    return NextResponse.json({ error: "Muitas buscas. Aguarde alguns segundos." }, { status: 429 });
  }

  const url = req.nextUrl;
  const q = (url.searchParams.get("q") || "").slice(0, 120);
  const rawSource = url.searchParams.get("source") || "";
  const source = VALID_SOURCES.has(rawSource) ? (rawSource as FoodSource) : undefined;
  const category = url.searchParams.get("category")?.slice(0, 80) || undefined;
  const limit = Math.min(60, Math.max(1, Number(url.searchParams.get("limit") || 20) || 20));
  const offset = Math.max(0, Math.floor(Number(url.searchParams.get("offset") || 0) || 0));
  const includeRemote = url.searchParams.get("remote") === "1";
  const includeUsda = url.searchParams.get("usda") === "1";

  const clinicalFilters = parseClinicalFiltersParam(url.searchParams.get("clinicalFilters"));
  const requestedPatientId = url.searchParams.get("patientId")?.trim() || null;
  const rawExcludeAllergens = url.searchParams.get("excludeAllergens");
  const shouldExcludeAllergens =
    rawExcludeAllergens === "0" || rawExcludeAllergens === "false"
      ? false
      : rawExcludeAllergens === "1" || rawExcludeAllergens === "true" || Boolean(requestedPatientId);

  let patientAllergies: string | null = null;
  let patientRestrictions: string | null = null;

  if (shouldExcludeAllergens) {
    const targetUserId =
      isStaffRole(auth.user.role) && requestedPatientId ? requestedPatientId : auth.user.id;
    const profile = await prisma.patientProfile.findUnique({
      where: { userId: targetUserId },
      select: { allergies: true, restrictions: true },
    });
    patientAllergies = profile?.allergies ?? null;
    patientRestrictions = profile?.restrictions ?? null;
  }

  const hasPostFiltering =
    clinicalFilters.length > 0 ||
    (shouldExcludeAllergens && Boolean(patientAllergies?.trim() || patientRestrictions?.trim()));

  const fetchLimit = hasPostFiltering ? Math.min(60, Math.max(limit * 3, 60)) : limit;
  const fetchOffset = hasPostFiltering ? 0 : offset;

  const cacheSignature = createHash("sha1")
    .update(`${normalizeSearch(q)}|${source || ""}|${category || ""}|${fetchLimit}|${fetchOffset}`)
    .digest("hex");

  const { value: rawLocal, hit } = await cacheGetOrSet(
    `${FOOD_SEARCH_CACHE_PREFIX}${cacheSignature}`,
    300,
    () => searchFoods({ query: q, source, category, limit: fetchLimit, offset: fetchOffset }),
  );

  let local = rawLocal;
  let excludedByAllergens = 0;

  if (hasPostFiltering) {
    const filtered = filterFoodsByClinicalCriteria(rawLocal, {
      clinicalFilters,
      allergies: patientAllergies,
      restrictions: patientRestrictions,
      excludeAllergens: shouldExcludeAllergens,
    });
    excludedByAllergens = filtered.excludedByAllergens;
    local = filtered.items.slice(offset, offset + limit);
  }

  const remote: unknown[] = [];

  if (includeRemote && q.trim().length >= 3) {
    const off = await searchOpenFoodFactsBrazil(q, 6).catch(() => []);
    remote.push(...off);
  }
  if (includeUsda && q.trim().length >= 3) {
    const usda = await searchUsdaFoodData(q, 6).catch(() => []);
    remote.push(...usda);
  }

  return NextResponse.json(
    {
      items: local,
      remote,
      appliedFilters: clinicalFilters,
      excludedByAllergens,
    },
    { headers: { "X-Cache": hit ? "HIT" : "MISS" } },
  );
}
