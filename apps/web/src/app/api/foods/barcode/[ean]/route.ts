import { NextRequest, NextResponse } from "next/server";
import { getAuthenticatedApiUser } from "@/lib/session";
import { lookupBarcodeOpenFoodFacts, prisma } from "@apnutri/db";
import { rateLimit } from "@/lib/rate-limit";
import { downloadAndSaveFoodImage } from "@/lib/food-images";

export async function GET(_req: NextRequest, context: { params: Promise<{ ean: string }> }) {
  const auth = await getAuthenticatedApiUser();
  if (!auth) return NextResponse.json({ error: "Não autenticado" }, { status: 401 });

  if (!(await rateLimit(`foods:ean:${auth.user.id}`, 30, 60))) {
    return NextResponse.json({ error: "Muitas consultas. Aguarde um pouco." }, { status: 429 });
  }

  const { ean } = await context.params;
  const result = await lookupBarcodeOpenFoodFacts(ean);
  if (!result) {
    return NextResponse.json({ error: "Produto não encontrado no Open Food Facts" }, { status: 404 });
  }

  let food = result;
  const remoteImageUrl =
    "remoteImageUrl" in result && typeof result.remoteImageUrl === "string" ? result.remoteImageUrl : null;

  if (!result.imagePath && remoteImageUrl) {
    const savedPath = await downloadAndSaveFoodImage(remoteImageUrl);
    if (savedPath) {
      const updated = await prisma.food.update({
        where: { id: result.id },
        data: { imagePath: savedPath, imageSource: "OFF" },
        include: { measures: true, substitutionGroup: true },
      });
      food = Object.assign(updated, { remoteImageUrl });
    }
  }

  return NextResponse.json({ food });
}
