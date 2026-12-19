import { NextRequest, NextResponse } from "next/server";
import { getSession } from "@/lib/session";
import { lookupBarcodeOpenFoodFacts } from "@apnutri/db";

export async function GET(_req: NextRequest, context: { params: Promise<{ ean: string }> }) {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "Não autenticado" }, { status: 401 });

  const { ean } = await context.params;
  const food = await lookupBarcodeOpenFoodFacts(ean);
  if (!food) {
    return NextResponse.json({ error: "Produto não encontrado no Open Food Facts" }, { status: 404 });
  }
  return NextResponse.json({ food });
}
