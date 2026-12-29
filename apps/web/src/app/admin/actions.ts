"use server";

import {
  AppointmentStatus,
  assertSafeUrl,
  BiologicalSex,
  ChallengeKind,
  encryptSecret,
  FeedPostKind,
  isSlotAvailable,
  isSlotBlockingStatus,
  listActiveProfessionals,
  MeasurementSource,
  PaymentStatus,
  Prisma,
  prisma,
  Role,
} from "@apnutri/db";
import { hash } from "bcryptjs";
import {
  calculateBiaComposition,
  calculateBmi,
  calculateBodyFat,
  calculateEnergyTargets,
  calculateWhr,
  calculateWhtr,
  isClinicalQuestionnaireKey,
  isValidImpedanceOhm,
  normalizeBrazilRegion,
  type EnergyFormula,
  type SkinfoldProtocol,
} from "@apnutri/nutrition";
import { buildImportFormPayload, normalizeFormQuestions } from "@/lib/questionnaires";
import { requireAdmin, requireClinicalAccess, requireReceptionAccess } from "@/lib/session";
import { canClinicalUserAccessPatient, isSecretaryRole } from "@/lib/rbac";
import { revalidatePath } from "next/cache";
import { calendarQueue, waitlistQueue } from "@/lib/queue";
import { emitWebhookEvent } from "@/lib/webhooks";
import { sendPushToUser } from "@/lib/push";
import { redirect } from "next/navigation";
import { randomBytes } from "crypto";
import { sanitizePixEmvText, timeStringToMinutes } from "@/lib/admin-labels";
import type { ActionState } from "@/components/admin/form-controls";
import { getSettings } from "@/lib/settings";
import { invalidateSettingsCache } from "@/lib/cache";
import { clampDailyLimit } from "@/lib/ai-plate-quota";
import { deleteUploadFile } from "@/lib/uploads";
import { mergeClinicalListField } from "@/lib/consultation-audio";
import {
  DEFAULT_PRIVACY_PATH,
  DEFAULT_TERMS_PATH,
  isValidOptionalEmail,
  normalizePublicLegalUrl,
} from "@/lib/legal";

async function admin() {
  return requireAdmin();
}

async function staff() {
  return requireClinicalAccess();
}

async function reception() {
  return requireReceptionAccess();
}

async function recordBackofficeAudit(params: {
  actorId: string;
  actorRole: string;
  action: string;
  entity: string;
  entityId: string;
  meta?: Record<string, unknown>;
}) {
  await prisma.auditLog
    .create({
      data: {
        userId: params.actorId,
        actorRole: params.actorRole,
        action: params.action,
        entity: params.entity,
        entityId: params.entityId,
        meta: (params.meta ?? {}) as object,
      },
    })
    .catch(() => null);
}

async function resolveTargetNutritionistId(
  session: { user: { id: string }; role: "ADMIN" | "NUTRITIONIST" | "SECRETARY" },
  requestedId: string | null | undefined,
): Promise<string | null> {
  if (session.role === "NUTRITIONIST") {
    return session.user.id;
  }
  const trimmed = (requestedId || "").trim();
  const activeProfessionals = await listActiveProfessionals();
  if (trimmed) {
    const found = activeProfessionals.find((p) => p.id === trimmed);
    if (found) return found.id;
  }
  if (session.role === "ADMIN") {
    const selfFound = activeProfessionals.find((p) => p.id === session.user.id);
    if (selfFound) return selfFound.id;
  }
  return activeProfessionals[0]?.id ?? null;
}

async function assertClinicalPatientAccess(
  session: { user: { id: string }; role: "ADMIN" | "NUTRITIONIST" },
  patientId: string,
) {
  if (session.role === "ADMIN") return;
  const [profile, settings] = await Promise.all([
    prisma.patientProfile.findUnique({
      where: { userId: patientId },
      select: { primaryNutritionistId: true },
    }),
    getSettings(),
  ]);
  const allowed = canClinicalUserAccessPatient({
    actorId: session.user.id,
    actorRole: session.role,
    primaryNutritionistId: profile?.primaryNutritionistId ?? null,
    sharePatientsAcrossClinic: Boolean(settings.integrations.sharePatientsAcrossClinic),
  });
  if (!allowed) {
    throw new Error("Sem permissão clínica para acessar este paciente.");
  }
}

function numOrNull(v: FormDataEntryValue | null): number | null {
  if (v === null || v === "") return null;
  const n = Number(String(v).replace(",", "."));
  return Number.isFinite(n) ? n : null;
}

export async function saveAvailability(formData: FormData) {
  const session = await reception();
  const weekday = Number(formData.get("weekday"));
  const startTimeRaw = String(formData.get("startTime") || "");
  const endTimeRaw = String(formData.get("endTime") || "");
  const startMin = startTimeRaw ? timeStringToMinutes(startTimeRaw) : Number(formData.get("startMin"));
  const endMin = endTimeRaw ? timeStringToMinutes(endTimeRaw) : Number(formData.get("endMin"));

  if (
    !Number.isInteger(weekday) ||
    weekday < 0 ||
    weekday > 6 ||
    startMin === null ||
    endMin === null ||
    !Number.isFinite(startMin) ||
    !Number.isFinite(endMin) ||
    endMin <= startMin
  ) {
    return;
  }

  const nutritionistId = await resolveTargetNutritionistId(
    session,
    String(formData.get("nutritionistId") || ""),
  );

  const created = await prisma.availabilityRule.create({
    data: { weekday, startMin, endMin, nutritionistId },
  });

  if (isSecretaryRole(session.role)) {
    await recordBackofficeAudit({
      actorId: session.user.id,
      actorRole: session.role,
      action: "reception.availability.created",
      entity: "AvailabilityRule",
      entityId: created.id,
      meta: { nutritionistId, weekday, startMin, endMin },
    });
  }

  revalidatePath("/admin/disponibilidade");
  revalidatePath("/admin/setup");
}

export async function deleteAvailability(formData: FormData) {
  const session = await reception();
  const id = String(formData.get("id") || "");
  if (!id) return;
  const existing = await prisma.availabilityRule.findUnique({ where: { id } });
  if (!existing) return;
  if (session.role === "NUTRITIONIST" && existing.nutritionistId && existing.nutritionistId !== session.user.id) {
    return;
  }
  await prisma.availabilityRule.delete({ where: { id } });
  if (isSecretaryRole(session.role)) {
    await recordBackofficeAudit({
      actorId: session.user.id,
      actorRole: session.role,
      action: "reception.availability.deleted",
      entity: "AvailabilityRule",
      entityId: id,
      meta: { nutritionistId: existing.nutritionistId },
    });
  }
  revalidatePath("/admin/disponibilidade");
  revalidatePath("/admin/setup");
}

export async function saveBlock(formData: FormData) {
  const session = await reception();
  const start = new Date(String(formData.get("start")));
  const end = new Date(String(formData.get("end")));
  if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime()) || end <= start) return;

  const nutritionistId = await resolveTargetNutritionistId(
    session,
    String(formData.get("nutritionistId") || ""),
  );

  const created = await prisma.blockedSlot.create({
    data: {
      start,
      end,
      nutritionistId,
      reason: String(formData.get("reason") || "Bloqueio"),
      source: "manual",
    },
  });

  if (isSecretaryRole(session.role)) {
    await recordBackofficeAudit({
      actorId: session.user.id,
      actorRole: session.role,
      action: "reception.block.created",
      entity: "BlockedSlot",
      entityId: created.id,
      meta: { nutritionistId, start: start.toISOString(), end: end.toISOString() },
    });
  }
  revalidatePath("/admin/disponibilidade");
}

