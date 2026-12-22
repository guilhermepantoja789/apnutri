import { NextRequest, NextResponse } from "next/server";
import { revalidatePath } from "next/cache";
import { getAuthenticatedApiUser } from "@/lib/session";
import { isStaffRole } from "@/lib/admin-labels";
import { prisma } from "@apnutri/db";
import { emitWebhookEvent } from "@/lib/webhooks";
import { invalidatePatientPlanSnapshotCache } from "@/lib/cache";
import { invalidateMealPlanPdfCache } from "@/lib/pdf-cache";
import {
  activatePatientMealPlan,
  deactivatePatientMealPlan,
  deleteMealPlanById,
  duplicateMealPlan,
  renameMealPlan,
} from "@/lib/meal-plans";
import { z } from "zod";

const SavePlanSchema = z.object({
  title: z.string().min(1),
  notes: z.string().optional().nullable(),
  isTemplate: z.boolean().optional(),
  publish: z.boolean().optional(),
  activate: z.boolean().optional(),
  targetKcal: z.number().optional().nullable(),
  targetProteinG: z.number().optional().nullable(),
  targetCarbsG: z.number().optional().nullable(),
  targetFatG: z.number().optional().nullable(),
  targetFiberG: z.number().optional().nullable(),
  waterMl: z.number().int().optional().nullable(),
  recipesJson: z.unknown().optional(),
  meals: z.array(
    z.object({
      name: z.string().min(1),
      time: z.string().optional().nullable(),
      notes: z.string().optional().nullable(),
      items: z.array(
        z.object({
          foodId: z.string().min(1),
          measureId: z.string().optional().nullable(),
          quantity: z.number().positive(),
          grams: z.number().positive(),
          notes: z.string().optional().nullable(),
          substitutions: z
            .array(
              z.object({
                foodId: z.string().min(1),
                measureId: z.string().optional().nullable(),
                quantity: z.number().positive(),
                grams: z.number().positive(),
              }),
            )
            .optional(),
        }),
      ),
    }),
  ),
});

const PatchPlanSchema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("activate") }),
  z.object({ action: z.literal("deactivate") }),
  z.object({ action: z.literal("duplicate"), title: z.string().optional() }),
  z.object({ action: z.literal("rename"), title: z.string().min(1).max(140) }),
]);

function revalidateMealPlanPaths(patientId?: string | null, planId?: string) {
  if (planId) {
    void invalidateMealPlanPdfCache(planId);
  }
  if (patientId) {
    void invalidatePatientPlanSnapshotCache(patientId);
    revalidatePath(`/admin/pacientes/${patientId}`);
    if (planId) revalidatePath(`/admin/pacientes/${patientId}/planos/${planId}`);
  }
  revalidatePath("/admin/templates");
  revalidatePath("/conta");
  revalidatePath("/conta/plano");
  revalidatePath("/conta/diario");
}

export async function GET(_req: NextRequest, context: { params: Promise<{ id: string }> }) {
  const auth = await getAuthenticatedApiUser();
  if (!auth) return NextResponse.json({ error: "Não autenticado" }, { status: 401 });
  const { id } = await context.params;
  const plan = await prisma.mealPlan.findUnique({
    where: { id },
    include: {
      patient: { select: { id: true, name: true, email: true, phone: true } },
      meals: {
        orderBy: { sortOrder: "asc" },
        include: {
          items: {
            orderBy: { sortOrder: "asc" },
            include: {
              food: { include: { measures: true, substitutionGroup: true } },
              measure: true,
              substitutions: { include: { food: { include: { measures: true } }, measure: true } },
            },
          },
        },
      },
    },
  });
  if (!plan) return NextResponse.json({ error: "Plano não encontrado" }, { status: 404 });

  const isStaff = isStaffRole(auth.user.role);
  if (!isStaff && (plan.patientId !== auth.user.id || !plan.publishedAt)) {
    return NextResponse.json({ error: "Sem permissão" }, { status: 403 });
  }
  return NextResponse.json({ plan });
}

