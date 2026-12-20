import { NextRequest, NextResponse } from "next/server";
import { getAuthenticatedApiUser } from "@/lib/session";
import { lookupBarcodeOpenFoodFacts } from "@apnutri/db";
import { rateLimit } from "@/lib/rate-limit";

export async function GET(_req: NextRequest, context: { params: Promise<{ ean: string }> }) {
  const auth = await getAuthenticatedApiUser();
  if (!auth) return NextResponse.json({ error: "Não autenticado" }, { status: 401 });

  if (!(await rateLimit(`foods:ean:${auth.user.id}`, 30, 60))) {
    return NextResponse.json({ error: "Muitas consultas. Aguarde um pouco." }, { status: 429 });
  }

  const { ean } = await context.params;
  const food = await lookupBarcodeOpenFoodFacts(ean);
  if (!food) {
    return NextResponse.json({ error: "Produto não encontrado no Open Food Facts" }, { status: 404 });
  }
  return NextResponse.json({ food });
}