export async function deleteBlock(formData: FormData) {
  const session = await reception();
  const id = String(formData.get("id") || "");
  if (!id) return;
  const existing = await prisma.blockedSlot.findUnique({ where: { id } });
  if (!existing) return;
  if (session.role === "NUTRITIONIST" && existing.nutritionistId && existing.nutritionistId !== session.user.id) {
    return;
  }
  await prisma.blockedSlot.delete({ where: { id } });
  if (isSecretaryRole(session.role)) {
    await recordBackofficeAudit({
      actorId: session.user.id,
      actorRole: session.role,
      action: "reception.block.deleted",
      entity: "BlockedSlot",
      entityId: id,
      meta: { nutritionistId: existing.nutritionistId },
    });
  }
  revalidatePath("/admin/disponibilidade");
}

export async function updateWaitlistStatus(formData: FormData) {
  const session = await reception();
  const id = String(formData.get("id") || "");
  const status = String(formData.get("status") || "") as "ACTIVE" | "OFFERED" | "BOOKED" | "EXPIRED" | "CANCELLED";
  if (!id || !["ACTIVE", "OFFERED", "BOOKED", "EXPIRED", "CANCELLED"].includes(status)) return;
  await prisma.waitlistEntry.update({ where: { id }, data: { status } });
  if (isSecretaryRole(session.role)) {
    await recordBackofficeAudit({
      actorId: session.user.id,
      actorRole: session.role,
      action: "reception.waitlist.status_updated",
      entity: "WaitlistEntry",
      entityId: id,
      meta: { status },
    });
  }
  revalidatePath("/admin/espera");
  revalidatePath("/admin");
}

export async function createReceptionAppointment(formData: FormData) {
  const session = await reception();
  const patientId = String(formData.get("patientId") || "").trim();
  const typeId = String(formData.get("typeId") || "").trim();
  const startRaw = String(formData.get("start") || "").trim();
  const requestedNutritionistId = String(formData.get("nutritionistId") || "").trim();
  const notes = String(formData.get("notes") || "").trim().slice(0, 500) || null;
  const statusRaw = String(formData.get("status") || "SCHEDULED").trim();
  const status = (["REQUESTED", "SCHEDULED", "CONFIRMED"].includes(statusRaw)
    ? statusRaw
    : "SCHEDULED") as AppointmentStatus;

  if (!patientId || !typeId || !startRaw) {
    redirect("/admin/agenda?erro=campos");
  }

  const start = new Date(startRaw);
  if (Number.isNaN(start.getTime())) {
    redirect("/admin/agenda?erro=data");
  }

  const [patient, type, nutritionistId] = await Promise.all([
    prisma.user.findFirst({ where: { id: patientId, role: "PATIENT", deletedAt: null }, select: { id: true } }),
    prisma.appointmentType.findUnique({ where: { id: typeId } }),
    resolveTargetNutritionistId(session, requestedNutritionistId),
  ]);
  if (!patient || !type) {
    redirect("/admin/agenda?erro=campos");
  }

  const end = new Date(start.getTime() + type.durationMin * 60_000);
  if (isSlotBlockingStatus(status)) {
    const available = await isSlotAvailable({ start, end, nutritionistId });
    if (!available) {
      redirect("/admin/agenda?erro=ocupado");
    }
  }

  const created = await prisma.appointment.create({
    data: {
      patientId,
      nutritionistId,
      typeId,
      start,
      end,
      status,
      paymentStatus: type.priceCents > 0 ? PaymentStatus.PENDING : PaymentStatus.WAIVED,
      confirmationStatus: status === AppointmentStatus.CONFIRMED ? "confirmed" : "pending",
      notes,
    },
  });

  if (isSlotBlockingStatus(status)) {
    await calendarQueue().add("upsert", { appointmentId: created.id }).catch(() => null);
  }
  await recordBackofficeAudit({
    actorId: session.user.id,
    actorRole: session.role,
    action: isSecretaryRole(session.role)
      ? "reception.appointment.created"
      : "staff.appointment.created",
    entity: "Appointment",
    entityId: created.id,
    meta: { patientId, nutritionistId, typeId, start: start.toISOString(), status },
  });

  revalidatePath("/admin/agenda");
  revalidatePath("/admin");
  revalidatePath("/conta/consultas");
  revalidatePath("/conta");
}

export async function rescheduleReceptionAppointment(formData: FormData) {
  const session = await reception();
  const id = String(formData.get("id") || "").trim();
  const startRaw = String(formData.get("start") || "").trim();
  const requestedNutritionistId = String(formData.get("nutritionistId") || "").trim();

  if (!id || !startRaw) return;
  const start = new Date(startRaw);
  if (Number.isNaN(start.getTime())) {
    redirect("/admin/agenda?erro=data");
  }

  const appt = await prisma.appointment.findUnique({
    where: { id },
    include: { type: true },
  });
  if (!appt) return;

  const nutritionistId = requestedNutritionistId
    ? await resolveTargetNutritionistId(session, requestedNutritionistId)
    : appt.nutritionistId;
  const end = new Date(start.getTime() + appt.type.durationMin * 60_000);

  if (isSlotBlockingStatus(appt.status)) {
    const available = await isSlotAvailable({
      start,
      end,
      excludeAppointmentId: appt.id,
      nutritionistId,
    });
    if (!available) {
      redirect("/admin/agenda?erro=ocupado");
    }
  }

  await prisma.appointment.update({
    where: { id: appt.id },
    data: {
      start,
      end,
      nutritionistId,
    },
  });

  if (isSlotBlockingStatus(appt.status) || appt.googleEventId) {
    await calendarQueue().add("upsert", { appointmentId: appt.id }).catch(() => null);
  }

  await recordBackofficeAudit({
    actorId: session.user.id,
    actorRole: session.role,
    action: isSecretaryRole(session.role)
      ? "reception.appointment.rescheduled"
      : "staff.appointment.rescheduled",
    entity: "Appointment",
    entityId: appt.id,
    meta: {
      previousStart: appt.start.toISOString(),
      nextStart: start.toISOString(),
      previousNutritionistId: appt.nutritionistId,
      nextNutritionistId: nutritionistId,
    },
  });

  revalidatePath("/admin/agenda");
  revalidatePath("/admin");
  revalidatePath("/conta/consultas");
  revalidatePath("/conta");
}

