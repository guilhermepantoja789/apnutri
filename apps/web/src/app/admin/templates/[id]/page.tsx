import Link from "next/link";
import { notFound } from "next/navigation";
import { AdminShell } from "@/components/admin-shell";
import { MealPlanBuilder } from "@/components/meal-plan-builder";
import { computeSubstitutionGroupPortionEstimate } from "@/lib/equivalent-groups";
import { prisma } from "@apnutri/db";
import { requireStaff } from "@/lib/session";

export default async function TemplateBuilderPage({ params }: { params: Promise<{ id: string }> }) {
  await requireStaff();
  const { id } = await params;

  const [plan, templates, rawGroups] = await Promise.all([
    prisma.mealPlan.findUnique({
      where: { id },
      include: {
        meals: {
          orderBy: { sortOrder: "asc" },
          include: {
            items: {
              orderBy: { sortOrder: "asc" },
              include: {
                food: {
                  include: {
                    measures: { orderBy: [{ isDefault: "desc" }, { grams: "asc" }] },
                    substitutionGroup: true,
                  },
                },
                substitutionGroup: {
                  include: {
                    foods: {
                      where: { active: true, verified: true },
                      orderBy: [{ priority: "desc" }, { name: "asc" }],
                      take: 10,
                      include: {
                        measures: { orderBy: [{ isDefault: "desc" }, { grams: "asc" }] },
                      },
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
    }),
    prisma.mealPlan.findMany({
      where: { isTemplate: true, id: { not: id } },
      include: { _count: { select: { meals: true } } },
      orderBy: { updatedAt: "desc" },
      take: 30,
    }),
    prisma.substitutionGroup.findMany({
      orderBy: [{ sortOrder: "asc" }, { name: "asc" }],
      include: {
        foods: {
          where: { active: true, verified: true },
          orderBy: [{ priority: "desc" }, { name: "asc" }],
          take: 10,
          include: {
            measures: { orderBy: [{ isDefault: "desc" }, { grams: "asc" }] },
          },
        },
      },
    }),
  ]);

  if (!plan) notFound();
  const substitutionGroups = rawGroups.map((g) => computeSubstitutionGroupPortionEstimate(g));

  return (
    <AdminShell>
      <div className="mb-3">
        <Link href="/admin/templates" className="text-xs text-[var(--muted)] underline hover:text-[var(--ink)]">
          ← Voltar aos templates
        </Link>
      </div>
      <MealPlanBuilder
        planId={plan.id}
        substitutionGroups={substitutionGroups}
        templates={templates.map((t) => ({
          id: t.id,
          title: t.title,
          targetKcal: t.targetKcal,
          mealsCount: t._count.meals,
        }))}
        initialPlan={{
          title: plan.title,
          notes: plan.notes,
          isTemplate: true,
          isActive: false,
          publishedAt: null,
          sentWhatsappAt: null,
          targetKcal: plan.targetKcal,
          targetProteinG: plan.targetProteinG,
          targetCarbsG: plan.targetCarbsG,
          targetFatG: plan.targetFatG,
          targetFiberG: plan.targetFiberG,
          waterMl: plan.waterMl,
          recipesJson: plan.recipesJson as {
            recipes?: Array<{ title: string; prepTimeMin: number; ingredients: string[]; steps: string[]; tip?: string }>;
          } | null,
          meals: plan.meals.map((m) => ({
            name: m.name,
            time: m.time,
            notes: m.notes,
            items: m.items.map((it) => ({
              mode: it.mode,
              foodId: it.foodId,
              food: it.food,
              substitutionGroupId: it.substitutionGroupId,
              substitutionGroup: it.substitutionGroup
                ? computeSubstitutionGroupPortionEstimate(it.substitutionGroup)
                : null,
              qualitativeText: it.qualitativeText,
              estimatedKcal: it.estimatedKcal,
              estimatedProteinG: it.estimatedProteinG,
              estimatedCarbsG: it.estimatedCarbsG,
              estimatedFatG: it.estimatedFatG,
              estimatedFiberG: it.estimatedFiberG,
              measureId: it.measureId,
              measure: it.measure,
              quantity: it.quantity,
              grams: it.grams,
              notes: it.notes,
              substitutions: it.substitutions.map((s) => ({
                foodId: s.foodId,
                food: s.food,
                measureId: s.measureId,
                measure: s.measure,
                quantity: s.quantity,
                grams: s.grams,
              })),
            })),
          })),
        }}
      />
    </AdminShell>
  );
}
