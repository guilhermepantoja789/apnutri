"use server";

import {
  BiologicalSex,
  ChallengeKind,
  FeedPostKind,
  MeasurementSource,
  prisma,
} from "@apnutri/db";
import {
  calculateBmi,
  calculateBodyFat,
  calculateEnergyTargets,
  calculateWhr,
  calculateWhtr,
  type EnergyFormula,
  type SkinfoldProtocol,
} from "@apnutri/nutrition";
import { requireAdmin } from "@/lib/session";
import { revalidatePath } from "next/cache";
import { calendarQueue, waitlistQueue } from "@/lib/queue";
import { emitWebhookEvent } from "@/lib/webhooks";
import { redirect } from "next/navigation";
import { randomBytes } from "crypto";

async function admin() {
  return requireAdmin();
}

function numOrNull(v: FormDataEntryValue | null): number | null {
  if (v === null || v === "") return null;
  const n = Number(String(v).replace(",", "."));
  return Number.isFinite(n) ? n : null;
}

export async function saveAvailability(formData: FormData) {
  await admin();
  const weekday = Number(formData.get("weekday"));
  const startMin = Number(formData.get("startMin"));
  const endMin = Number(formData.get("endMin"));
  await prisma.availabilityRule.create({ data: { weekday, startMin, endMin } });
  revalidatePath("/admin/disponibilidade");
}

export async function deleteAvailability(formData: FormData) {
  await admin();
  await prisma.availabilityRule.delete({ where: { id: String(formData.get("id")) } });
  revalidatePath("/admin/disponibilidade");
}

export async function saveBlock(formData: FormData) {
  await admin();
  await prisma.blockedSlot.create({
    data: {
      start: new Date(String(formData.get("start"))),
      end: new Date(String(formData.get("end"))),
      reason: String(formData.get("reason") || "Bloqueio"),
      source: "manual",
    },
  });
  revalidatePath("/admin/disponibilidade");
}

export async function saveType(formData: FormData) {
  await admin();
  const id = String(formData.get("id") || "");
  const data = {
    name: String(formData.get("name")),
    slug: String(formData.get("slug")),
    description: String(formData.get("description") || ""),
    durationMin: Number(formData.get("durationMin")),
    bufferMin: Number(formData.get("bufferMin") || 10),
    priceCents: Math.round(Number(formData.get("price")) * 100),
    modality: String(formData.get("modality") || "PRESENTIAL") as "PRESENTIAL" | "ONLINE",
    active: formData.get("active") === "on",
  };
  if (id) await prisma.appointmentType.update({ where: { id }, data });
  else await prisma.appointmentType.create({ data });
  revalidatePath("/admin/tipos");
}

export async function updateAppointmentStatus(formData: FormData) {
  await admin();
  const id = String(formData.get("id"));
  const status = String(formData.get("status")) as "SCHEDULED" | "CONFIRMED" | "COMPLETED" | "CANCELLED" | "NO_SHOW";
  await prisma.appointment.update({ where: { id }, data: { status } });
  const appt = await prisma.appointment.findUnique({ where: { id } });
  if (status === "CANCELLED" && appt) {
    await waitlistQueue().add("offer", { typeId: appt.typeId }).catch(() => null);
    await emitWebhookEvent("appointment.cancelled", { appointmentId: id, patientId: appt.patientId });
  }
  if (status === "COMPLETED" && appt) {
    const questions = [
      { id: "peso", label: "Como está o peso desde a consulta?" },
      { id: "adesao", label: "Conseguiu seguir o plano? O que foi mais difícil?" },
      { id: "duvidas", label: "Ficou alguma dúvida?" },
    ];
    await prisma.followUp.createMany({
      data: [
        {
          patientId: appt.patientId,
          appointmentId: appt.id,
          dueAt: new Date(Date.now() + 86400000),
          kind: "D+1",
          title: "Como foi o primeiro dia?",
          questions,
        },
        {
          patientId: appt.patientId,
          appointmentId: appt.id,
          dueAt: new Date(Date.now() + 7 * 86400000),
          kind: "D+7",
          title: "Acompanhamento da semana",
          questions,
        },
      ],
    });
    await emitWebhookEvent("appointment.completed", { appointmentId: id, patientId: appt.patientId });
  }
  await calendarQueue().add("upsert", { appointmentId: id }).catch(() => null);
  revalidatePath("/admin/agenda");
}