export async function createBasicPatientByReception(
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const session = await reception();
  const name = String(formData.get("name") || "").trim();
  const email = String(formData.get("email") || "").trim().toLowerCase();
  const phoneRaw = String(formData.get("phone") || "").trim();
  const phone = phoneRaw.length > 0 ? phoneRaw : null;
  const requestedNutritionistId = String(formData.get("primaryNutritionistId") || "").trim();

  if (name.length < 2) {
    return { ok: false, message: "Informe o nome completo do paciente (mínimo 2 caracteres)." };
  }
  if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return { ok: false, message: "Informe um e-mail válido." };
  }

  const existingEmail = await prisma.user.findUnique({ where: { email }, select: { id: true } });
  if (existingEmail) {
    return { ok: false, message: "Já existe um paciente cadastrado com este e-mail." };
  }
  if (phone) {
    const existingPhone = await prisma.user.findUnique({ where: { phone }, select: { id: true } });
    if (existingPhone) {
      return { ok: false, message: "Já existe um paciente cadastrado com este telefone." };
    }
  }

  const primaryNutritionistId = await resolveTargetNutritionistId(session, requestedNutritionistId);
  const userId = randomBytes(16).toString("hex");
  const accountId = randomBytes(16).toString("hex");
  const tempPasswordHash = await hash(randomBytes(24).toString("hex"), 12);

  await prisma.user.create({
    data: {
      id: userId,
      name,
      email,
      phone,
      role: Role.PATIENT,
      emailVerified: false,
      lgpdConsentAt: null,
      accounts: {
        create: {
          id: accountId,
          accountId: userId,
          providerId: "credential",
          issuer: "local:credential",
          password: tempPasswordHash,
        },
      },
      profile: {
        create: {
          primaryNutritionistId,
        },
      },
    },
  });

  await recordBackofficeAudit({
    actorId: session.user.id,
    actorRole: session.role,
    action: isSecretaryRole(session.role)
      ? "reception.patient.created"
      : "staff.patient.created",
    entity: "User",
    entityId: userId,
    meta: { email, phone, primaryNutritionistId },
  });

  revalidatePath("/admin/pacientes");
  revalidatePath("/admin/agenda");
  revalidatePath("/admin");
  return { ok: true, message: `Paciente ${name} cadastrado com sucesso.` };
}

export async function updateBasicPatientByReception(formData: FormData) {
  const session = await reception();
  const patientId = String(formData.get("patientId") || "").trim();
  const name = String(formData.get("name") || "").trim();
  const email = String(formData.get("email") || "").trim().toLowerCase();
  const phoneRaw = String(formData.get("phone") || "").trim();
  const phone = phoneRaw.length > 0 ? phoneRaw : null;
  const primaryNutritionistRaw = String(formData.get("primaryNutritionistId") || "").trim();

  if (!patientId || name.length < 2 || !email) return;

  const existing = await prisma.user.findFirst({
    where: { id: patientId, role: "PATIENT", deletedAt: null },
    include: { profile: { select: { primaryNutritionistId: true } } },
  });
  if (!existing) return;

  const dupEmail = await prisma.user.findFirst({
    where: { email, NOT: { id: patientId } },
    select: { id: true },
  });
  if (dupEmail) return;

  if (phone) {
    const dupPhone = await prisma.user.findFirst({
      where: { phone, NOT: { id: patientId } },
      select: { id: true },
    });
    if (dupPhone) return;
  }

  let nextPrimaryNutritionistId: string | null | undefined = undefined;
  if (formData.has("primaryNutritionistId")) {
    if (!primaryNutritionistRaw) {
      nextPrimaryNutritionistId = null;
    } else {
      const activeProfessionals = await listActiveProfessionals();
      const matched = activeProfessionals.find((p) => p.id === primaryNutritionistRaw);
      if (matched) nextPrimaryNutritionistId = matched.id;
    }
  }

  await prisma.user.update({
    where: { id: patientId },
    data: { name, email, phone },
  });

  const previousPrimaryNutritionistId = existing.profile?.primaryNutritionistId ?? null;
  const reassignedNutritionist =
    nextPrimaryNutritionistId !== undefined &&
    nextPrimaryNutritionistId !== previousPrimaryNutritionistId;

  if (nextPrimaryNutritionistId !== undefined) {
    await prisma.patientProfile.upsert({
      where: { userId: patientId },
      update: { primaryNutritionistId: nextPrimaryNutritionistId },
      create: { userId: patientId, primaryNutritionistId: nextPrimaryNutritionistId },
    });
  }

  if (reassignedNutritionist) {
    await recordBackofficeAudit({
      actorId: session.user.id,
      actorRole: session.role,
      action: "patient.primary_nutritionist.reassigned",
      entity: "PatientProfile",
      entityId: patientId,
      meta: {
        fromNutritionistId: previousPrimaryNutritionistId,
        toNutritionistId: nextPrimaryNutritionistId,
      },
    });
  }

  if (isSecretaryRole(session.role)) {
    await recordBackofficeAudit({
      actorId: session.user.id,
      actorRole: session.role,
      action: "reception.patient.basic_updated",
      entity: "User",
      entityId: patientId,
      meta: { email, phone, primaryNutritionistId: nextPrimaryNutritionistId ?? previousPrimaryNutritionistId },
    });
  }

  revalidatePath("/admin/pacientes");
  revalidatePath(`/admin/pacientes/${patientId}`);
  revalidatePath("/admin/agenda");
}

export async function saveType(formData: FormData) {
  await staff();
  const id = String(formData.get("id") || "");
  const colorRaw = String(formData.get("color") || "").trim();
  const data = {
    name: String(formData.get("name")),
    slug: String(formData.get("slug")),
    description: String(formData.get("description") || ""),
    durationMin: Number(formData.get("durationMin")),
    bufferMin: Number(formData.get("bufferMin") || 10),
    priceCents: Math.round(Number(formData.get("price")) * 100),
    modality: String(formData.get("modality") || "PRESENTIAL") as "PRESENTIAL" | "ONLINE",
    ...(colorRaw ? { color: colorRaw } : {}),
    active: formData.get("active") === "on",
  };
  if (id) await prisma.appointmentType.update({ where: { id }, data });
  else await prisma.appointmentType.create({ data });
  revalidatePath("/admin/tipos");
  revalidatePath("/admin/setup");
}

