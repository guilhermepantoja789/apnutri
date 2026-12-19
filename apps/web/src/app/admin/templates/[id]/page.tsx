import Link from "next/link";
import { notFound } from "next/navigation";
import { AdminShell } from "@/components/admin-shell";
import { MealPlanBuilder } from "@/components/meal-plan-builder";
import { prisma } from "@apnutri/db";
import { requireAdmin } from "@/lib/session";

export default async function TemplateBuilderPage({ params }: { params: Promise<{ id: string }> }) {
  await requireAdmin();
  const { id } = await params;

  const plan = await prisma.mealPlan.findUnique({
    where: { id },
    include: {
      meals: {
        orderBy: { sortOrder: "asc" },
        include: {
          items: {
            orderBy: { sortOrder: "asc" },
            include: {
              food: { include: { measures: { orderBy: [{ isDefault: "desc" }, { grams: "asc" }] } } },
              measure: true,
              substitutions: { include: { food: { include: { measures: true } }, measure: true } },
            },
          },
        },
      },
    },
  });

  if (!plan) notFound();

  return (
    <AdminShell>
      <div className="mb-4">
        <Link href="/admin/templates" className="text-xs text-[var(--muted)] underline">
          ← Voltar aos templates
        </Link>
      </div>
      <MealPlanBuilder
        planId={plan.id}
        initialPlan={{
          title: plan.title,
          notes: plan.notes,
          isTemplate: true,
          publishedAt: null,
          targetKcal: plan.targetKcal,
          targetProteinG: plan.targetProteinG,
          targetCarbsG: plan.targetCarbsG,
          targetFatG: plan.targetFatG,
          targetFiberG: plan.targetFiberG,
          waterMl: plan.waterMl,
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