export async function setPaymentStatus(formData: FormData) {
  await admin();
  const id = String(formData.get("id"));
  const paymentStatus = String(formData.get("paymentStatus")) as "PAID" | "REJECTED" | "WAIVED" | "PENDING";
  const appt = await prisma.appointment.update({
    where: { id },
    data: { paymentStatus },
  });
  if (paymentStatus === "PAID") {
    await emitWebhookEvent("payment.paid", { appointmentId: id, patientId: appt.patientId });
  }
  revalidatePath("/admin/agenda");
}

export async function saveSettingsSection(section: "branding" | "content" | "pix" | "marketing" | "lgpd", payload: unknown) {
  await admin();
  await prisma.siteSettings.update({
    where: { id: "default" },
    data: { [section]: payload as object },
  });
}

export async function saveJsonSettings(formData: FormData) {
  await admin();
  const section = String(formData.get("section")) as "branding" | "content" | "pix" | "marketing" | "lgpd";
  const raw = String(formData.get("json"));
  const payload = JSON.parse(raw);
  await prisma.siteSettings.update({ where: { id: "default" }, data: { [section]: payload } });
  revalidatePath("/admin/aparencia");
  revalidatePath("/admin/marketing");
  revalidatePath("/admin/pix");
}

export async function saveFlow(formData: FormData) {
  await admin();
  const id = String(formData.get("id"));
  const definition = JSON.parse(String(formData.get("definition")));
  await prisma.flow.update({
    where: { id },
    data: {
      name: String(formData.get("name")),
      active: formData.get("active") === "on",
      definition,
    },
  });
  revalidatePath("/admin/fluxos");
}

export async function saveAnamnesisForm(formData: FormData) {
  await admin();
  const questions = JSON.parse(String(formData.get("questions")));
  const id = String(formData.get("id") || "");
  const data = {
    title: String(formData.get("title")),
    description: String(formData.get("description") || ""),
    questions,
    active: true,
  };
  if (id) await prisma.anamnesisForm.update({ where: { id }, data });
  else await prisma.anamnesisForm.create({ data });
  revalidatePath("/admin/anamnese");
}

export async function saveNote(formData: FormData) {
  const session = await requireAdmin();
  const patientId = String(formData.get("patientId"));
  await prisma.clinicalNote.create({
    data: {
      patientId,
      authorId: session.user.id,
      body: String(formData.get("body")),
      private: true,
    },
  });
  revalidatePath(`/admin/pacientes/${patientId}`);
}

