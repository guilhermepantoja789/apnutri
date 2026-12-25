import { notFound } from "next/navigation";
import { AdminShell } from "@/components/admin-shell";
import { prisma, formatWhen } from "@apnutri/db";
import { requireStaff } from "@/lib/session";
import { PatientChartClient } from "./ui";

export default async function PacientePage({ params }: { params: Promise<{ id: string }> }) {
  await requireStaff();
  const { id } = await params;
  const [user, templates] = await Promise.all([
    prisma.user.findUnique({
      where: { id },
      include: {
        profile: true,
        appointments: { include: { type: true }, orderBy: { start: "desc" }, take: 12 },
        anamnesis: { orderBy: { submittedAt: "desc" }, take: 3 },
        notes: { orderBy: { createdAt: "desc" }, take: 15 },
        measurements: { orderBy: { recordedAt: "desc" }, take: 20 },
        energyCalculations: { orderBy: { createdAt: "desc" }, take: 8 },
        goals: { orderBy: { createdAt: "desc" } },
        mealPlans: {
          where: { isTemplate: false },
          orderBy: [{ isActive: "desc" }, { updatedAt: "desc" }],
          include: {
            meals: { select: { _count: { select: { items: true } } } },
          },
          take: 40,
        },
        foodLogs: { include: { food: true }, orderBy: { loggedAt: "desc" }, take: 30 },
        followUps: { orderBy: { dueAt: "desc" }, take: 8 },
      },
    }),
    prisma.mealPlan.findMany({
      where: { isTemplate: true },
      include: { _count: { select: { meals: true } } },
      orderBy: { updatedAt: "desc" },
      take: 25,
    }),
  ]);

  if (!user) notFound();
  const answers = user.anamnesis[0]?.answers as Record<string, string> | undefined;
  const ageYears = user.dateOfBirth
    ? Math.max(18, Math.floor((Date.now() - user.dateOfBirth.getTime()) / (365.25 * 86400_000)))
    : 30;

  const chronoMeasures = [...user.measurements].reverse();
  const weightPts = chronoMeasures
    .filter((m) => m.weightKg != null)
    .map((m) => ({
      label: m.recordedAt.toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit" }),
      value: m.weightKg!,
    }));
  const fatPts = chronoMeasures
    .filter((m) => m.bodyFatPct != null)
    .map((m) => ({
      label: m.recordedAt.toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit" }),
      value: m.bodyFatPct!,
    }));
  const musclePts = chronoMeasures
    .filter((m) => (m.skeletalMuscleKg ?? m.leanMassKg) != null)
    .map((m) => ({
      label: m.recordedAt.toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit" }),
      value: (m.skeletalMuscleKg ?? m.leanMassKg)!,
    }));

  return (
    <AdminShell>
      <PatientChartClient
        data={{
          patient: {
            id: user.id,
            name: user.name,
            email: user.email,
            phone: user.phone,
            dateOfBirth: user.dateOfBirth ? user.dateOfBirth.toISOString().slice(0, 10) : null,
            ageYears,
            profile: user.profile
              ? {
                  biologicalSex: user.profile.biologicalSex,
                  activityLevel: user.profile.activityLevel,
                  occupation: user.profile.occupation,
                  region: user.profile.region,
                  allergies: user.profile.allergies,
                  restrictions: user.profile.restrictions,
                  adminNotes: user.profile.adminNotes,
                }
              : null,
          },
          mealPlans: user.mealPlans.map((p) => ({
            id: p.id,
            title: p.title,
            isActive: p.isActive,
            published: Boolean(p.publishedAt),
            publishedAt: p.publishedAt ? p.publishedAt.toISOString() : null,
            publishedAtLabel: p.publishedAt ? p.publishedAt.toLocaleDateString("pt-BR") : null,
            sentWhatsappAtLabel: p.sentWhatsappAt ? p.sentWhatsappAt.toLocaleDateString("pt-BR") : null,
            updatedAt: p.updatedAt.toISOString(),
            updatedAtLabel: p.updatedAt.toLocaleDateString("pt-BR"),
            mealsCount: p.meals.length,
            itemsCount: p.meals.reduce((acc, m) => acc + m._count.items, 0),
            targetKcal: p.targetKcal,
            targetProteinG: p.targetProteinG,
            targetCarbsG: p.targetCarbsG,
            targetFatG: p.targetFatG,
          })),
          templates: templates.map((t) => ({
            id: t.id,
            title: t.title,
            targetKcal: t.targetKcal,
            mealsCount: t._count.meals,
          })),
          energyCalculations: user.energyCalculations.map((c) => ({
            id: c.id,
            formula: c.formula,
            createdAtLabel: c.createdAt.toLocaleDateString("pt-BR"),
            bmrKcal: c.bmrKcal,
            tdeeKcal: c.tdeeKcal,
            targetKcal: c.targetKcal,
            proteinG: c.proteinG,
            carbsG: c.carbsG,
            fatG: c.fatG,
            waterMl: c.waterMl,
          })),
          measurements: user.measurements.map((m) => ({
            id: m.id,
            recordedAtLabel: m.recordedAt.toLocaleDateString("pt-BR"),
            source: m.source,
            protocol: m.protocol,
            deviceModel: m.deviceModel,
            weightKg: m.weightKg,
            heightCm: m.heightCm,
            bmi: m.bmi,
            bodyFatPct: m.bodyFatPct,
            fatMassKg: m.fatMassKg,
            leanMassKg: m.leanMassKg,
            skeletalMuscleKg: m.skeletalMuscleKg,
            totalBodyWaterL: m.totalBodyWaterL,
            visceralFatLevel: m.visceralFatLevel,
            boneMassKg: m.boneMassKg,
            bmrDeviceKcal: m.bmrDeviceKcal,
            phaseAngleDeg: m.phaseAngleDeg,
            resistanceOhm: m.resistanceOhm,
            reportFilePath: m.reportFilePath,
          })),
          charts: { weightPts, fatPts, musclePts },
          foodLogs: user.foodLogs.map((l) => ({
            id: l.id,
            name: l.food?.name || l.customLabel || "Item",
            imagePath: l.photoPath || l.food?.imagePath || null,
            category: l.food?.category || null,
            mealName: l.mealName,
            grams: l.grams,
            source: l.source,
            loggedAtLabel: l.loggedAt.toLocaleDateString("pt-BR"),
            energyKcal: l.energyKcal,
            proteinG: l.proteinG,
            carbsG: l.carbsG,
            fatG: l.fatG,
          })),
          anamnesisAnswers: answers ? Object.entries(answers) : [],
          goals: user.goals.map((g) => ({ id: g.id, title: g.title, target: g.target })),
          notes: user.notes.map((n) => ({
            id: n.id,
            body: n.body,
            createdAtLabel: n.createdAt.toLocaleString("pt-BR"),
          })),
          appointments: user.appointments.map((a) => ({
            id: a.id,
            when: formatWhen(a.start),
            typeName: a.type.name,
            status: a.status,
          })),
          followUps: user.followUps.map((f) => ({
            id: f.id,
            kind: f.kind,
            status: f.status,
            answersText: f.answers ? JSON.stringify(f.answers) : null,
          })),
        }}
      />
    </AdminShell>
  );
}
