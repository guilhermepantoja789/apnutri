import { NextRequest, NextResponse } from "next/server";
import { getAuthenticatedApiUser } from "@/lib/session";
import { isStaffRole } from "@/lib/admin-labels";
import { prisma } from "@apnutri/db";
import { z } from "zod";

const BodySchema = z.object({ title: z.string().min(1).max(160).optional() });

export async function POST(req: NextRequest, context: { params: Promise<{ id: string }> }) {
  const auth = await getAuthenticatedApiUser();
  if (!auth || !isStaffRole(auth.user.role)) {
    return NextResponse.json({ error: "Acesso restrito" }, { status: 403 });
  }

  const { id } = await context.params;
  let rawBody: unknown = {};
  const bodyText = await req.text();
  if (bodyText.trim().length > 0) {
    try {
      rawBody = JSON.parse(bodyText);
    } catch {
      return NextResponse.json({ error: "JSON inválido." }, { status: 400 });
    }
  }
  const body = BodySchema.safeParse(rawBody);
  if (!body.success) {
    return NextResponse.json({ error: "Dados inválidos", details: body.error.flatten() }, { status: 400 });
  }
  const src = await prisma.mealPlan.findUnique({
    where: { id },
    include: {
      meals: {
        orderBy: { sortOrder: "asc" },
        include: { items: { orderBy: { sortOrder: "asc" }, include: { substitutions: true } } },
      },
    },
  });
  if (!src) return NextResponse.json({ error: "Plano não encontrado" }, { status: 404 });

  const created = await prisma.mealPlan.create({
    data: {
      patientId: null,
      isTemplate: true,
      title: body.data.title || `Template — ${src.title}`,
      notes: src.notes,
      targetKcal: src.targetKcal,
      targetProteinG: src.targetProteinG,
      targetCarbsG: src.targetCarbsG,
      targetFatG: src.targetFatG,
      targetFiberG: src.targetFiberG,
      waterMl: src.waterMl,
      meals: {
        create: src.meals.map((m) => ({
          name: m.name,
          time: m.time,
          notes: m.notes,
          sortOrder: m.sortOrder,
          items: {
            create: m.items.map((it) => ({
              mode: it.mode,
              foodId: it.foodId,
              substitutionGroupId: it.substitutionGroupId,
              qualitativeText: it.qualitativeText,
              estimatedKcal: it.estimatedKcal,
              estimatedProteinG: it.estimatedProteinG,
              estimatedCarbsG: it.estimatedCarbsG,
              estimatedFatG: it.estimatedFatG,
              estimatedFiberG: it.estimatedFiberG,
              measureId: it.measureId,
              quantity: it.quantity,
              grams: it.grams,
              notes: it.notes,
              sortOrder: it.sortOrder,
              substitutions: {
                create: it.substitutions.map((s) => ({
                  foodId: s.foodId,
                  measureId: s.measureId,
                  quantity: s.quantity,
                  grams: s.grams,
                })),
              },
            })),
          },
        })),
      },
    },
  });

  return NextResponse.json({ template: created }, { status: 201 });
}