export async function saveMeasurement(formData: FormData) {
  await admin();
  const patientId = String(formData.get("patientId"));
  const user = await prisma.user.findUnique({ where: { id: patientId }, include: { profile: true } });

  const weightKg = numOrNull(formData.get("weightKg"));
  const heightCm = numOrNull(formData.get("heightCm"));
  const waistCm = numOrNull(formData.get("waistCm"));
  const hipCm = numOrNull(formData.get("hipCm"));

  const tricepsMm = numOrNull(formData.get("tricepsMm"));
  const bicepsMm = numOrNull(formData.get("bicepsMm"));
  const subscapularMm = numOrNull(formData.get("subscapularMm"));
  const suprailiacMm = numOrNull(formData.get("suprailiacMm"));
  const abdominalMm = numOrNull(formData.get("abdominalMm"));
  const thighMm = numOrNull(formData.get("thighMm"));
  const chestMm = numOrNull(formData.get("chestMm"));
  const midaxillaryMm = numOrNull(formData.get("midaxillaryMm"));
  const calfMm = numOrNull(formData.get("calfMm"));

  const protocolRaw = String(formData.get("protocol") || "");
  const sex = (user?.profile?.biologicalSex || String(formData.get("biologicalSex") || "FEMALE")) as BiologicalSex;
  const ageYears = user?.dateOfBirth
    ? Math.max(18, Math.floor((Date.now() - user.dateOfBirth.getTime()) / (365.25 * 86400_000)))
    : Number(formData.get("ageYears") || 30);

  let bodyFatPct = numOrNull(formData.get("bodyFatPct"));
  let fatMassKg = numOrNull(formData.get("fatMassKg"));
  let leanMassKg = numOrNull(formData.get("leanMassKg"));

  if (protocolRaw && weightKg && ["POLLOCK_3", "POLLOCK_7", "FAULKNER", "GUEDES", "PETROSKI"].includes(protocolRaw)) {
    try {
      const comp = calculateBodyFat({
        protocol: protocolRaw as SkinfoldProtocol,
        sex,
        ageYears,
        weightKg,
        heightCm: heightCm ?? undefined,
        tricepsMm: tricepsMm ?? undefined,
        bicepsMm: bicepsMm ?? undefined,
        subscapularMm: subscapularMm ?? undefined,
        suprailiacMm: suprailiacMm ?? undefined,
        abdominalMm: abdominalMm ?? undefined,
        thighMm: thighMm ?? undefined,
        chestMm: chestMm ?? undefined,
        midaxillaryMm: midaxillaryMm ?? undefined,
        calfMm: calfMm ?? undefined,
      });
      bodyFatPct = comp.bodyFatPct;
      fatMassKg = comp.fatMassKg;
      leanMassKg = comp.leanMassKg;
    } catch {
      /* fallback to manual fields if some fold was omitted */
    }
  } else if (weightKg && bodyFatPct && !fatMassKg) {
    fatMassKg = Math.round(weightKg * (bodyFatPct / 100) * 10) / 10;
    leanMassKg = Math.round((weightKg - fatMassKg) * 10) / 10;
  }

  const bmi = weightKg && heightCm ? calculateBmi(weightKg, heightCm, ageYears).bmi : numOrNull(formData.get("bmi"));
  const whr = waistCm && hipCm ? calculateWhr(waistCm, hipCm, sex).whr : numOrNull(formData.get("whr"));
  const whtr = waistCm && heightCm ? calculateWhtr(waistCm, heightCm).whtr : null;

  const sourceRaw = String(formData.get("source") || "MANUAL");
  const source = Object.values(MeasurementSource).includes(sourceRaw as MeasurementSource)
    ? (sourceRaw as MeasurementSource)
    : MeasurementSource.MANUAL;

  let segmentalData: object | undefined;
  const segJson = String(formData.get("segmentalData") || "").trim();
  if (segJson) {
    try {
      segmentalData = JSON.parse(segJson);
    } catch {
      /* ignore */
    }
  }

  const measurement = await prisma.measurement.create({
    data: {
      patientId,
      source,
      deviceModel: String(formData.get("deviceModel") || "") || null,
      protocol: protocolRaw || null,
      weightKg,
      heightCm,
      waistCm,
      hipCm,
      neckCm: numOrNull(formData.get("neckCm")),
      chestCm: numOrNull(formData.get("chestCm")),
      armRelaxedCm: numOrNull(formData.get("armRelaxedCm")),
      armFlexedCm: numOrNull(formData.get("armFlexedCm")),
      forearmCm: numOrNull(formData.get("forearmCm")),
      thighCm: numOrNull(formData.get("thighCm")),
      calfCm: numOrNull(formData.get("calfCm")),
      tricepsMm,
      bicepsMm,
      subscapularMm,
      suprailiacMm,
      abdominalMm,
      thighMm,
      chestMm,
      midaxillaryMm,
      calfMm,
      bodyFatPct,
      fatMassKg,
      leanMassKg,
      skeletalMuscleKg: numOrNull(formData.get("skeletalMuscleKg")),
      totalBodyWaterL: numOrNull(formData.get("totalBodyWaterL")),
      visceralFatLevel: numOrNull(formData.get("visceralFatLevel")),
      boneMassKg: numOrNull(formData.get("boneMassKg")),
      bmrDeviceKcal: numOrNull(formData.get("bmrDeviceKcal")),
      phaseAngleDeg: numOrNull(formData.get("phaseAngleDeg")),
      bmi,
      whr,
      whtr,
      segmentalData,
      reportFilePath: String(formData.get("reportFilePath") || "") || null,
      notes: String(formData.get("notes") || "") || null,
    },
  });

  await emitWebhookEvent("measurement.recorded", { patientId, measurementId: measurement.id, source });
  revalidatePath(`/admin/pacientes/${patientId}`);
}

