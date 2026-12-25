import { NextRequest, NextResponse } from "next/server";
import { getAuthenticatedApiUser } from "@/lib/session";
import { isStaffRole } from "@/lib/admin-labels";
import { normalizeSearch, prisma } from "@apnutri/db";
import { deleteUploadFile } from "@/lib/uploads";
import { invalidateFoodSearchCaches } from "@/lib/cache";
import { z } from "zod";

const UpdateFoodSchema = z.object({
  name: z.string().min(2).optional(),
  category: z.string().min(1).optional(),
  brand: z.string().optional().nullable(),
  barcode: z.string().optional().nullable(),
  substitutionGroupId: z.string().optional().nullable(),
  energyKcal: z.number().nonnegative().optional(),
  proteinG: z.number().nonnegative().optional(),
  carbsG: z.number().nonnegative().optional(),
  fatG: z.number().nonnegative().optional(),
  fiberG: z.number().nonnegative().optional(),
  sodiumMg: z.number().nonnegative().optional().nullable(),
  verified: z.boolean().optional(),
  priority: z.number().int().min(1).max(200).optional(),
  active: z.boolean().optional(),
  measures: z
    .array(
      z.object({
        id: z.string().optional(),
        label: z.string().min(1),
        grams: z.number().positive(),
        isDefault: z.boolean().optional(),
      }),
    )
    .optional(),
  aliases: z.array(z.string()).optional(),
});

export async function GET(_req: NextRequest, context: { params: Promise<{ id: string }> }) {
  const auth = await getAuthenticatedApiUser();
  if (!auth) return NextResponse.json({ error: "Não autenticado" }, { status: 401 });

  const { id } = await context.params;
  const food = await prisma.food.findUnique({
    where: { id },
    include: {
      measures: { orderBy: [{ isDefault: "desc" }, { grams: "asc" }] },
      aliases: { orderBy: { term: "asc" } },
      substitutionGroup: true,
    },
  });

  if (!food) return NextResponse.json({ error: "Alimento não encontrado" }, { status: 404 });
  return NextResponse.json({ food });
}

export async function PATCH(req: NextRequest, context: { params: Promise<{ id: string }> }) {
  const auth = await getAuthenticatedApiUser();
  if (!auth || !isStaffRole(auth.user.role)) {
    return NextResponse.json({ error: "Acesso restrito" }, { status: 403 });
  }

  const { id } = await context.params;
  const existing = await prisma.food.findUnique({ where: { id } });
  if (!existing) return NextResponse.json({ error: "Alimento não encontrado" }, { status: 404 });

  const parsed = UpdateFoodSchema.safeParse(await req.json());
  if (!parsed.success) {
    return NextResponse.json({ error: "Dados inválidos", details: parsed.error.flatten() }, { status: 400 });
  }

  const d = parsed.data;
  const nextName = d.name !== undefined ? d.name.trim() : existing.name;
  const nextBrand = d.brand !== undefined ? d.brand || null : existing.brand;

  const updated = await prisma.$transaction(async (tx) => {
    await tx.food.update({
      where: { id },
      data: {
        name: nextName,
        brand: nextBrand,
        searchName: normalizeSearch(`${nextName} ${nextBrand || ""}`),
        ...(d.category !== undefined ? { category: d.category } : {}),
        ...(d.barcode !== undefined ? { barcode: d.barcode?.replace(/\D/g, "") || null } : {}),
        ...(d.substitutionGroupId !== undefined ? { substitutionGroupId: d.substitutionGroupId || null } : {}),
        ...(d.energyKcal !== undefined ? { energyKcal: d.energyKcal } : {}),
        ...(d.proteinG !== undefined ? { proteinG: d.proteinG } : {}),
        ...(d.carbsG !== undefined ? { carbsG: d.carbsG } : {}),
        ...(d.fatG !== undefined ? { fatG: d.fatG } : {}),
        ...(d.fiberG !== undefined ? { fiberG: d.fiberG } : {}),
        ...(d.sodiumMg !== undefined ? { sodiumMg: d.sodiumMg } : {}),
        ...(d.verified !== undefined ? { verified: d.verified } : {}),
        ...(d.priority !== undefined ? { priority: d.priority } : {}),
        ...(d.active !== undefined ? { active: d.active } : {}),
      },
    });

    if (d.measures) {
      const currentMeasures = await tx.householdMeasure.findMany({ where: { foodId: id } });
      const keepIds = new Set(d.measures.map((m) => m.id).filter((x): x is string => Boolean(x)));
      const toRemove = currentMeasures.filter((m) => !keepIds.has(m.id));
      if (toRemove.length > 0) {
        await tx.householdMeasure.deleteMany({ where: { id: { in: toRemove.map((m) => m.id) } } });
      }
      for (let i = 0; i < d.measures.length; i++) {
        const m = d.measures[i];
        const isDefault = m.isDefault ?? i === 0;
        if (m.id && currentMeasures.some((cm) => cm.id === m.id)) {
          await tx.householdMeasure.update({
            where: { id: m.id },
            data: { label: m.label.trim(), grams: m.grams, isDefault },
          });
        } else {
          await tx.householdMeasure.create({
            data: { foodId: id, label: m.label.trim(), grams: m.grams, isDefault, source: "CUSTOM" },
          });
        }
      }
    }

    if (d.aliases) {
      await tx.foodAlias.deleteMany({ where: { foodId: id } });
      const uniqueTerms = [...new Set(d.aliases.map((t) => normalizeSearch(t)).filter(Boolean))];
      if (uniqueTerms.length > 0) {
        await tx.foodAlias.createMany({
          data: uniqueTerms.map((term) => ({ foodId: id, term })),
        });
      }
    }

    return tx.food.findUnique({
      where: { id },
      include: {
        measures: { orderBy: [{ isDefault: "desc" }, { grams: "asc" }] },
        aliases: { orderBy: { term: "asc" } },
        substitutionGroup: true,
      },
    });
  });

  await invalidateFoodSearchCaches();
  return NextResponse.json({ food: updated });
}

export async function DELETE(_req: NextRequest, context: { params: Promise<{ id: string }> }) {
  const auth = await getAuthenticatedApiUser();
  if (!auth || !isStaffRole(auth.user.role)) {
    return NextResponse.json({ error: "Acesso restrito" }, { status: 403 });
  }

  const { id } = await context.params;
  const existing = await prisma.food.findUnique({ where: { id } });
  if (!existing) return NextResponse.json({ error: "Alimento não encontrado" }, { status: 404 });

  const [itemCount, subCount, logCount] = await Promise.all([
    prisma.mealItem.count({ where: { foodId: id } }),
    prisma.mealItemSubstitution.count({ where: { foodId: id } }),
    prisma.foodLogEntry.count({ where: { foodId: id } }),
  ]);

  if (itemCount > 0 || subCount > 0 || logCount > 0) {
    await prisma.food.update({ where: { id }, data: { active: false } });
    await invalidateFoodSearchCaches();
    return NextResponse.json({ ok: true, softDeleted: true });
  }

  await prisma.food.delete({ where: { id } });
  await deleteUploadFile(existing.imagePath, "foods");
  await invalidateFoodSearchCaches();
  return NextResponse.json({ ok: true, softDeleted: false });
}
