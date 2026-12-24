import { PatientShell } from "@/components/patient-shell";
import { requirePatient } from "@/lib/session";
import { activeMealPlanWhere } from "@/lib/meal-plans";
import { getPlateAiQuotaStatus } from "@/lib/ai-plate-quota";
import { prisma } from "@apnutri/db";
import { PatientDiaryClient } from "./ui";

export default async function DiarioPage() {
  const session = await requirePatient();
  const [plan, aiQuota] = await Promise.all([
    prisma.mealPlan.findFirst({
      where: activeMealPlanWhere(session.user.id),
      orderBy: [{ publishedAt: "desc" }, { updatedAt: "desc" }],
      select: { targetKcal: true, targetProteinG: true, targetCarbsG: true, targetFatG: true, waterMl: true },
    }),
    getPlateAiQuotaStatus(session.user.id).catch(() => null),
  ]);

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
          hasAssignedMealPlan={Boolean(plan)}
          initialAiQuota={aiQuota}
          targets={{
            kcal: plan?.targetKcal || 1900,
            proteinG: plan?.targetProteinG || 130,
            carbsG: plan?.targetCarbsG || 210,
            fatG: plan?.targetFatG || 55,
            waterMl: plan?.waterMl || 2200,
          }}
        />
      </div>
    </PatientShell>
  );
}
