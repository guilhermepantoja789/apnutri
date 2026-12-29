import { NextRequest, NextResponse } from "next/server";
import { getAuthenticatedApiUser } from "@/lib/session";
import { isSecretaryRole, isStaffRole } from "@/lib/admin-labels";
import { prisma } from "@apnutri/db";
import { emitWebhookEvent } from "@/lib/webhooks";
import { revalidateMealPlanPaths } from "@/lib/meal-plan-revalidation";
import {
  activatePatientMealPlan,
  cloneMealPlanAsVariant,
  deactivatePatientMealPlan,
  deleteMealPlanById,
  duplicateMealPlan,
  normalizeWeekdays,
  renameMealPlan,
  updateMealPlanVariantConfig,
} from "@/lib/meal-plans";
import { z } from "zod";

const WeekdaySchema = z.number().int().min(0).max(6);

const MealItemModeSchema = z.enum(["QUANTITATIVE", "EQUIVALENT_GROUP", "QUALITATIVE"]);

const SaveMealItemSchema = z
  .object({
    mode: MealItemModeSchema.optional().default("QUANTITATIVE"),
    foodId: z.string().min(1).optional().nullable(),
    substitutionGroupId: z.string().min(1).optional().nullable(),
    qualitativeText: z.string().max(1000).optional().nullable(),
    estimatedKcal: z.number().min(0).optional().nullable(),
    estimatedProteinG: z.number().min(0).optional().nullable(),
    estimatedCarbsG: z.number().min(0).optional().nullable(),
    estimatedFatG: z.number().min(0).optional().nullable(),
    estimatedFiberG: z.number().min(0).optional().nullable(),
    measureId: z.string().optional().nullable(),
    quantity: z.number().min(0).optional().default(1),
    grams: z.number().min(0).optional().default(0),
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
  })
  .superRefine((it, ctx) => {
    if (it.mode === "QUANTITATIVE") {
      if (!it.foodId) {
        ctx.addIssue({ code: z.ZodIssueCode.custom, message: "foodId obrigatório no modo quantitativo", path: ["foodId"] });
      }
      if (!it.grams || it.grams <= 0) {
        ctx.addIssue({ code: z.ZodIssueCode.custom, message: "grams deve ser > 0 no modo quantitativo", path: ["grams"] });
      }
    } else if (it.mode === "EQUIVALENT_GROUP") {
      if (!it.substitutionGroupId) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: "substitutionGroupId obrigatório no modo lista de equivalentes",
          path: ["substitutionGroupId"],
        });
      }
      if (!it.quantity || it.quantity <= 0) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: "quantity (porções) deve ser > 0 no modo lista de equivalentes",
          path: ["quantity"],
        });
      }
    } else if (it.mode === "QUALITATIVE") {
      if (!it.qualitativeText || !it.qualitativeText.trim()) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: "qualitativeText obrigatório no modo qualitativo",
          path: ["qualitativeText"],
        });
      }
    }
  });

const SavePlanSchema = z.object({
  title: z.string().min(1),
  variantLabel: z.string().max(60).optional().nullable(),
  weekdays: z.array(WeekdaySchema).max(7).optional(),
  displayOrder: z.number().int().min(0).max(99).optional(),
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
      items: z.array(SaveMealItemSchema),
    }),
  ),
});

const PatchPlanSchema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("activate") }),
  z.object({ action: z.literal("deactivate") }),
  z.object({ action: z.literal("duplicate"), title: z.string().optional() }),
  z.object({ action: z.literal("rename"), title: z.string().min(1).max(140) }),
  z.object({
    action: z.literal("update_variant"),
    title: z.string().min(1).max(140).optional(),
    variantLabel: z.string().max(60).optional().nullable(),
    weekdays: z.array(WeekdaySchema).max(7).optional(),
    displayOrder: z.number().int().min(0).max(99).optional(),
  }),
  z.object({
    action: z.literal("clone_variant"),
    title: z.string().max(140).optional(),
    variantLabel: z.string().max(60).optional().nullable(),
    weekdays: z.array(WeekdaySchema).max(7).optional(),
    displayOrder: z.number().int().min(0).max(99).optional(),
    activate: z.boolean().optional(),
  }),
]);