export async function saveEnergyCalculation(formData: FormData) {
  await admin();
  const patientId = String(formData.get("patientId"));
  const formula = String(formData.get("formula") || "MIFFLIN_ST_JEOR") as EnergyFormula;
  const sex = String(formData.get("sex") || "FEMALE") as "MALE" | "FEMALE";
  const weightKg = Number(formData.get("weightKg"));
  const heightCm = Number(formData.get("heightCm"));
  const ageYears = Number(formData.get("ageYears") || 30);
  const leanMassKg = numOrNull(formData.get("leanMassKg")) ?? undefined;
  const activityFactor = Number(formData.get("activityFactor") || 1.55);
  const injuryFactor = Number(formData.get("injuryFactor") || 1);
  const goalDeltaKcal = Number(formData.get("goalDeltaKcal") || 0);
  const macroMode = String(formData.get("macroMode") || "g_per_kg") as "g_per_kg" | "percent";
  const proteinGPerKg = numOrNull(formData.get("proteinGPerKg")) ?? 1.8;
  const fatGPerKg = numOrNull(formData.get("fatGPerKg")) ?? 0.8;
  const proteinPct = numOrNull(formData.get("proteinPct")) ?? 25;
  const carbsPct = numOrNull(formData.get("carbsPct")) ?? 50;
  const fatPct = numOrNull(formData.get("fatPct")) ?? 25;
  const waterMlPerKg = numOrNull(formData.get("waterMlPerKg")) ?? 35;

  const res = calculateEnergyTargets({
    formula,
    sex,
    weightKg,
    heightCm,
    ageYears,
    leanMassKg,
    activityFactor,
    injuryFactor,
    goalDeltaKcal,
    macroMode,
    proteinGPerKg,
    fatGPerKg,
    proteinPct,
    carbsPct,
    fatPct,
    waterMlPerKg,
  });

  await prisma.energyCalculation.create({
    data: {
      patientId,
      formula: res.formula,
      activityFactor,
      injuryFactor,
      goalDeltaKcal: Math.round(goalDeltaKcal),
      bmrKcal: res.bmrKcal,
      tdeeKcal: res.tdeeKcal,
      targetKcal: res.targetKcal,
      proteinG: res.proteinG,
      carbsG: res.carbsG,
      fatG: res.fatG,
      fiberG: res.fiberG,
      waterMl: res.waterMl,
      notes: String(formData.get("notes") || "") || null,
    },
  });

  revalidatePath(`/admin/pacientes/${patientId}`);
}

export async function saveGoal(formData: FormData) {
  await admin();
  const patientId = String(formData.get("patientId"));
  await prisma.goal.create({
    data: {
      patientId,
      title: String(formData.get("title")),
      target: String(formData.get("target") || "") || null,
    },
  });
  revalidatePath(`/admin/pacientes/${patientId}`);
}

export async function saveMealPlan(formData: FormData) {
  await admin();
  const patientId = String(formData.get("patientId"));
  const published = formData.get("publish") === "on";
  const plan = await prisma.mealPlan.create({
    data: {
      patientId,
      title: String(formData.get("title")),
      bodyMd: String(formData.get("bodyMd") || "") || null,
      publishedAt: published ? new Date() : null,
    },
  });
  if (published) {
    await emitWebhookEvent("mealplan.published", { mealPlanId: plan.id, patientId, title: plan.title });
  }
  revalidatePath(`/admin/pacientes/${patientId}`);
}

