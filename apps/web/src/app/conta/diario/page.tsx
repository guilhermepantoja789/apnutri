import { PatientShell } from "@/components/patient-shell";
import { requirePatient } from "@/lib/session";
import {
  getActiveMealPlans,
  getPlanVariantDisplayName,
  getWeekdayInTimezone,
  selectActiveMealPlanForWeekday,
} from "@/lib/meal-plans";
import { getPlateAiQuotaStatus } from "@/lib/ai-plate-quota";
import { prisma } from "@apnutri/db";
import { summarizeMealPlan } from "@apnutri/nutrition";
import { toMealItemCalcInput } from "@/lib/equivalent-groups";
import { PatientDiaryClient, type DiaryPlanVariantTarget } from "./ui";

export default async function DiarioPage() {
  const session = await requirePatient();
  const [user, activePlans, aiQuota] = await Promise.all([
    prisma.user.findUnique({ where: { id: session.user.id }, select: { timezone: true } }),
    getActiveMealPlans(session.user.id),
    getPlateAiQuotaStatus(session.user.id).catch(() => null),
  ]);

  const todayWeekday = getWeekdayInTimezone(new Date(), user?.timezone);
  const defaultPlan = selectActiveMealPlanForWeekday(activePlans, todayWeekday);

  const planVariants: DiaryPlanVariantTarget[] = activePlans.map((p) => {
    const calcMeals = p.meals.map((m) => ({
      name: m.name,
      items: m.items.map((it) => toMealItemCalcInput(it)),
    }));
    const computed = p.meals.length > 0 ? summarizeMealPlan(calcMeals).total : null;
    return {
      id: p.id,
      label: getPlanVariantDisplayName(p),
      weekdays: p.weekdays,
      displayOrder: p.displayOrder,
      kcal: Math.round(p.targetKcal || computed?.energyKcal || 1900),
      proteinG: Math.round(p.targetProteinG || computed?.proteinG || 130),
      carbsG: Math.round(p.targetCarbsG || computed?.carbsG || 210),
      fatG: Math.round(p.targetFatG || computed?.fatG || 55),
      waterMl: p.waterMl || 2200,
    };
  });

  const defaultVariant = planVariants.find((v) => v.id === defaultPlan?.id) || planVariants[0] || null;

  return (
    <PatientShell>
      <div className="space-y-4">
        <div className="hidden md:block">
          <h1 className="font-heading text-4xl">Diário Alimentar & Água</h1>
          <p className="mt-1 text-sm text-[var(--muted)]">
            Registre refeições pela base TACO/IBGE, leia códigos de barras ou envie a foto do prato.
          </p>
        </div>
        <PatientDiaryClient
          hasAssignedMealPlan={activePlans.length > 0}
          initialAiQuota={aiQuota}
          planVariants={planVariants}
          defaultPlanId={defaultVariant?.id || null}
          targets={{
            kcal: defaultVariant?.kcal || 1900,
            proteinG: defaultVariant?.proteinG || 130,
            carbsG: defaultVariant?.carbsG || 210,
            fatG: defaultVariant?.fatG || 55,
            waterMl: defaultVariant?.waterMl || 2200,
          }}
        />
      </div>
    </PatientShell>
  );
}
