import Link from "next/link";
import { notFound } from "next/navigation";
import { AdminShell } from "@/components/admin-shell";
import { MealPlanBuilder } from "@/components/meal-plan-builder";
import { prisma } from "@apnutri/db";
import { requireStaff } from "@/lib/session";

export default async function PatientMealPlanBuilderPage({
  params,
}: {
  params: Promise<{ id: string; planId: string }>;
}) {
  await requireStaff();
  const { id, planId } = await params;

  const [plan, templates] = await Promise.all([
    prisma.mealPlan.findUnique({
      where: { id: planId },
      include: {
        patient: {
          include: {
            measurements: { orderBy: { recordedAt: "desc" }, take: 1 },
            energyCalculations: { orderBy: { createdAt: "desc" }, take: 1 },
          },
        },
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
      where: { isTemplate: true },
      include: { _count: { select: { meals: true } } },
      orderBy: { updatedAt: "desc" },
      take: 30,
    }),
  ]);

  if (!plan) notFound();
  const latestCalc = plan.patient?.energyCalculations[0] || null;

  return (
    <AdminShell>
      <div className="mb-3">
        <Link href={`/admin/pacientes/${id}`} className="text-xs text-[var(--muted)] underline hover:text-[var(--ink)]">
          ← Voltar ao prontuário de {plan.patient?.name || "paciente"}
        </Link>
      </div>
      <MealPlanBuilder
        planId={plan.id}
        patientId={plan.patientId}
        patientName={plan.patient?.name}
        patientWeightKg={plan.patient?.measurements[0]?.weightKg ?? null}
        templates={templates.map((t) => ({
          id: t.id,
          title: t.title,
          targetKcal: t.targetKcal,
          mealsCount: t._count.meals,
        }))}
        latestCalculation={
          latestCalc
            ? {
                id: latestCalc.id,
                formula: latestCalc.formula,
                targetKcal: latestCalc.targetKcal,
                proteinG: latestCalc.proteinG,
                carbsG: latestCalc.carbsG,
                fatG: latestCalc.fatG,
                waterMl: latestCalc.waterMl,
              }
            : null
        }
        initialPlan={{
          title: plan.title,
          variantLabel: plan.variantLabel,
          weekdays: plan.weekdays,
          displayOrder: plan.displayOrder,
          notes: plan.notes,
          isTemplate: plan.isTemplate,
          isActive: plan.isActive,
          publishedAt: plan.publishedAt?.toISOString() || null,
          sentWhatsappAt: plan.sentWhatsappAt?.toISOString() || null,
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