export async function createStructuredMealPlan(formData: FormData) {
  await admin();
  const patientId = String(formData.get("patientId") || "") || null;
  const isTemplate = formData.get("isTemplate") === "true" || !patientId;
  const title = String(formData.get("title") || (isTemplate ? "Novo template de cardápio" : "Plano alimentar"));
  const templateId = String(formData.get("templateId") || "");
  const calculationId = String(formData.get("calculationId") || "") || null;

  const calc = calculationId ? await prisma.energyCalculation.findUnique({ where: { id: calculationId } }) : null;
  const sourceTemplate = templateId
    ? await prisma.mealPlan.findUnique({
        where: { id: templateId },
        include: {
          meals: {
            orderBy: { sortOrder: "asc" },
            include: { items: { orderBy: { sortOrder: "asc" }, include: { substitutions: true } } },
          },
        },
      })
    : null;

  const created = await prisma.mealPlan.create({
    data: {
      patientId,
      isTemplate,
      calculationId: calc?.id || null,
      title,
      notes: sourceTemplate?.notes || null,
      targetKcal: calc?.targetKcal ?? sourceTemplate?.targetKcal ?? 1900,
      targetProteinG: calc?.proteinG ?? sourceTemplate?.targetProteinG ?? 130,
      targetCarbsG: calc?.carbsG ?? sourceTemplate?.targetCarbsG ?? 210,
      targetFatG: calc?.fatG ?? sourceTemplate?.targetFatG ?? 55,
      targetFiberG: calc?.fiberG ?? sourceTemplate?.targetFiberG ?? 28,
      waterMl: calc?.waterMl ?? sourceTemplate?.waterMl ?? 2200,
      meals: sourceTemplate
        ? {
            create: sourceTemplate.meals.map((m) => ({
              name: m.name,
              time: m.time,
              notes: m.notes,
              sortOrder: m.sortOrder,
              items: {
                create: m.items.map((it) => ({
                  foodId: it.foodId,
                  measureId: it.measureId,
                  quantity: it.quantity,
                  grams: it.grams,
                  notes: it.notes,
                  sortOrder: it.sortOrder,
                  substitutions: {
                    create: it.substitutions.map((s) => ({
                      foodId: s.foodId,
                      measureId: s.measureId,
                      quantity: s.quantity,
                      grams: s.grams,
                    })),
                  },
                })),
              },
            })),
          }
        : {
            create: [
              { name: "Café da manhã", time: "07:30", sortOrder: 0 },
              { name: "Almoço", time: "12:30", sortOrder: 1 },
              { name: "Lanche da tarde", time: "16:30", sortOrder: 2 },
              { name: "Jantar", time: "20:00", sortOrder: 3 },
            ],
          },
    },
  });

  if (patientId) {
    redirect(`/admin/pacientes/${patientId}/planos/${created.id}`);
  }
  redirect(`/admin/templates/${created.id}`);
}

export async function savePlanAsTemplate(formData: FormData) {
  await admin();
  const sourceId = String(formData.get("sourceId"));
  const title = String(formData.get("title") || "Template salvo");
  const src = await prisma.mealPlan.findUnique({
    where: { id: sourceId },
    include: {
      meals: {
        orderBy: { sortOrder: "asc" },
        include: { items: { orderBy: { sortOrder: "asc" }, include: { substitutions: true } } },
      },
    },
  });
  if (!src) throw new Error("Plano não encontrado");

  await prisma.mealPlan.create({
    data: {
      patientId: null,
      isTemplate: true,
      title,
      notes: src.notes,
      targetKcal: src.targetKcal,
      targetProteinG: src.targetProteinG,
      targetCarbsG: src.targetCarbsG,
      targetFatG: src.targetFatG,
      targetFiberG: src.targetFiberG,
      waterMl: src.waterMl,
      meals: {
        create: src.meals.map((m) => ({
          name: m.name,
          time: m.time,
          notes: m.notes,
          sortOrder: m.sortOrder,
          items: {
            create: m.items.map((it) => ({
              foodId: it.foodId,
              measureId: it.measureId,
              quantity: it.quantity,
              grams: it.grams,
              notes: it.notes,
              sortOrder: it.sortOrder,
              substitutions: {
                create: it.substitutions.map((s) => ({
                  foodId: s.foodId,
                  measureId: s.measureId,
                  quantity: s.quantity,
                  grams: s.grams,
                })),
              },
            })),
          },
        })),
      },
    },
  });
  revalidatePath("/admin/templates");
}

