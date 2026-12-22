import { NextRequest, NextResponse } from "next/server";
import { getAuthenticatedApiUser } from "@/lib/session";
import { isStaffRole } from "@/lib/admin-labels";
import { FoodSource, normalizeSearch, prisma } from "@apnutri/db";
import { invalidateFoodSearchCaches } from "@/lib/cache";
import { z } from "zod";

const CreateFoodSchema = z.object({
  name: z.string().min(2),
  category: z.string().default("Receitas e alimentos da clínica"),
  brand: z.string().optional().nullable(),
  barcode: z.string().optional().nullable(),
  substitutionGroupId: z.string().optional().nullable(),
  energyKcal: z.number().nonnegative(),
  proteinG: z.number().nonnegative(),
  carbsG: z.number().nonnegative(),
  fatG: z.number().nonnegative(),
  fiberG: z.number().nonnegative().default(0),
  sodiumMg: z.number().nonnegative().optional().nullable(),
  measures: z
    .array(z.object({ label: z.string().min(1), grams: z.number().positive(), isDefault: z.boolean().optional() }))
    .optional(),
  aliases: z.array(z.string()).optional(),
});

export async function POST(req: NextRequest) {
  const auth = await getAuthenticatedApiUser();
  if (!auth || !isStaffRole(auth.user.role)) {
    return NextResponse.json({ error: "Acesso restrito" }, { status: 403 });
  }

  const parsed = CreateFoodSchema.safeParse(await req.json());
  if (!parsed.success) {
    return NextResponse.json({ error: "Dados inválidos", details: parsed.error.flatten() }, { status: 400 });
  }

  const d = parsed.data;
  const food = await prisma.food.create({
    data: {
      source: FoodSource.CUSTOM,
      name: d.name.trim(),
      searchName: normalizeSearch(`${d.name} ${d.brand || ""}`),
      brand: d.brand || null,
      barcode: d.barcode?.replace(/\D/g, "") || null,
      category: d.category,
      substitutionGroupId: d.substitutionGroupId || null,
      priority: 120,
      energyKcal: d.energyKcal,
      proteinG: d.proteinG,
      carbsG: d.carbsG,
      fatG: d.fatG,
      fiberG: d.fiberG,
      sodiumMg: d.sodiumMg ?? null,
      verified: true,
      createdById: auth.user.id,
      measures: {
        create:
          d.measures && d.measures.length > 0
            ? d.measures.map((m, idx) => ({
                label: m.label,
                grams: m.grams,
                isDefault: m.isDefault ?? idx === 0,
                source: "CUSTOM",
              }))
            : [{ label: "Porção padrão (100g)", grams: 100, isDefault: true, source: "CUSTOM" }],
      },
      aliases:
        d.aliases && d.aliases.length > 0
          ? { create: d.aliases.filter(Boolean).map((term) => ({ term: normalizeSearch(term) })) }
          : undefined,
    },
    include: { measures: true, substitutionGroup: true },
  });

  await invalidateFoodSearchCaches();
  return NextResponse.json({ food }, { status: 201 });
}
