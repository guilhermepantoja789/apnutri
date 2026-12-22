import { FoodSource, Prisma } from "@prisma/client";
import { prisma } from "./client";
import { normalizeSearch } from "./importers/import-foods";

export interface FoodSearchOptions {
  query: string;
  source?: FoodSource;
  category?: string;
  limit?: number;
  offset?: number;
  includeRemote?: boolean;
}

export async function searchFoods(opts: FoodSearchOptions) {
  const limit = Math.min(60, Math.max(1, opts.limit ?? 20));
  const offset = Math.max(0, Math.floor(opts.offset ?? 0));
  const q = normalizeSearch(opts.query || "");

  if (!q) {
    return prisma.food.findMany({
      where: {
        active: true,
        ...(opts.source ? { source: opts.source } : {}),
        ...(opts.category ? { category: opts.category } : {}),
      },
      include: { measures: { orderBy: [{ isDefault: "desc" }, { grams: "asc" }] }, substitutionGroup: true },
      orderBy: [{ priority: "desc" }, { name: "asc" }],
      take: limit,
      skip: offset,
    });
  }

  const likePattern = `%${q}%`;
  const sourceSql = opts.source ? Prisma.sql`AND f."source" = ${opts.source}::"FoodSource"` : Prisma.empty;
  const catSql = opts.category ? Prisma.sql`AND f."category" = ${opts.category}` : Prisma.empty;

  const ranked = await prisma.$queryRaw<Array<{ id: string; score: number }>>(Prisma.sql`
    WITH matched_food AS (
      SELECT f.id,
        similarity(f."searchName", ${q})::double precision AS name_sim,
        0.0::double precision AS alias_sim
      FROM "Food" f
      WHERE f.active = true
        ${sourceSql}
        ${catSql}
        AND (
          f."searchName" LIKE ${likePattern}
          OR f."searchName" % ${q}
        )
      UNION ALL
      SELECT a."foodId" AS id,
        0.0::double precision AS name_sim,
        similarity(a.term, ${q})::double precision AS alias_sim
      FROM "FoodAlias" a
      WHERE (
        a.term LIKE ${likePattern}
        OR a.term % ${q}
      )
    ),
    agg AS (
      SELECT id, MAX(name_sim) AS name_sim, MAX(alias_sim) AS alias_sim
      FROM matched_food
      GROUP BY id
    )
    SELECT f.id,
      (
        CASE WHEN f."searchName" = ${q} THEN 100 ELSE 0 END
        + CASE WHEN f."searchName" LIKE ${`${q}%`} THEN 45 ELSE 0 END
        + CASE WHEN f."searchName" LIKE ${likePattern} THEN 25 ELSE 0 END
        + GREATEST(agg.name_sim * 40, agg.alias_sim * 38)
        + (f.priority * 0.2)
      ) AS score
    FROM agg
    JOIN "Food" f ON f.id = agg.id
    WHERE f.active = true
      ${sourceSql}
      ${catSql}
    ORDER BY score DESC, f.priority DESC, f.name ASC
    LIMIT ${limit}
    OFFSET ${offset}
  `);

  const ids = ranked.map((r) => r.id);
  if (ids.length === 0) return [];

  const foods = await prisma.food.findMany({
    where: { id: { in: ids } },
    include: { measures: { orderBy: [{ isDefault: "desc" }, { grams: "asc" }] }, substitutionGroup: true },
  });

  const byId = new Map(foods.map((f) => [f.id, f]));
  return ids.map((id) => byId.get(id)).filter((f): f is NonNullable<typeof f> => Boolean(f));
}

async function fetchWithTimeout(url: string, init: RequestInit = {}, timeoutMs = 6000) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { ...init, signal: controller.signal, redirect: "follow" });
  } finally {
    clearTimeout(timer);
  }
}

export async function lookupBarcodeOpenFoodFacts(rawEan: string) {
  const ean = rawEan.replace(/\D/g, "");
  if (ean.length < 8 || ean.length > 14) return null;

  const cached = await prisma.food.findUnique({
    where: { barcode: ean },
    include: { measures: true, substitutionGroup: true },
  });
  if (cached) return cached;

  const res = await fetchWithTimeout(`https://world.openfoodfacts.org/api/v2/product/${ean}.json`, {
    headers: { "User-Agent": "Apnutri/1.0 (clinica-nutricao)" },
  }).catch(() => null);
  if (!res || !res.ok) return null;

  const json = (await res.json()) as {
    status?: number;
    product?: {
      product_name_pt?: string;
      product_name?: string;
      brands?: string;
      categories?: string;
      serving_quantity?: number | string;
      serving_size?: string;
      image_front_small_url?: string;
      image_front_url?: string;
      nutriments?: Record<string, number | undefined>;
    };
  };

  if (json.status !== 1 || !json.product) return null;
  const p = json.product;
  const n = p.nutriments || {};
  const name = (p.product_name_pt || p.product_name || `Produto ${ean}`).trim();
  const energyKcal = Number(n["energy-kcal_100g"] ?? n["energy-kcal"] ?? 0) || 0;
  const proteinG = Number(n.proteins_100g ?? 0) || 0;
  const carbsG = Number(n.carbohydrates_100g ?? 0) || 0;
  const fatG = Number(n.fat_100g ?? 0) || 0;
  const fiberG = Number(n.fiber_100g ?? 0) || 0;
  const sodiumMg = n.sodium_100g !== undefined ? Math.round(Number(n.sodium_100g) * 1000) : null;
  const saturatedFatG = n["saturated-fat_100g"] !== undefined ? Number(n["saturated-fat_100g"]) : null;
  const sugarG = n.sugars_100g !== undefined ? Number(n.sugars_100g) : null;
  const remoteImageUrl = p.image_front_small_url || p.image_front_url || null;

  const created = await prisma.food.upsert({
    where: { barcode: ean },
    update: {},
    create: {
      source: FoodSource.OFF,
      externalId: ean,
      barcode: ean,
      name: p.brands ? `${name} (${p.brands.split(",")[0].trim()})` : name,
      searchName: normalizeSearch(`${name} ${p.brands || ""}`),
      brand: p.brands?.split(",")[0]?.trim() || null,
      category: "Industrializados (Open Food Facts)",
      priority: 40,
      energyKcal,
      proteinG,
      carbsG,
      fatG,
      fiberG,
      sodiumMg,
      saturatedFatG,
      sugarG,
      verified: false,
      measures: {
        create:
          Number(p.serving_quantity) > 0
            ? [{ label: p.serving_size || "Porção embalagem", grams: Number(p.serving_quantity), isDefault: true, source: "OFF" }]
            : [{ label: "Porção (100g)", grams: 100, isDefault: true, source: "OFF" }],
      },
    },
    include: { measures: true, substitutionGroup: true },
  });

  return Object.assign(created, { remoteImageUrl });
}

