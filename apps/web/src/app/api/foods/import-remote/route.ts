import { NextRequest, NextResponse } from "next/server";
import { getAuthenticatedApiUser } from "@/lib/session";
import { isStaffRole } from "@/lib/admin-labels";
import { FoodSource, normalizeSearch, prisma } from "@apnutri/db";
import { downloadAndSaveFoodImage } from "@/lib/food-images";
import { z } from "zod";

const ImportRemoteSchema = z.object({
  source: z.enum(["OFF", "USDA"]),
  barcode: z.string().optional().nullable(),
  externalId: z.string().optional().nullable(),
  name: z.string().min(2),
  brand: z.string().optional().nullable(),
  category: z.string().optional().nullable(),
  imageUrl: z.string().url().optional().nullable(),
  servingGrams: z.number().positive().optional().nullable(),
  servingLabel: z.string().optional().nullable(),
  energyKcal: z.number().nonnegative(),
  proteinG: z.number().nonnegative(),
  carbsG: z.number().nonnegative(),
  fatG: z.number().nonnegative(),
  fiberG: z.number().nonnegative().default(0),
  sodiumMg: z.number().nonnegative().optional().nullable(),
});

export async function POST(req: NextRequest) {
  const auth = await getAuthenticatedApiUser();
  if (!auth || !isStaffRole(auth.user.role)) {
    return NextResponse.json({ error: "Acesso restrito" }, { status: 403 });
  }

  const parsed = ImportRemoteSchema.safeParse(await req.json());
  if (!parsed.success) {
    return NextResponse.json({ error: "Dados inválidos", details: parsed.error.flatten() }, { status: 400 });
  }

  const d = parsed.data;
  const src = d.source === "OFF" ? FoodSource.OFF : FoodSource.USDA;
  const cleanBarcode = d.barcode?.replace(/\D/g, "") || null;
  const extId = d.externalId || cleanBarcode;
  if (!extId) {
    return NextResponse.json({ error: "Identificador externo ou EAN obrigatório." }, { status: 400 });
  }

  const existing = await prisma.food.findFirst({
    where: {
      OR: [
        ...(cleanBarcode ? [{ barcode: cleanBarcode }] : []),
        { source: src, externalId: extId },
      ],
    },
    include: { measures: true, substitutionGroup: true },
  });

  if (existing) {
    if (!existing.imagePath && d.imageUrl) {
      const saved = await downloadAndSaveFoodImage(d.imageUrl);
      if (saved) {
        const updated = await prisma.food.update({
          where: { id: existing.id },
          data: { imagePath: saved, imageSource: d.source },
          include: { measures: true, substitutionGroup: true },
        });
        return NextResponse.json({ food: updated, alreadyExisted: true });
      }
    }
    return NextResponse.json({ food: existing, alreadyExisted: true });
  }

  const imagePath = d.imageUrl ? await downloadAndSaveFoodImage(d.imageUrl) : null;
  const displayName = d.brand ? `${d.name.trim()} (${d.brand.trim()})` : d.name.trim();

  const food = await prisma.food.create({
    data: {
      source: src,
      externalId: extId,
      barcode: cleanBarcode,
      name: displayName,
      searchName: normalizeSearch(`${d.name} ${d.brand || ""}`),
      brand: d.brand?.trim() || null,
      category: d.category || (src === FoodSource.OFF ? "Industrializados (Open Food Facts)" : "USDA FoodData Central"),
      priority: src === FoodSource.OFF ? 45 : 35,
      energyKcal: d.energyKcal,
      proteinG: d.proteinG,
      carbsG: d.carbsG,
      fatG: d.fatG,
      fiberG: d.fiberG,
      sodiumMg: d.sodiumMg ?? null,
      imagePath,
      imageSource: imagePath ? d.source : null,
      verified: false,
      createdById: auth.user.id,
      measures: {
        create:
          d.servingGrams && d.servingGrams > 0
            ? [{ label: d.servingLabel || "Porção embalagem", grams: d.servingGrams, isDefault: true, source: d.source }]
            : [{ label: "Porção (100g)", grams: 100, isDefault: true, source: d.source }],
      },
    },
    include: { measures: true, substitutionGroup: true },
  });

  return NextResponse.json({ food, alreadyExisted: false }, { status: 201 });
}