export async function saveProfile(formData: FormData) {
  await admin();
  const userId = String(formData.get("patientId"));
  const sexRaw = String(formData.get("biologicalSex") || "");
  const biologicalSex = sexRaw === "MALE" || sexRaw === "FEMALE" ? (sexRaw as BiologicalSex) : null;
  const dobRaw = String(formData.get("dateOfBirth") || "");

  if (dobRaw) {
    const dt = new Date(dobRaw);
    if (!Number.isNaN(dt.getTime())) {
      await prisma.user.update({ where: { id: userId }, data: { dateOfBirth: dt } });
    }
  }

  await prisma.patientProfile.upsert({
    where: { userId },
    update: {
      biologicalSex,
      activityLevel: String(formData.get("activityLevel") || "moderate"),
      occupation: String(formData.get("occupation") || "") || null,
      allergies: String(formData.get("allergies") || "") || null,
      restrictions: String(formData.get("restrictions") || "") || null,
      adminNotes: String(formData.get("adminNotes") || "") || null,
    },
    create: {
      userId,
      biologicalSex,
      activityLevel: String(formData.get("activityLevel") || "moderate"),
      occupation: String(formData.get("occupation") || "") || null,
      allergies: String(formData.get("allergies") || "") || null,
      restrictions: String(formData.get("restrictions") || "") || null,
      adminNotes: String(formData.get("adminNotes") || "") || null,
    },
  });
  revalidatePath(`/admin/pacientes/${userId}`);
}

export async function saveFeedPost(formData: FormData) {
  const session = await admin();
  const id = String(formData.get("id") || "");
  const kind = String(formData.get("kind") || "TIP") as FeedPostKind;
  const data = {
    title: String(formData.get("title")),
    bodyMd: String(formData.get("bodyMd")),
    kind,
    videoUrl: String(formData.get("videoUrl") || "") || null,
    pinned: formData.get("pinned") === "on",
    published: formData.get("published") !== "off",
  };
  if (id) {
    await prisma.feedPost.update({ where: { id }, data });
  } else {
    await prisma.feedPost.create({ data: { ...data, authorId: session.user.id } });
  }
  revalidatePath("/admin/feed");
  revalidatePath("/conta/feed");
}

export async function deleteFeedPost(formData: FormData) {
  await admin();
  await prisma.feedPost.delete({ where: { id: String(formData.get("id")) } });
  revalidatePath("/admin/feed");
  revalidatePath("/conta/feed");
}

export async function toggleFeedCommentHidden(formData: FormData) {
  await admin();
  const id = String(formData.get("id"));
  const hidden = formData.get("hidden") === "true";
  await prisma.feedComment.update({ where: { id }, data: { hidden } });
  revalidatePath("/admin/feed");
  revalidatePath("/conta/feed");
}

export async function saveChallenge(formData: FormData) {
  await admin();
  const kind = String(formData.get("kind") || "HYDRATION") as ChallengeKind;
  const days = Math.max(1, Number(formData.get("durationDays") || 14));
  await prisma.challenge.create({
    data: {
      title: String(formData.get("title")),
      description: String(formData.get("description")),
      kind,
      targetValue: Number(formData.get("targetValue") || 7),
      unit: String(formData.get("unit") || "dias"),
      endDate: new Date(Date.now() + days * 86400_000),
      active: true,
    },
  });
  revalidatePath("/admin/comunidade");
  revalidatePath("/conta/comunidade");
}

export async function toggleCommunityPostHidden(formData: FormData) {
  await admin();
  const id = String(formData.get("id"));
  const hidden = formData.get("hidden") === "true";
  await prisma.communityPost.update({ where: { id }, data: { hidden } });
  revalidatePath("/admin/comunidade");
  revalidatePath("/conta/comunidade");
}

export async function saveWebhookEndpoint(formData: FormData) {
  await admin();
  const eventsRaw = String(formData.get("events") || "*");
  const events = eventsRaw
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
  await prisma.webhookEndpoint.create({
    data: {
      name: String(formData.get("name")),
      url: String(formData.get("url")),
      secret: String(formData.get("secret") || randomBytes(20).toString("hex")),
      events: events.length ? events : ["*"],
      active: true,
    },
  });
  revalidatePath("/admin/integracoes");
}

export async function deleteWebhookEndpoint(formData: FormData) {
  await admin();
  await prisma.webhookEndpoint.delete({ where: { id: String(formData.get("id")) } });
  revalidatePath("/admin/integracoes");
}

export async function go(path: string) {
  redirect(path);
}
