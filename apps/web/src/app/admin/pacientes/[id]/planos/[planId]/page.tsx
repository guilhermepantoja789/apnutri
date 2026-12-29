import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { AdminShell } from "@/components/admin-shell";
import { MealPlanBuilder } from "@/components/meal-plan-builder";
import { computeSubstitutionGroupPortionEstimate } from "@/lib/equivalent-groups";
import { prisma } from "@apnutri/db";
import { requireClinicalAccess } from "@/lib/session";
import { canClinicalUserAccessPatient } from "@/lib/rbac";
import { getSettings } from "@/lib/settings";

function computeAgeYears(dateOfBirth: Date | null | undefined): number | null {
  if (!dateOfBirth) return null;
  const now = new Date();
  let age = now.getFullYear() - dateOfBirth.getFullYear();
  const monthDiff = now.getMonth() - dateOfBirth.getMonth();
  if (monthDiff < 0 || (monthDiff === 0 && now.getDate() < dateOfBirth.getDate())) {
    age -= 1;
  }
  return age >= 0 ? age : null;
}

export default async function PatientMealPlanBuilderPage({
  params,
}: {
  params: Promise<{ id: string; planId: string }>;
}) {
  const staffSession = await requireClinicalAccess();
  const { id, planId } = await params;

  const [plan, templates, rawGroups, settings] = await Promise.all([
    prisma.mealPlan.findUnique({
      where: { id: planId },
      include: {
        patient: {
          include: {
            profile: true,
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
      where: { isTemplate: true },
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
    getSettings(),
  ]);

  if (!plan) notFound();
  if (
    plan.patient &&
    !canClinicalUserAccessPatient({
      actorId: staffSession.user.id,
      actorRole: staffSession.role,
      primaryNutritionistId: plan.patient.profile?.primaryNutritionistId ?? null,
      sharePatientsAcrossClinic: Boolean(settings.integrations.sharePatientsAcrossClinic),
    })
  ) {
    redirect("/admin/pacientes?erro=restrito");
  }
  const latestCalc = plan.patient?.energyCalculations[0] || null;
  const substitutionGroups = rawGroups.map((g) => computeSubstitutionGroupPortionEstimate(g));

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
        patientSex={plan.patient?.profile?.biologicalSex ?? null}
        patientAgeYears={computeAgeYears(plan.patient?.dateOfBirth)}
        patientAllergies={plan.patient?.profile?.allergies ?? null}
        patientRestrictions={plan.patient?.profile?.restrictions ?? null}
        substitutionGroups={substitutionGroups}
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