export async function PUT(req: NextRequest, context: { params: Promise<{ id: string }> }) {
  const auth = await getAuthenticatedApiUser();
  if (!auth || !isStaffRole(auth.user.role)) {
    return NextResponse.json({ error: "Acesso restrito" }, { status: 403 });
  }

  const { id } = await context.params;
  const parsed = SavePlanSchema.safeParse(await req.json());
  if (!parsed.success) {
    return NextResponse.json({ error: "Payload inválido", details: parsed.error.flatten() }, { status: 400 });
  }
  const d = parsed.data;

  const existing = await prisma.mealPlan.findUnique({ where: { id } });
  if (!existing) return NextResponse.json({ error: "Plano não encontrado" }, { status: 404 });

  const wasPublished = Boolean(existing.publishedAt);
  const isPatientPlan = !existing.isTemplate && Boolean(existing.patientId);

  let publishedAt = existing.publishedAt;
  let isActive = existing.isActive;

  if (d.publish === true || d.activate === true) {
    publishedAt = existing.publishedAt || new Date();
    if (isPatientPlan) isActive = true;
  } else if (d.activate === false) {
    isActive = false;
  } else if (d.publish === false) {
    publishedAt = null;
    isActive = false;
  }

  await prisma.$transaction(async (tx) => {
    if (isActive && isPatientPlan && existing.patientId) {
      await tx.mealPlan.updateMany({
        where: {
          patientId: existing.patientId,
          isTemplate: false,
          id: { not: id },
          isActive: true,
        },
        data: { isActive: false },
      });
    }

    await tx.meal.deleteMany({ where: { mealPlanId: id } });
    await tx.mealPlan.update({
      where: { id },
      data: {
        title: d.title,
        notes: d.notes ?? null,
        isTemplate: d.isTemplate ?? existing.isTemplate,
        targetKcal: d.targetKcal ?? existing.targetKcal,
        targetProteinG: d.targetProteinG ?? existing.targetProteinG,
        targetCarbsG: d.targetCarbsG ?? existing.targetCarbsG,
        targetFatG: d.targetFatG ?? existing.targetFatG,
        targetFiberG: d.targetFiberG ?? existing.targetFiberG,
        waterMl: d.waterMl ?? existing.waterMl,
        ...(d.recipesJson !== undefined ? { recipesJson: d.recipesJson as object } : {}),
        isActive,
        publishedAt,
      },
    });

    for (let mi = 0; mi < d.meals.length; mi++) {
      const m = d.meals[mi];
      const createdMeal = await tx.meal.create({
        data: {
          mealPlanId: id,
          name: m.name,
          time: m.time || null,
          notes: m.notes || null,
          sortOrder: mi,
        },
      });
      for (let ii = 0; ii < m.items.length; ii++) {
        const it = m.items[ii];
        const createdItem = await tx.mealItem.create({
          data: {
            mealId: createdMeal.id,
            foodId: it.foodId,
            measureId: it.measureId || null,
            quantity: it.quantity,
            grams: it.grams,
            notes: it.notes || null,
            sortOrder: ii,
          },
        });
        if (it.substitutions && it.substitutions.length > 0) {
          await tx.mealItemSubstitution.createMany({
            data: it.substitutions.map((s) => ({
              mealItemId: createdItem.id,
              foodId: s.foodId,
              measureId: s.measureId || null,
              quantity: s.quantity,
              grams: s.grams,
            })),
          });
        }
      }
    }
  });

  if (!wasPublished && publishedAt && existing.patientId) {
    await emitWebhookEvent("mealplan.published", {
      mealPlanId: id,
      patientId: existing.patientId,
      title: d.title,
    });
  }

  revalidateMealPlanPaths(existing.patientId, id);

  const updated = await prisma.mealPlan.findUnique({
    where: { id },
    include: {
      meals: {
        orderBy: { sortOrder: "asc" },
        include: {
          items: {
            orderBy: { sortOrder: "asc" },
            include: {
              food: { include: { measures: true, substitutionGroup: true } },
              measure: true,
              substitutions: { include: { food: { include: { measures: true } }, measure: true } },
            },
          },
        },
      },
    },
  });

  return NextResponse.json({ plan: updated });
}

export async function PATCH(req: NextRequest, context: { params: Promise<{ id: string }> }) {
  const auth = await getAuthenticatedApiUser();
  if (!auth || !isStaffRole(auth.user.role)) {
    return NextResponse.json({ error: "Acesso restrito" }, { status: 403 });
  }

  const { id } = await context.params;
  let rawBody: unknown;
  try {
    rawBody = await req.json();
  } catch {
    return NextResponse.json({ error: "JSON inválido" }, { status: 400 });
  }

  const parsed = PatchPlanSchema.safeParse(rawBody);
  if (!parsed.success) {
    return NextResponse.json({ error: "Ação inválida", details: parsed.error.flatten() }, { status: 400 });
  }

  const body = parsed.data;
  if (body.action === "activate") {
    const res = await activatePatientMealPlan(id);
    if (!res.ok) return NextResponse.json({ error: res.error }, { status: res.status });
    revalidateMealPlanPaths(res.plan.patientId, id);
    return NextResponse.json({ ok: true, plan: res.plan });
  }

  if (body.action === "deactivate") {
    const res = await deactivatePatientMealPlan(id);
    if (!res.ok) return NextResponse.json({ error: res.error }, { status: res.status });
    revalidateMealPlanPaths(res.plan.patientId, id);
    return NextResponse.json({ ok: true, plan: res.plan });
  }

  if (body.action === "duplicate") {
    const res = await duplicateMealPlan(id, body.title);
    if (!res.ok) return NextResponse.json({ error: res.error }, { status: res.status });
    revalidateMealPlanPaths(res.plan.patientId, res.plan.id);
    return NextResponse.json({ ok: true, plan: res.plan });
  }

  const res = await renameMealPlan(id, body.title);
  if (!res.ok) return NextResponse.json({ error: res.error }, { status: res.status });
  revalidateMealPlanPaths(res.plan.patientId, id);
  return NextResponse.json({ ok: true, plan: res.plan });
}

export async function DELETE(_req: NextRequest, context: { params: Promise<{ id: string }> }) {
  const auth = await getAuthenticatedApiUser();
  if (!auth || !isStaffRole(auth.user.role)) {
    return NextResponse.json({ error: "Acesso restrito" }, { status: 403 });
  }
  const { id } = await context.params;
  const res = await deleteMealPlanById(id);
  if (!res.ok) return NextResponse.json({ error: res.error }, { status: res.status });
  revalidateMealPlanPaths(res.deleted.patientId, id);
  return NextResponse.json({ ok: true, deleted: res.deleted });
}