export async function updateAppointmentStatus(formData: FormData) {
  const session = await reception();
  const id = String(formData.get("id"));
  const status = String(formData.get("status")) as
    | "REQUESTED"
    | "SCHEDULED"
    | "CONFIRMED"
    | "COMPLETED"
    | "CANCELLED"
    | "NO_SHOW";
  const appt = await prisma.appointment.findUnique({ where: { id } });
  if (!appt) return;

  const wasBlocking = isSlotBlockingStatus(appt.status);
  const willBlock = isSlotBlockingStatus(status as AppointmentStatus);

  if (willBlock && !wasBlocking) {
    const available = await isSlotAvailable({
      start: appt.start,
      end: appt.end,
      excludeAppointmentId: appt.id,
      nutritionistId: appt.nutritionistId,
    });
    if (!available) {
      redirect("/admin/agenda?erro=ocupado");
    }
  }

  await prisma.appointment.update({
    where: { id },
    data: {
      status: status as AppointmentStatus,
      ...(status === "CONFIRMED" ? { confirmationStatus: "confirmed" } : {}),
      ...(status === "REQUESTED" ? { confirmationStatus: "pending" } : {}),
    },
  });

  if (isSecretaryRole(session.role)) {
    await recordBackofficeAudit({
      actorId: session.user.id,
      actorRole: session.role,
      action: "reception.appointment.status_updated",
      entity: "Appointment",
      entityId: id,
      meta: { from: appt.status, to: status, patientId: appt.patientId },
    });
  }

  if (status === "CANCELLED" || (wasBlocking && status === "REQUESTED")) {
    if (wasBlocking) {
      await waitlistQueue()
        .add("offer", { typeId: appt.typeId, nutritionistId: appt.nutritionistId })
        .catch(() => null);
    }
    if (status === "CANCELLED") {
      await emitWebhookEvent("appointment.cancelled", { appointmentId: id, patientId: appt.patientId });
    }
  }
  if (status === "COMPLETED") {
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
  if (willBlock || wasBlocking || appt.googleEventId) {
    await calendarQueue().add("upsert", { appointmentId: id }).catch(() => null);
  }
  revalidatePath("/admin/agenda");
  revalidatePath("/admin");
  revalidatePath("/conta/consultas");
  revalidatePath("/conta");
}

export async function setPaymentStatus(formData: FormData) {
  const session = await reception();
  const id = String(formData.get("id"));
  const paymentStatus = String(formData.get("paymentStatus")) as
    | "PAID"
    | "REJECTED"
    | "WAIVED"
    | "PENDING"
    | "SUBMITTED";
  const appt = await prisma.appointment.findUnique({ where: { id } });
  if (!appt) return;

  const wasBlocking = isSlotBlockingStatus(appt.status);

  if (paymentStatus === "PAID") {
    if (!wasBlocking) {
      const available = await isSlotAvailable({
        start: appt.start,
        end: appt.end,
        excludeAppointmentId: appt.id,
        nutritionistId: appt.nutritionistId,
      });
      if (!available) {
        redirect("/admin/agenda?erro=ocupado");
      }
    }
    await prisma.appointment.update({
      where: { id },
      data: {
        paymentStatus: PaymentStatus.PAID,
        status: AppointmentStatus.CONFIRMED,
        confirmationStatus: "confirmed",
      },
    });
    await calendarQueue().add("upsert", { appointmentId: id }).catch(() => null);
    await emitWebhookEvent("payment.paid", { appointmentId: id, patientId: appt.patientId });
    await sendPushToUser(
      appt.patientId,
      "Pagamento confirmado!",
      "Seu comprovante Pix foi aprovado e sua consulta está confirmada.",
      "/conta/consultas",
    ).catch(() => null);
  } else if (paymentStatus === "REJECTED") {
    const releaseSlot = appt.status === AppointmentStatus.SCHEDULED;
    await prisma.appointment.update({
      where: { id },
      data: {
        paymentStatus: PaymentStatus.REJECTED,
        ...(releaseSlot
          ? { status: AppointmentStatus.REQUESTED, confirmationStatus: "pending" }
          : {}),
      },
    });
    if (releaseSlot || appt.googleEventId) {
      await calendarQueue().add("upsert", { appointmentId: id }).catch(() => null);
    }
    if (releaseSlot) {
      await waitlistQueue()
        .add("offer", { typeId: appt.typeId, nutritionistId: appt.nutritionistId })
        .catch(() => null);
    }
    await sendPushToUser(
      appt.patientId,
      "Comprovante Pix recusado",
      "Não foi possível aprovar seu comprovante. Envie um novo comprovante ou escolha outro horário.",
      `/conta/pagamentos?id=${appt.id}`,
    ).catch(() => null);
  } else {
    await prisma.appointment.update({
      where: { id },
      data: { paymentStatus: paymentStatus as PaymentStatus },
    });
  }

  if (isSecretaryRole(session.role)) {
    await recordBackofficeAudit({
      actorId: session.user.id,
      actorRole: session.role,
      action: "reception.payment.status_updated",
      entity: "Appointment",
      entityId: id,
      meta: { from: appt.paymentStatus, to: paymentStatus, patientId: appt.patientId },
    });
  }

  revalidatePath("/admin/agenda");
  revalidatePath("/admin");
  revalidatePath("/conta/pagamentos");
  revalidatePath("/conta/consultas");
  revalidatePath("/conta");
}

async function ensureSiteSettingsRow() {
  const current = await getSettings();
  await prisma.siteSettings.upsert({
    where: { id: "default" },
    update: {},
    create: {
      id: "default",
      branding: current.branding as object,
      content: current.content as object,
      pix: current.pix as object,
      marketing: current.marketing as object,
      lgpd: current.lgpd as object,
      integrations: current.integrations as object,
    },
  });
}

export async function saveSettingsSection(section: "branding" | "content" | "pix" | "marketing" | "lgpd", payload: unknown) {
  await admin();
  await ensureSiteSettingsRow();
  await prisma.siteSettings.update({
    where: { id: "default" },
    data: { [section]: payload as object },
  });
  await invalidateSettingsCache();
}

export async function saveAiPlateDailyLimit(formData: FormData) {
  await admin();
  await ensureSiteSettingsRow();
  const limit = clampDailyLimit(formData.get("aiPlateDailyLimit"));
  const current = await getSettings();
  await prisma.siteSettings.update({
    where: { id: "default" },
    data: {
      integrations: {
        ...current.integrations,
        aiPlateDailyLimit: limit,
      },
    },
  });
  await invalidateSettingsCache();
  revalidatePath("/admin/integracoes");
  revalidatePath("/conta/diario");
}

const ALLOWED_JSON_SECTIONS = new Set(["branding", "content", "pix", "marketing", "lgpd"]);
const GTM_ID_RE = /^GTM-[A-Z0-9]{4,16}$/;
const GA4_ID_RE = /^G-[A-Z0-9]{6,16}$/;
const ADS_ID_RE = /^AW-\d{6,16}$/;
const META_PIXEL_RE = /^\d{8,20}$/;

export async function saveJsonSettings(formData: FormData) {
  await admin();
  await ensureSiteSettingsRow();
  const section = String(formData.get("section")) as "branding" | "content" | "pix" | "marketing" | "lgpd";
  if (!ALLOWED_JSON_SECTIONS.has(section)) {
    throw new Error("Seção de configuração inválida.");
  }
  const raw = String(formData.get("json"));
  if (raw.length > 50_000) throw new Error("JSON excede o limite permitido.");
  const payload = JSON.parse(raw);
  if (!payload || typeof payload !== "object" || Array.isArray(payload)) {
    throw new Error("JSON de configuração inválido.");
  }
  await prisma.siteSettings.update({ where: { id: "default" }, data: { [section]: payload } });
  await invalidateSettingsCache();
  revalidatePath("/admin/aparencia");
  revalidatePath("/admin/marketing");
  revalidatePath("/admin/pix");
  revalidatePath("/admin/setup");
}

export async function savePixSettings(_prev: ActionState, formData: FormData): Promise<ActionState> {
  await admin();
  const enabled = formData.get("enabled") === "on";
  const key = String(formData.get("key") || "").trim();
  const keyType = String(formData.get("keyType") || "aleatoria").trim();
  const merchantName = sanitizePixEmvText(String(formData.get("merchantName") || "APNUTRI"), 25) || "APNUTRI";
  const merchantCity = sanitizePixEmvText(String(formData.get("merchantCity") || "SAO PAULO"), 15) || "SAO PAULO";

  if (enabled && !key) {
    return { ok: false, message: "Informe a chave Pix antes de ativar o recebimento via Pix." };
  }

  await saveSettingsSection("pix", {
    key,
    keyType,
    merchantName,
    merchantCity,
    enabled,
  });

  revalidatePath("/admin/pix");
  revalidatePath("/admin/setup");
  return { ok: true, message: "Configurações de Pix salvas com sucesso." };
}

export async function saveBrandingSettings(_prev: ActionState, formData: FormData): Promise<ActionState> {
  await admin();
  const current = await getSettings();
  const clinicName = String(formData.get("clinicName") || "").trim();
  if (!clinicName) return { ok: false, message: "O nome da clínica é obrigatório." };

  const payload = {
    ...current.branding,
    clinicName,
    tagline: String(formData.get("tagline") || "").trim(),
    primaryColor: String(formData.get("primaryColor") || current.branding.primaryColor).trim(),
    accentColor: String(formData.get("accentColor") || current.branding.accentColor).trim(),
    bgColor: String(formData.get("bgColor") || current.branding.bgColor).trim(),
    surfaceColor: String(formData.get("surfaceColor") || current.branding.surfaceColor).trim(),
    textColor: String(formData.get("textColor") || current.branding.textColor).trim(),
    mutedColor: String(formData.get("mutedColor") || current.branding.mutedColor).trim(),
    logoUrl: String(formData.get("logoUrl") || "").trim(),
    heroImageUrl: String(formData.get("heroImageUrl") || "").trim(),
  };

  await saveSettingsSection("branding", payload);
  revalidatePath("/admin/aparencia");
  revalidatePath("/admin/setup");
  revalidatePath("/admin");
  revalidatePath("/conta");
  revalidatePath("/entrar");
  revalidatePath("/cadastro");
  revalidatePath("/manifest.webmanifest");
  revalidatePath("/");
  return { ok: true, message: "Identidade visual, logo e ícones do PWA atualizados." };
}

export async function saveContentSettings(_prev: ActionState, formData: FormData): Promise<ActionState> {
  await admin();
  const current = await getSettings();

  let services = current.content.services || [];
  let faq = current.content.faq || [];

  const servicesJson = formData.get("servicesJson");
  if (typeof servicesJson === "string") {
    try {
      const parsed = JSON.parse(servicesJson);
      if (Array.isArray(parsed)) {
        services = parsed
          .map((s) => ({ title: String(s?.title || "").trim(), description: String(s?.description || "").trim() }))
          .filter((s) => s.title.length > 0);
      }
    } catch {
      return { ok: false, message: "Erro ao ler a lista de serviços." };
    }
  }

  const faqJson = formData.get("faqJson");
  if (typeof faqJson === "string") {
    try {
      const parsed = JSON.parse(faqJson);
      if (Array.isArray(parsed)) {
        faq = parsed
          .map((item) => ({ q: String(item?.q || "").trim(), a: String(item?.a || "").trim() }))
          .filter((item) => item.q.length > 0);
      }
    } catch {
      return { ok: false, message: "Erro ao ler a lista de perguntas frequentes (FAQ)." };
    }
  }

  const payload = {
    ...current.content,
    heroTitle: String(formData.get("heroTitle") ?? current.content.heroTitle).trim(),
    heroSubtitle: String(formData.get("heroSubtitle") ?? current.content.heroSubtitle).trim(),
    about: String(formData.get("about") ?? current.content.about).trim(),
    address: String(formData.get("address") ?? current.content.address).trim(),
    city: String(formData.get("city") ?? current.content.city).trim(),
    instagram: String(formData.get("instagram") ?? current.content.instagram).trim(),
    whatsappDisplay: String(formData.get("whatsappDisplay") ?? current.content.whatsappDisplay).trim(),
    whatsappMessage: String(formData.get("whatsappMessage") ?? current.content.whatsappMessage ?? "").trim(),
    floatingWhatsapp: formData.has("floatingWhatsappPresent")
      ? formData.get("floatingWhatsapp") === "on"
      : current.content.floatingWhatsapp,
    services,
    faq,
  };

  await saveSettingsSection("content", payload);
  revalidatePath("/admin/aparencia");
  revalidatePath("/admin/setup");
  revalidatePath("/");
  return { ok: true, message: "Conteúdo do site salvo com sucesso." };
}

export async function saveMarketingAndLgpdSettings(_prev: ActionState, formData: FormData): Promise<ActionState> {
  await admin();
  const marketing = {
    gtmId: String(formData.get("gtmId") || "").trim(),
    ga4Id: String(formData.get("ga4Id") || "").trim(),
    metaPixelId: String(formData.get("metaPixelId") || "").trim(),
    googleAdsId: String(formData.get("googleAdsId") || "").trim(),
    googleAdsScheduleLabel: String(formData.get("googleAdsScheduleLabel") || "").trim().slice(0, 64),
    googleAdsSignupLabel: String(formData.get("googleAdsSignupLabel") || "").trim().slice(0, 64),
    googleAdsPurchaseLabel: String(formData.get("googleAdsPurchaseLabel") || "").trim().slice(0, 64),
  };

  if (marketing.gtmId && !GTM_ID_RE.test(marketing.gtmId)) {
    return { ok: false, message: "GTM ID inválido (formato esperado: GTM-XXXXXXX)." };
  }
  if (marketing.ga4Id && !GA4_ID_RE.test(marketing.ga4Id)) {
    return { ok: false, message: "GA4 ID inválido (formato esperado: G-XXXXXXXXXX)." };
  }
  if (marketing.metaPixelId && !META_PIXEL_RE.test(marketing.metaPixelId)) {
    return { ok: false, message: "Meta Pixel ID inválido (informe apenas dígitos)." };
  }
  if (marketing.googleAdsId && !ADS_ID_RE.test(marketing.googleAdsId)) {
    return { ok: false, message: "Google Ads ID inválido (formato esperado: AW-123456789)." };
  }

  const rawPrivacyUrl = String(formData.get("privacyUrl") || "").trim();
  const rawTermsUrl = String(formData.get("termsUrl") || "").trim();
  const contactEmail = String(formData.get("contactEmail") || "").trim();

  const privacyCheck = normalizePublicLegalUrl(rawPrivacyUrl, DEFAULT_PRIVACY_PATH);
  if (!privacyCheck.valid) {
    return {
      ok: false,
      message: "URL da Política de Privacidade inválida. Use um caminho interno (ex.: /privacidade) ou uma URL https:// válida.",
    };
  }

  const termsCheck = normalizePublicLegalUrl(rawTermsUrl, DEFAULT_TERMS_PATH);
  if (!termsCheck.valid) {
    return {
      ok: false,
      message: "URL dos Termos de Uso inválida. Use um caminho interno (ex.: /termos) ou uma URL https:// válida.",
    };
  }

  if (!isValidOptionalEmail(contactEmail)) {
    return {
      ok: false,
      message: "Informe um e-mail de contato LGPD válido (ou deixe em branco).",
    };
  }

  const lgpd = {
    privacyUrl: privacyCheck.href,
    termsUrl: termsCheck.href,
    consentText: String(formData.get("consentText") || "").trim(),
    controllerName: String(formData.get("controllerName") || "").trim(),
    controllerDocument: String(formData.get("controllerDocument") || "").trim(),
    contactEmail,
    privacyCustomText: String(formData.get("privacyCustomText") || "").trim(),
    termsCustomText: String(formData.get("termsCustomText") || "").trim(),
    policyUpdatedAt: new Date().toISOString().slice(0, 10),
  };

  await ensureSiteSettingsRow();
  await prisma.siteSettings.update({
    where: { id: "default" },
    data: { marketing, lgpd },
  });
  await invalidateSettingsCache();

  revalidatePath("/admin/marketing");
  revalidatePath("/admin/calendario");
  revalidatePath("/admin/setup");
  revalidatePath("/privacidade");
  revalidatePath("/termos");
  revalidatePath("/cadastro");
  revalidatePath("/entrar");
  revalidatePath("/conta/dados");
  revalidatePath("/");
  return { ok: true, message: "Tags de marketing, Política de Privacidade e Termos salvos com sucesso." };
}

export async function saveAnamnesisStructured(_prev: ActionState, formData: FormData): Promise<ActionState> {
  await staff();
  const id = String(formData.get("id") || "");
  const title = String(formData.get("title") || "").trim();
  const description = String(formData.get("description") || "").trim();
  const questionsRaw = String(formData.get("questionsJson") || "[]");
  const shareScorePresent = formData.has("shareScoreWithPatientPresent");
  const shareScoreWithPatient = formData.get("shareScoreWithPatient") === "on";
  const activePresent = formData.has("activePresent");
  const active = activePresent ? formData.get("active") === "on" : true;

  if (!title) return { ok: false, message: "Informe um título para o formulário de anamnese." };

  let questions: ReturnType<typeof normalizeFormQuestions> = [];
  try {
    const parsed = JSON.parse(questionsRaw);
    if (!Array.isArray(parsed)) throw new Error("invalid");
    questions = normalizeFormQuestions(parsed);
  } catch {
    return { ok: false, message: "Formato inválido na lista de perguntas." };
  }

  if (questions.length === 0) {
    return { ok: false, message: "Adicione pelo menos uma pergunta antes de salvar." };
  }

  const data = {
    title,
    description,
    questions: questions as unknown as Prisma.InputJsonValue,
    active,
    ...(shareScorePresent ? { shareScoreWithPatient } : {}),
  };
  if (id) await prisma.anamnesisForm.update({ where: { id }, data });
  else await prisma.anamnesisForm.create({ data });

  revalidatePath("/admin/anamnese");
  revalidatePath("/admin/setup");
  revalidatePath("/conta/anamnese");
  return { ok: true, message: `Formulário salvo com ${questions.length} pergunta(s).` };
}

export async function importClinicalQuestionnaireAction(formData: FormData) {
  await staff();
  const templateKey = String(formData.get("templateKey") || "").trim();
  if (!isClinicalQuestionnaireKey(templateKey)) {
    redirect("/admin/anamnese");
  }
  const payload = buildImportFormPayload(templateKey);
  const created = await prisma.anamnesisForm.create({
    data: {
      title: payload.title,
      description: payload.description,
      questions: payload.questions as unknown as Prisma.InputJsonValue,
      templateKey: payload.templateKey,
      scoringConfig: payload.scoringConfig as unknown as Prisma.InputJsonValue,
      shareScoreWithPatient: payload.shareScoreWithPatient,
      active: true,
    },
    select: { id: true },
  });
  revalidatePath("/admin/anamnese");
  revalidatePath("/conta/anamnese");
  redirect(`/admin/anamnese?form=${created.id}&imported=${templateKey}`);
}

export async function toggleAnamnesisShareScoreAction(formData: FormData) {
  await staff();
  const id = String(formData.get("id") || "").trim();
  const next = formData.get("shareScoreWithPatient") === "true";
  if (!id) return;
  await prisma.anamnesisForm.update({
    where: { id },
    data: { shareScoreWithPatient: next },
  });
  revalidatePath("/admin/anamnese");
  revalidatePath("/conta/anamnese");
}

export async function toggleAnamnesisActiveAction(formData: FormData) {
  await staff();
  const id = String(formData.get("id") || "").trim();
  const next = formData.get("active") === "true";
  if (!id) return;
  await prisma.anamnesisForm.update({
    where: { id },
    data: { active: next },
  });
  revalidatePath("/admin/anamnese");
  revalidatePath("/conta/anamnese");
}

export async function saveFlowStructured(_prev: ActionState, formData: FormData): Promise<ActionState> {
  await admin();
  const id = String(formData.get("id") || "");
  const name = String(formData.get("name") || "").trim();
  const active = formData.get("active") === "on";
  const raw = String(formData.get("definition") || "");

  if (!name) return { ok: false, message: "Informe o nome do fluxo." };

  let definition: object;
  try {
    definition = JSON.parse(raw);
  } catch (err) {
    return {
      ok: false,
      message: `JSON inválido na definição do fluxo: ${err instanceof Error ? err.message : "verifique a sintaxe"}`,
    };
  }

  await prisma.flow.update({
    where: { id },
    data: { name, active, definition },
  });

  revalidatePath("/admin/fluxos");
  revalidatePath(`/admin/fluxos/${id}`);
  revalidatePath("/admin/setup");
  return { ok: true, message: "Fluxo atualizado com sucesso." };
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
  await staff();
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
  const session = await staff();
  const patientId = String(formData.get("patientId"));
  const body = String(formData.get("body") || "").trim();
  const rawAppointmentId = String(formData.get("appointmentId") || "").trim();
  if (!patientId || !body) return;
  await assertClinicalPatientAccess(session, patientId);

  let appointmentId: string | null = null;
  if (rawAppointmentId) {
    const appt = await prisma.appointment.findFirst({
      where: { id: rawAppointmentId, patientId },
      select: { id: true },
    });
    if (appt) appointmentId = appt.id;
  }

  await prisma.clinicalNote.create({
    data: {
      patientId,
      authorId: session.user.id,
      appointmentId,
      body,
      private: true,
    },
  });
  revalidatePath(`/admin/pacientes/${patientId}`);
}

export async function saveStructuredClinicalNoteAction(input: {
  patientId: string;
  body: string;
  appointmentId?: string | null;
}): Promise<{
  ok: boolean;
  note?: { id: string; body: string; createdAtLabel: string };
  error?: string;
}> {
  const session = await staff();
  const patientId = String(input.patientId || "").trim();
  const body = String(input.body || "").trim();
  const rawAppointmentId = String(input.appointmentId || "").trim();

  if (!patientId) return { ok: false, error: "Paciente inválido." };
  if (!body) return { ok: false, error: "O texto da nota clínica não pode ficar vazio." };
  try {
    await assertClinicalPatientAccess(session, patientId);
  } catch {
    return { ok: false, error: "Sem permissão clínica para este paciente." };
  }
  if (body.length > 50_000) {
    return { ok: false, error: "A nota clínica excede o tamanho máximo permitido." };
  }

  const patient = await prisma.user.findUnique({
    where: { id: patientId },
    select: { id: true, deletedAt: true },
  });
  if (!patient || patient.deletedAt) {
    return { ok: false, error: "Paciente não encontrado." };
  }

  let appointmentId: string | null = null;
  if (rawAppointmentId) {
    const appt = await prisma.appointment.findFirst({
      where: { id: rawAppointmentId, patientId },
      select: { id: true },
    });
    if (!appt) {
      return { ok: false, error: "A consulta selecionada não pertence a este paciente." };
    }
    appointmentId = appt.id;
  }

  const created = await prisma.clinicalNote.create({
    data: {
      patientId,
      authorId: session.user.id,
      appointmentId,
      body,
      private: true,
    },
  });

  revalidatePath(`/admin/pacientes/${patientId}`);
  return {
    ok: true,
    note: {
      id: created.id,
      body: created.body,
      createdAtLabel: created.createdAt.toLocaleString("pt-BR"),
    },
  };
}

export async function mergePatientClinicalAlertsAction(input: {
  patientId: string;
  suggestedAllergies?: string[];
  suggestedRestrictions?: string[];
}): Promise<{
  ok: boolean;
  allergies?: string | null;
  restrictions?: string | null;
  error?: string;
}> {
  const session = await staff();
  const patientId = String(input.patientId || "").trim();
  if (!patientId) return { ok: false, error: "Paciente inválido." };
  try {
    await assertClinicalPatientAccess(session, patientId);
  } catch {
    return { ok: false, error: "Sem permissão clínica para este paciente." };
  }

  const allergiesToAdd = (input.suggestedAllergies || []).map((s) => s.trim()).filter(Boolean);
  const restrictionsToAdd = (input.suggestedRestrictions || []).map((s) => s.trim()).filter(Boolean);
  if (allergiesToAdd.length === 0 && restrictionsToAdd.length === 0) {
    return { ok: false, error: "Nenhuma sugestão de alergia ou restrição para aplicar." };
  }

  const patient = await prisma.user.findUnique({
    where: { id: patientId },
    include: { profile: true },
  });
  if (!patient || patient.deletedAt) {
    return { ok: false, error: "Paciente não encontrado." };
  }

  const mergedAllergies =
    allergiesToAdd.length > 0
      ? mergeClinicalListField(patient.profile?.allergies, allergiesToAdd)
      : patient.profile?.allergies || null;
  const mergedRestrictions =
    restrictionsToAdd.length > 0
      ? mergeClinicalListField(patient.profile?.restrictions, restrictionsToAdd)
      : patient.profile?.restrictions || null;

  await prisma.patientProfile.upsert({
    where: { userId: patientId },
    update: {
      allergies: mergedAllergies || null,
      restrictions: mergedRestrictions || null,
    },
    create: {
      userId: patientId,
      allergies: mergedAllergies || null,
      restrictions: mergedRestrictions || null,
    },
  });

  await prisma.auditLog
    .create({
      data: {
        userId: session.user.id,
        actorRole: session.role,
        action: "clinical.profile_alerts_merged",
        entity: "PatientProfile",
        entityId: patientId,
        meta: {
          addedAllergiesCount: allergiesToAdd.length,
          addedRestrictionsCount: restrictionsToAdd.length,
        },
      },
    })
    .catch(() => null);

  revalidatePath(`/admin/pacientes/${patientId}`);
  return {
    ok: true,
    allergies: mergedAllergies || null,
    restrictions: mergedRestrictions || null,
  };
}

export async function saveMeasurement(formData: FormData) {
  const session = await staff();
  const patientId = String(formData.get("patientId"));
  await assertClinicalPatientAccess(session, patientId);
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
  let skeletalMuscleKg = numOrNull(formData.get("skeletalMuscleKg"));
  let totalBodyWaterL = numOrNull(formData.get("totalBodyWaterL"));
  let visceralFatLevel = numOrNull(formData.get("visceralFatLevel"));
  let boneMassKg = numOrNull(formData.get("boneMassKg"));
  let bmrDeviceKcal = numOrNull(formData.get("bmrDeviceKcal"));
  const resistanceOhm = numOrNull(formData.get("resistanceOhm"));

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
  } else if (weightKg && heightCm && bodyFatPct == null && isValidImpedanceOhm(resistanceOhm)) {
    try {
      const bia = calculateBiaComposition({
        weightKg,
        heightCm,
        ageYears,
        sex,
        impedanceOhm: resistanceOhm,
      });
      bodyFatPct = bia.bodyFatPct ?? null;
      fatMassKg = fatMassKg ?? bia.fatMassKg ?? null;
      leanMassKg = leanMassKg ?? bia.leanMassKg ?? null;
      skeletalMuscleKg = skeletalMuscleKg ?? bia.skeletalMuscleKg ?? null;
      totalBodyWaterL = totalBodyWaterL ?? bia.totalBodyWaterL ?? null;
      visceralFatLevel = visceralFatLevel ?? bia.visceralFatLevel ?? null;
      boneMassKg = boneMassKg ?? bia.boneMassKg ?? null;
      bmrDeviceKcal = bmrDeviceKcal ?? bia.bmrDeviceKcal ?? null;
    } catch {
      /* ignore out-of-range values */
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
      skeletalMuscleKg,
      totalBodyWaterL,
      visceralFatLevel,
      boneMassKg,
      bmrDeviceKcal,
      phaseAngleDeg: numOrNull(formData.get("phaseAngleDeg")),
      resistanceOhm,
      reactanceOhm: numOrNull(formData.get("reactanceOhm")),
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
  const session = await staff();
  const patientId = String(formData.get("patientId"));
  await assertClinicalPatientAccess(session, patientId);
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
  const session = await staff();
  const patientId = String(formData.get("patientId"));
  const title = String(formData.get("title") || "").trim();
  if (!patientId || !title) return;
  await assertClinicalPatientAccess(session, patientId);
  const rawFreq = String(formData.get("frequency") || "daily").trim();
  const frequency = ["daily", "weekly", "custom"].includes(rawFreq) ? rawFreq : "daily";
  const icon = String(formData.get("icon") || "").trim().slice(0, 16) || null;
  await prisma.goal.create({
    data: {
      patientId,
      title,
      target: String(formData.get("target") || "").trim() || null,
      frequency,
      icon,
    },
  });
  revalidatePath(`/admin/pacientes/${patientId}`);
  revalidatePath("/conta");
  revalidatePath("/conta/evolucao");
}

export async function saveMealPlan(formData: FormData) {
  const session = await staff();
  const patientId = String(formData.get("patientId"));
  await assertClinicalPatientAccess(session, patientId);
  const published = formData.get("publish") === "on";
  const variantLabel = String(formData.get("variantLabel") || "").trim().slice(0, 60) || null;
  const weekdaysRaw = formData.getAll("weekdays").map((v) => Number(v));
  const weekdays = [...new Set(weekdaysRaw.filter((n) => Number.isInteger(n) && n >= 0 && n <= 6))].sort(
    (a, b) => a - b,
  );
  const plan = await prisma.mealPlan.create({
    data: {
      patientId,
      nutritionistId: session.user.id,
      title: String(formData.get("title")),
      variantLabel,
      weekdays,
      bodyMd: String(formData.get("bodyMd") || "") || null,
      isActive: published,
      publishedAt: published ? new Date() : null,
    },
  });
  if (published) {
    await emitWebhookEvent("mealplan.published", { mealPlanId: plan.id, patientId, title: plan.title });
  }
  revalidatePath(`/admin/pacientes/${patientId}`);
  revalidatePath("/conta");
  revalidatePath("/conta/plano");
  revalidatePath("/conta/diario");
}

export async function createStructuredMealPlan(formData: FormData) {
  const session = await staff();
  const patientId = String(formData.get("patientId") || "") || null;
  if (patientId) {
    await assertClinicalPatientAccess(session, patientId);
  }
  const isTemplate = formData.get("isTemplate") === "true" || !patientId;
  const title = String(formData.get("title") || (isTemplate ? "Novo template de cardápio" : "Plano alimentar"));
  const variantLabel = String(formData.get("variantLabel") || "").trim().slice(0, 60) || null;
  const weekdaysRaw = formData.getAll("weekdays").map((v) => Number(v));
  const weekdays = [...new Set(weekdaysRaw.filter((n) => Number.isInteger(n) && n >= 0 && n <= 6))].sort(
    (a, b) => a - b,
  );
  const displayOrderRaw = Number(formData.get("displayOrder") ?? 0);
  const displayOrder = Number.isInteger(displayOrderRaw) ? Math.max(0, Math.min(99, displayOrderRaw)) : 0;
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
      nutritionistId: isTemplate ? null : session.user.id,
      isTemplate,
      calculationId: calc?.id || null,
      title,
      variantLabel: isTemplate ? null : variantLabel,
      weekdays: isTemplate ? [] : weekdays,
      displayOrder: isTemplate ? 0 : displayOrder,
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
                  mode: it.mode,
                  foodId: it.foodId,
                  substitutionGroupId: it.substitutionGroupId,
                  qualitativeText: it.qualitativeText,
                  estimatedKcal: it.estimatedKcal,
                  estimatedProteinG: it.estimatedProteinG,
                  estimatedCarbsG: it.estimatedCarbsG,
                  estimatedFatG: it.estimatedFatG,
                  estimatedFiberG: it.estimatedFiberG,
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
  await staff();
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
              mode: it.mode,
              foodId: it.foodId,
              substitutionGroupId: it.substitutionGroupId,
              qualitativeText: it.qualitativeText,
              estimatedKcal: it.estimatedKcal,
              estimatedProteinG: it.estimatedProteinG,
              estimatedCarbsG: it.estimatedCarbsG,
              estimatedFatG: it.estimatedFatG,
              estimatedFiberG: it.estimatedFiberG,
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
  const session = await staff();
  const userId = String(formData.get("patientId"));
  await assertClinicalPatientAccess(session, userId);
  const sexRaw = String(formData.get("biologicalSex") || "");
  const biologicalSex = sexRaw === "MALE" || sexRaw === "FEMALE" ? (sexRaw as BiologicalSex) : null;
  const dobRaw = String(formData.get("dateOfBirth") || "");

  if (dobRaw) {
    const dt = new Date(dobRaw);
    if (!Number.isNaN(dt.getTime())) {
      await prisma.user.update({ where: { id: userId }, data: { dateOfBirth: dt } });
    }
  }

  const region = normalizeBrazilRegion(String(formData.get("region") || ""));

  await prisma.patientProfile.upsert({
    where: { userId },
    update: {
      biologicalSex,
      activityLevel: String(formData.get("activityLevel") || "moderate"),
      occupation: String(formData.get("occupation") || "") || null,
      region,
      allergies: String(formData.get("allergies") || "") || null,
      restrictions: String(formData.get("restrictions") || "") || null,
      adminNotes: String(formData.get("adminNotes") || "") || null,
    },
    create: {
      userId,
      biologicalSex,
      activityLevel: String(formData.get("activityLevel") || "moderate"),
      occupation: String(formData.get("occupation") || "") || null,
      region,
      allergies: String(formData.get("allergies") || "") || null,
      restrictions: String(formData.get("restrictions") || "") || null,
      adminNotes: String(formData.get("adminNotes") || "") || null,
    },
  });
  revalidatePath(`/admin/pacientes/${userId}`);
}

export async function saveFeedPost(formData: FormData) {
  const session = await staff();
  const id = String(formData.get("id") || "");
  const kind = String(formData.get("kind") || "TIP") as FeedPostKind;
  const rawVideoUrl = String(formData.get("videoUrl") || "").trim();
  let videoUrl: string | null = null;
  if (rawVideoUrl) {
    let parsedUrl: URL;
    try {
      parsedUrl = new URL(rawVideoUrl);
    } catch {
      throw new Error("URL de vídeo inválida.");
    }
    if (parsedUrl.protocol !== "https:") {
      throw new Error("A URL de vídeo deve usar HTTPS.");
    }
    videoUrl = parsedUrl.toString();
  }
  const data = {
    title: String(formData.get("title")),
    bodyMd: String(formData.get("bodyMd")),
    kind,
    videoUrl,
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
  await staff();
  const id = String(formData.get("id"));
  const existing = await prisma.feedPost.findUnique({ where: { id }, select: { coverPath: true } });
  await prisma.feedPost.delete({ where: { id } });
  if (existing?.coverPath) {
    const [otherPost, diaryRef] = await Promise.all([
      prisma.feedPost.findFirst({ where: { coverPath: existing.coverPath }, select: { id: true } }),
      prisma.foodLogEntry.findFirst({ where: { photoPath: existing.coverPath }, select: { id: true } }),
    ]);
    if (!otherPost && !diaryRef) {
      await deleteUploadFile(existing.coverPath, "feed");
    }
  }
  revalidatePath("/admin/feed");
  revalidatePath("/conta/feed");
  revalidatePath("/conta");
}

export async function toggleFeedCommentHidden(formData: FormData) {
  await staff();
  const id = String(formData.get("id"));
  const hidden = formData.get("hidden") === "true";
  await prisma.feedComment.update({ where: { id }, data: { hidden } });
  revalidatePath("/admin/feed");
  revalidatePath("/conta/feed");
}

export async function saveChallenge(formData: FormData) {
  await staff();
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
  await staff();
  const id = String(formData.get("id"));
  const hidden = formData.get("hidden") === "true";
  await prisma.communityPost.update({ where: { id }, data: { hidden } });
  revalidatePath("/admin/comunidade");
  revalidatePath("/conta/comunidade");
}

export async function saveWebhookEndpoint(formData: FormData) {
  await admin();
  const rawUrl = String(formData.get("url") || "").trim();
  await assertSafeUrl(rawUrl, {
    allowHttp: process.env.NODE_ENV !== "production",
    allowPrivate: false,
  });
  const eventsRaw = String(formData.get("events") || "*");
  const events = eventsRaw
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
  const plainSecret = String(formData.get("secret") || "").trim() || randomBytes(24).toString("hex");
  await prisma.webhookEndpoint.create({
    data: {
      name: String(formData.get("name") || "Webhook").trim().slice(0, 80),
      url: rawUrl,
      secret: encryptSecret(plainSecret),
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
  await staff();
  if (!path || !path.startsWith("/admin") || path.startsWith("//") || path.includes("://")) {
    redirect("/admin");
  }
  redirect(path);
}
