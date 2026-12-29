import { notFound, redirect } from "next/navigation";
import { AdminShell } from "@/components/admin-shell";
import {
  computeGoalStreak,
  getLocalDateParts,
  prisma,
  formatWhen,
  shiftYmd,
  summarizeBehavioralDiary,
} from "@apnutri/db";
import { requireClinicalAccess } from "@/lib/session";
import { canClinicalUserAccessPatient } from "@/lib/rbac";
import { getSettings } from "@/lib/settings";
import { ensureLabBiomarkersSeeded, normalizeOrderItems } from "@/lib/lab-exams";
import {
  ensurePrescriptionTemplatesSeeded,
  normalizeComposition,
  normalizeTemplateItems,
} from "@/lib/prescriptions";
import {
  computeAnamnesisScoreSummary,
  parseStoredScoreSummary,
} from "@/lib/questionnaires";
import { PatientChartClient } from "./ui";

export default async function PacientePage({ params }: { params: Promise<{ id: string }> }) {
  const staffSession = await requireClinicalAccess();
  const { id } = await params;
  const [settings] = await Promise.all([
    getSettings(),
    ensureLabBiomarkersSeeded(),
    ensurePrescriptionTemplatesSeeded(),
  ]);
  const [user, templates, labBiomarkers, prescriptionTemplates, vitrineItems] = await Promise.all([
    prisma.user.findUnique({
      where: { id },
      include: {
        profile: true,
        appointments: { include: { type: true }, orderBy: { start: "desc" }, take: 12 },
        anamnesis: {
          orderBy: { submittedAt: "desc" },
          take: 30,
          include: {
            form: {
              select: {
                id: true,
                title: true,
                templateKey: true,
                scoringConfig: true,
              },
            },
          },
        },
        notes: { orderBy: { createdAt: "desc" }, take: 15 },
        measurements: { orderBy: { recordedAt: "desc" }, take: 20 },
        energyCalculations: { orderBy: { createdAt: "desc" }, take: 8 },
        goals: {
          orderBy: { createdAt: "desc" },
          include: {
            checkIns: {
              where: { completed: true },
              select: { date: true },
              orderBy: { date: "desc" },
              take: 180,
            },
          },
        },
        reminders: { orderBy: [{ active: "desc" }, { createdAt: "desc" }] },
        mealPlans: {
          where: { isTemplate: false },
          orderBy: [{ isActive: "desc" }, { displayOrder: "asc" }, { updatedAt: "desc" }],
          include: {
            meals: { select: { _count: { select: { items: true } } } },
          },
          take: 40,
        },
        foodLogs: { include: { food: true }, orderBy: { loggedAt: "desc" }, take: 30 },
        followUps: { orderBy: { dueAt: "desc" }, take: 8 },
        labExamRecords: {
          orderBy: [{ collectedAt: "desc" }, { createdAt: "desc" }],
          take: 60,
          include: {
            results: {
              include: { biomarker: true },
              orderBy: { biomarker: { sortOrder: "asc" } },
            },
          },
        },
        labExamOrders: {
          orderBy: [{ issuedAt: "desc" }, { createdAt: "desc" }],
          take: 40,
        },
        prescriptions: {
          orderBy: [{ isActive: "desc" }, { issuedAt: "desc" }, { createdAt: "desc" }],
          take: 40,
          include: {
            items: {
              orderBy: { sortOrder: "asc" },
            },
          },
        },
      },
    }),
    prisma.mealPlan.findMany({
      where: { isTemplate: true },
      include: { _count: { select: { meals: true } } },
      orderBy: { updatedAt: "desc" },
      take: 25,
    }),
    prisma.labBiomarker.findMany({
      where: { active: true },
      orderBy: [{ sortOrder: "asc" }, { name: "asc" }],
    }),
    prisma.prescriptionTemplate.findMany({
      where: { active: true },
      orderBy: [{ clinicalGoal: "asc" }, { title: "asc" }],
      take: 100,
    }),
    prisma.recommendationItem.findMany({
      where: { published: true, archived: false },
      select: {
        id: true,
        title: true,
        brand: true,
        category: true,
        dosageNote: true,
        timingLabel: true,
        cautionNote: true,
      },
      orderBy: [{ featured: "desc" }, { title: "asc" }],
      take: 80,
    }),
  ]);

  if (!user) notFound();
  if (
    !canClinicalUserAccessPatient({
      actorId: staffSession.user.id,
      actorRole: staffSession.role,
      primaryNutritionistId: user.profile?.primaryNutritionistId ?? null,
      sharePatientsAcrossClinic: Boolean(settings.integrations.sharePatientsAcrossClinic),
    })
  ) {
    redirect("/admin/pacientes?erro=restrito");
  }
  const latestCustomAnamnesis = user.anamnesis.find((a) => !a.form?.templateKey) || user.anamnesis[0];
  const answers = latestCustomAnamnesis?.answers as Record<string, string> | undefined;
  const questionnaireResponses = user.anamnesis.map((r) => {
    const rawAnswers =
      r.answers && typeof r.answers === "object" && !Array.isArray(r.answers)
        ? Object.fromEntries(
            Object.entries(r.answers as Record<string, unknown>).map(([k, v]) => [
              k,
              v === undefined || v === null ? "" : String(v),
            ]),
          )
        : {};
    const scoreSummary =
      parseStoredScoreSummary(r.scoreSummary) ??
      computeAnamnesisScoreSummary(r.form, rawAnswers);

    return {
      id: r.id,
      formId: r.formId,
      formTitle: r.form?.title || "Questionário",
      templateKey: r.form?.templateKey || null,
      submittedAt: r.submittedAt.toISOString(),
      submittedAtLabel: r.submittedAt.toLocaleDateString("pt-BR"),
      answers: rawAnswers,
      scoreSummary,
    };
  });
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

  const todayYmd = getLocalDateParts(new Date(), user.timezone).ymd;
  const last7Ymds = Array.from({ length: 7 }, (_, idx) => shiftYmd(todayYmd, -(6 - idx)));
  const behavioralSummary = summarizeBehavioralDiary(user.foodLogs);

  return (
    <AdminShell>
      <PatientChartClient
        data={{
          patient: {
            id: user.id,
            name: user.name,
            email: user.email,
            phone: user.phone,
            timezone: user.timezone || "America/Sao_Paulo",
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
            variantLabel: p.variantLabel,
            weekdays: p.weekdays,
            displayOrder: p.displayOrder,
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
            hungerBefore: l.hungerBefore,
            satietyAfter: l.satietyAfter,
            mood: l.mood,
            symptoms: l.symptoms,
            adherence: l.adherence,
          })),
          behavioralSummary,
          anamnesisAnswers: answers ? Object.entries(answers) : [],
          questionnaireResponses,
          goals: user.goals.map((g) => {
            const completedSet = new Set(g.checkIns.map((c) => c.date));
            const streak = computeGoalStreak([...completedSet], todayYmd);
            return {
              id: g.id,
              title: g.title,
              target: g.target,
              status: g.status,
              frequency: g.frequency,
              icon: g.icon,
              streak,
              last7Days: last7Ymds.map((ymd) => ({ ymd, completed: completedSet.has(ymd) })),
            };
          }),
          reminders: user.reminders.map((r) => ({
            id: r.id,
            patientId: r.patientId,
            kind: r.kind,
            label: r.label,
            times: r.times,
            intervalMin: r.intervalMin,
            windowStart: r.windowStart,
            windowEnd: r.windowEnd,
            quietStart: r.quietStart,
            quietEnd: r.quietEnd,
            active: r.active,
            lastSentAt: r.lastSentAt ? r.lastSentAt.toISOString() : null,
          })),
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
          staffName: staffSession.user.name || "Nutricionista",
          labBiomarkers: labBiomarkers.map((b) => ({
            id: b.id,
            slug: b.slug,
            name: b.name,
            acronym: b.acronym,
            unit: b.unit,
            category: b.category,
            refMinMale: b.refMinMale,
            refMaxMale: b.refMaxMale,
            refMinFemale: b.refMinFemale,
            refMaxFemale: b.refMaxFemale,
            optMinMale: b.optMinMale,
            optMaxMale: b.optMaxMale,
            optMinFemale: b.optMinFemale,
            optMaxFemale: b.optMaxFemale,
            sortOrder: b.sortOrder,
          })),
          labExamRecords: user.labExamRecords.map((rec) => ({
            id: rec.id,
            collectedAt: rec.collectedAt.toISOString(),
            collectedAtLabel: rec.collectedAt.toLocaleDateString("pt-BR"),
            labName: rec.labName,
            attachmentPath: rec.attachmentPath,
            notes: rec.notes,
            releasedToPatient: rec.releasedToPatient,
            uploadedByPatient: rec.uploadedByPatient,
            reviewedAt: rec.reviewedAt ? rec.reviewedAt.toISOString() : null,
            results: rec.results.map((r) => ({
              id: r.id,
              biomarkerId: r.biomarkerId,
              value: r.value,
              unit: r.unit,
              status: r.status,
              note: r.note,
              biomarker: {
                id: r.biomarker.id,
                slug: r.biomarker.slug,
                name: r.biomarker.name,
                acronym: r.biomarker.acronym,
                unit: r.biomarker.unit,
                category: r.biomarker.category,
                refMinMale: r.biomarker.refMinMale,
                refMaxMale: r.biomarker.refMaxMale,
                refMinFemale: r.biomarker.refMinFemale,
                refMaxFemale: r.biomarker.refMaxFemale,
                optMinMale: r.biomarker.optMinMale,
                optMaxMale: r.biomarker.optMaxMale,
                optMinFemale: r.biomarker.optMinFemale,
                optMaxFemale: r.biomarker.optMaxFemale,
                sortOrder: r.biomarker.sortOrder,
              },
            })),
          })),
          labExamOrders: user.labExamOrders.map((o) => ({
            id: o.id,
            title: o.title,
            presetKey: o.presetKey,
            clinicalIndication: o.clinicalIndication,
            items: normalizeOrderItems(o.itemsJson),
            professionalName: o.professionalName,
            professionalCrn: o.professionalCrn,
            issuedAt: o.issuedAt.toISOString(),
            issuedAtLabel: o.issuedAt.toLocaleDateString("pt-BR"),
            sentWhatsappAtLabel: o.sentWhatsappAt ? o.sentWhatsappAt.toLocaleDateString("pt-BR") : null,
          })),
          prescriptions: user.prescriptions.map((rx) => ({
            id: rx.id,
            patientId: rx.patientId,
            appointmentId: rx.appointmentId,
            title: rx.title,
            validityDays: rx.validityDays,
            validUntil: rx.validUntil ? rx.validUntil.toISOString() : null,
            validUntilLabel: rx.validUntil ? rx.validUntil.toLocaleDateString("pt-BR") : null,
            durationLabel: rx.durationLabel,
            generalNotes: rx.generalNotes,
            professionalName: rx.professionalName,
            professionalCrn: rx.professionalCrn,
            isActive: rx.isActive,
            issuedAt: rx.issuedAt.toISOString(),
            issuedAtLabel: rx.issuedAt.toLocaleDateString("pt-BR"),
            sentWhatsappAtLabel: rx.sentWhatsappAt ? rx.sentWhatsappAt.toLocaleDateString("pt-BR") : null,
            items: rx.items.map((item) => ({
              id: item.id,
              type: item.type,
              name: item.name,
              composition: normalizeComposition(item.compositionJson),
              dose: item.dose,
              posology: item.posology,
              timingLabel: item.timingLabel,
              route: item.route,
              quantityLabel: item.quantityLabel,
              duration: item.duration,
              suggestedBrand: item.suggestedBrand,
              recommendationItemId: item.recommendationItemId,
              notes: item.notes,
              sortOrder: item.sortOrder,
            })),
          })),
          prescriptionTemplates: prescriptionTemplates.map((t) => ({
            id: t.id,
            slug: t.slug,
            title: t.title,
            clinicalGoal: t.clinicalGoal,
            description: t.description,
            generalNotes: t.generalNotes,
            items: normalizeTemplateItems(t.itemsJson),
            active: t.active,
            isSystem: t.isSystem,
          })),
          vitrineItems,
        }}
      />
    </AdminShell>
  );
}
