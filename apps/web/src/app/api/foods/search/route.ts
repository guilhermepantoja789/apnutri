import { NextRequest, NextResponse } from "next/server";
import { getSession } from "@/lib/session";
import { searchFoods, searchOpenFoodFactsBrazil, searchUsdaFoodData, type FoodSource } from "@apnutri/db";

export async function GET(req: NextRequest) {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "Não autenticado" }, { status: 401 });

  const url = req.nextUrl;
  const q = url.searchParams.get("q") || "";
  const source = (url.searchParams.get("source") || undefined) as FoodSource | undefined;
  const category = url.searchParams.get("category") || undefined;
  const limit = Number(url.searchParams.get("limit") || 20);
  const includeRemote = url.searchParams.get("remote") === "1";
  const includeUsda = url.searchParams.get("usda") === "1";

  const local = await searchFoods({ query: q, source, category, limit });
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