export async function searchOpenFoodFactsBrazil(query: string, limit = 8) {
  const safeLimit = Math.min(20, Math.max(1, Math.floor(limit)));
  const url = new URL("https://br.openfoodfacts.org/cgi/search.pl");
  url.searchParams.set("search_terms", query.slice(0, 120));
  url.searchParams.set("search_simple", "1");
  url.searchParams.set("action", "process");
  url.searchParams.set("json", "1");
  url.searchParams.set("page_size", String(safeLimit));

  const res = await fetchWithTimeout(url.toString(), {
    headers: { "User-Agent": "Apnutri/1.0 (clinica-nutricao)" },
  }).catch(() => null);
  if (!res || !res.ok) return [];
  const data = (await res.json()) as {
    products?: Array<{
      code?: string;
      product_name_pt?: string;
      product_name?: string;
      brands?: string;
      image_front_small_url?: string;
      image_front_url?: string;
      serving_quantity?: number | string;
      serving_size?: string;
      nutriments?: Record<string, number | undefined>;
    }>;
  };

  return (data.products || [])
    .filter((p) => p.code && (p.product_name_pt || p.product_name))
    .map((p) => ({
      source: "OFF" as const,
      barcode: p.code!,
      name: (p.product_name_pt || p.product_name || "").trim(),
      brand: p.brands?.split(",")[0]?.trim() || null,
      imageUrl: p.image_front_small_url || p.image_front_url || null,
      servingGrams: Number(p.serving_quantity) > 0 ? Number(p.serving_quantity) : null,
      servingLabel: p.serving_size || null,
      energyKcal: Number(p.nutriments?.["energy-kcal_100g"] ?? 0) || 0,
      proteinG: Number(p.nutriments?.proteins_100g ?? 0) || 0,
      carbsG: Number(p.nutriments?.carbohydrates_100g ?? 0) || 0,
      fatG: Number(p.nutriments?.fat_100g ?? 0) || 0,
      fiberG: Number(p.nutriments?.fiber_100g ?? 0) || 0,
      sodiumMg: p.nutriments?.sodium_100g !== undefined ? Math.round(Number(p.nutriments.sodium_100g) * 1000) : null,
    }));
}

export async function searchUsdaFoodData(query: string, limit = 8) {
  const apiKey = process.env.USDA_API_KEY;
  if (!apiKey) return [];

  const safeLimit = Math.min(20, Math.max(1, Math.floor(limit)));
  const url = new URL("https://api.nal.usda.gov/fdc/v1/foods/search");
  url.searchParams.set("query", query.slice(0, 120));
  url.searchParams.set("pageSize", String(safeLimit));
  url.searchParams.set("dataType", "Foundation,SR Legacy");

  const res = await fetchWithTimeout(url.toString(), {
    headers: { "X-Api-Key": apiKey },
  }).catch(() => null);
  if (!res || !res.ok) return [];
  const data = (await res.json()) as {
    foods?: Array<{
      fdcId: number;
      description: string;
      foodCategory?: string;
      foodNutrients?: Array<{ nutrientNumber?: string; value?: number }>;
    }>;
  };

  const getN = (list: Array<{ nutrientNumber?: string; value?: number }> | undefined, numCode: string) =>
    list?.find((n) => n.nutrientNumber === numCode)?.value ?? 0;

  return (data.foods || []).map((f) => ({
    source: "USDA" as const,
    externalId: String(f.fdcId),
    name: f.description,
    category: f.foodCategory || "USDA FoodData Central",
    energyKcal: getN(f.foodNutrients, "208"),
    proteinG: getN(f.foodNutrients, "203"),
    carbsG: getN(f.foodNutrients, "205"),
    fatG: getN(f.foodNutrients, "204"),
    fiberG: getN(f.foodNutrients, "291"),
    sodiumMg: getN(f.foodNutrients, "307"),
  }));
}
