import { NextRequest, NextResponse } from "next/server";
import { getAuthenticatedApiUser } from "@/lib/session";
import { FoodSource, searchFoods, searchOpenFoodFactsBrazil, searchUsdaFoodData } from "@apnutri/db";
import { rateLimit } from "@/lib/rate-limit";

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
  const limit = Number(url.searchParams.get("limit") || 20);
  const offset = Number(url.searchParams.get("offset") || 0);
  const includeRemote = url.searchParams.get("remote") === "1";
  const includeUsda = url.searchParams.get("usda") === "1";

  const local = await searchFoods({ query: q, source, category, limit, offset });
  const remote: unknown[] = [];

  if (includeRemote && q.trim().length >= 3) {
    const off = await searchOpenFoodFactsBrazil(q, 6).catch(() => []);
    remote.push(...off);
  }
  if (includeUsda && q.trim().length >= 3) {
    const usda = await searchUsdaFoodData(q, 6).catch(() => []);
    remote.push(...usda);
  }

  return NextResponse.json({ items: local, remote });
}