export async function GET(_req: NextRequest, context: { params: Promise<{ id: string }> }) {
  const auth = await getAuthenticatedApiUser();
  if (!auth) return NextResponse.json({ error: "Não autenticado" }, { status: 401 });
  if (isSecretaryRole(auth.user.role)) {
    return NextResponse.json({ error: "Acesso restrito à equipe clínica" }, { status: 403 });
  }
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
              substitutionGroup: {
                include: {
                  foods: {
                    where: { active: true, verified: true },
                    orderBy: [{ priority: "desc" }, { name: "asc" }],
                    take: 10,
                    include: { measures: { orderBy: [{ isDefault: "desc" }, { grams: "asc" }] } },
                  },
                },
              },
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

  const variantLabelUpdate =
    d.variantLabel !== undefined ? (d.variantLabel || "").trim().slice(0, 60) || null : existing.variantLabel;
  const weekdaysUpdate = d.weekdays !== undefined ? normalizeWeekdays(d.weekdays) : existing.weekdays;
  const displayOrderUpdate = d.displayOrder !== undefined ? d.displayOrder : existing.displayOrder;

  await prisma.$transaction(async (tx) => {
    await tx.meal.deleteMany({ where: { mealPlanId: id } });
    await tx.mealPlan.update({
      where: { id },
      data: {
        title: d.title,
        variantLabel: variantLabelUpdate,
        weekdays: weekdaysUpdate,
        displayOrder: displayOrderUpdate,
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
        const mode = it.mode ?? "QUANTITATIVE";
        const createdItem = await tx.mealItem.create({
          data: {
            mealId: createdMeal.id,
            mode,
            foodId: mode === "QUANTITATIVE" ? it.foodId || null : null,
            substitutionGroupId: mode === "EQUIVALENT_GROUP" ? it.substitutionGroupId || null : null,
            qualitativeText: mode === "QUALITATIVE" ? (it.qualitativeText || "").trim() : null,
            estimatedKcal: mode === "EQUIVALENT_GROUP" ? (it.estimatedKcal ?? null) : null,
            estimatedProteinG: mode === "EQUIVALENT_GROUP" ? (it.estimatedProteinG ?? null) : null,
            estimatedCarbsG: mode === "EQUIVALENT_GROUP" ? (it.estimatedCarbsG ?? null) : null,
            estimatedFatG: mode === "EQUIVALENT_GROUP" ? (it.estimatedFatG ?? null) : null,
            estimatedFiberG: mode === "EQUIVALENT_GROUP" ? (it.estimatedFiberG ?? null) : null,
            measureId: mode === "QUANTITATIVE" ? it.measureId || null : null,
            quantity: mode === "QUALITATIVE" ? 1 : it.quantity,
            grams: mode === "QUANTITATIVE" ? it.grams : 0,
            notes: it.notes || null,
            sortOrder: ii,
          },
        });
        if (mode === "QUANTITATIVE" && it.substitutions && it.substitutions.length > 0) {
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
              substitutionGroup: {
                include: {
                  foods: {
                    where: { active: true, verified: true },
                    orderBy: [{ priority: "desc" }, { name: "asc" }],
                    take: 10,
                    include: { measures: { orderBy: [{ isDefault: "desc" }, { grams: "asc" }] } },
                  },
                },
              },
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

  if (body.action === "update_variant") {
    const res = await updateMealPlanVariantConfig(id, {
      title: body.title,
      variantLabel: body.variantLabel,
      weekdays: body.weekdays,
      displayOrder: body.displayOrder,
    });
    if (!res.ok) return NextResponse.json({ error: res.error }, { status: res.status });
    revalidateMealPlanPaths(res.plan.patientId, id);
    return NextResponse.json({ ok: true, plan: res.plan });
  }

  if (body.action === "clone_variant") {
    const res = await cloneMealPlanAsVariant(id, {
      title: body.title,
      variantLabel: body.variantLabel,
      weekdays: body.weekdays,
      displayOrder: body.displayOrder,
      activate: body.activate,
    });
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
