import { NextRequest, NextResponse } from "next/server";
import { getAuthenticatedApiUser } from "@/lib/session";
import { prisma } from "@apnutri/db";
import { suggestSubstitutions, type SubstitutionMode } from "@apnutri/nutrition";

export async function GET(req: NextRequest) {
  const auth = await getAuthenticatedApiUser();
  if (!auth) return NextResponse.json({ error: "Não autenticado" }, { status: 401 });

  const foodId = req.nextUrl.searchParams.get("foodId") || "";
  const grams = Number(req.nextUrl.searchParams.get("grams") || 100);
  const modeParam = req.nextUrl.searchParams.get("mode") as SubstitutionMode | null;

  const sourceFood = await prisma.food.findUnique({
    where: { id: foodId },
    include: { measures: true, substitutionGroup: true },
  });
  if (!sourceFood) return NextResponse.json({ error: "Alimento não encontrado" }, { status: 404 });

  const candidates = await prisma.food.findMany({
    where: {
      active: true,
      id: { not: sourceFood.id },
      ...(sourceFood.substitutionGroupId
        ? { substitutionGroupId: sourceFood.substitutionGroupId }
        : { category: sourceFood.category }),
    },
    include: { measures: true },
    orderBy: [{ priority: "desc" }, { name: "asc" }],
    take: 60,
  });

  const mode = (modeParam || sourceFood.substitutionGroup?.primaryMacro || undefined) as SubstitutionMode | undefined;
  const suggestions = suggestSubstitutions(
    {
      id: sourceFood.id,
      name: sourceFood.name,
      energyKcal: sourceFood.energyKcal,
      proteinG: sourceFood.proteinG,
      carbsG: sourceFood.carbsG,
      fatG: sourceFood.fatG,
      fiberG: sourceFood.fiberG,
      measures: sourceFood.measures,
    },
    grams,
    candidates.map((c) => ({
      id: c.id,
      name: c.name,
      energyKcal: c.energyKcal,
      proteinG: c.proteinG,
      carbsG: c.carbsG,
      fatG: c.fatG,
      fiberG: c.fiberG,
      measures: c.measures,
    })),
    mode,
    8,
  );

  return NextResponse.json({ sourceFood: { id: sourceFood.id, name: sourceFood.name }, suggestions });
}
