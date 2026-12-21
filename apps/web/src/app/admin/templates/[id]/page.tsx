import Link from "next/link";
import { notFound } from "next/navigation";
import { AdminShell } from "@/components/admin-shell";
import { MealPlanBuilder } from "@/components/meal-plan-builder";
import { prisma } from "@apnutri/db";
import { requireStaff } from "@/lib/session";

export default async function TemplateBuilderPage({ params }: { params: Promise<{ id: string }> }) {
  await requireStaff();
  const { id } = await params;

  const [plan, templates] = await Promise.all([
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
  ]);

  if (!plan) notFound();

  return (
    <AdminShell>
      <div className="mb-3">
        <Link href="/admin/templates" className="text-xs text-[var(--muted)] underline hover:text-[var(--ink)]">
          ← Voltar aos templates
        </Link>
      </div>
      <MealPlanBuilder
        planId={plan.id}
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
              foodId: it.foodId,
              food: it.food,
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
