"use server";

import {
  AppointmentStatus,
  BiologicalSex,
  buildPixPayload,
  FoodLogSource,
  getAvailableSlots,
  isSlotAvailable,
  isSlotBlockingStatus,
  listActiveProfessionals,
  newTxid,
  PaymentStatus,
  Prisma,
  prisma,
} from "@apnutri/db";
import { deletePatientFoodLogs } from "@/lib/diary-deletion";
import { MEAL_SLOT_MAP, type MealSlotKey } from "@/lib/dish-feed";
import { normalizeBrazilRegion } from "@apnutri/nutrition";
import {
  buildPatientSafeResponseSummary,
  computeAnamnesisScoreSummary,
  normalizeFormQuestions,
  type PatientSafeScoreSummary,
} from "@/lib/questionnaires";
import { requirePatient } from "@/lib/session";
import { getSettings } from "@/lib/settings";
import { calendarQueue, waitlistQueue } from "@/lib/queue";
import { emitWebhookEvent } from "@/lib/webhooks";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";

export async function bookAppointment(formData: FormData) {
  const session = await requirePatient();
  const typeId = String(formData.get("typeId"));
  const requestedNutritionistId = String(formData.get("nutritionistId") || "").trim() || null;
  const start = new Date(String(formData.get("start")));
  const [type, activeProfessionals] = await Promise.all([
    prisma.appointmentType.findUnique({ where: { id: typeId } }),
    listActiveProfessionals(),
  ]);
  if (!type) throw new Error("Tipo inválido");

  const resolvedProfessional =
    (requestedNutritionistId
      ? activeProfessionals.find((p) => p.id === requestedNutritionistId)
      : activeProfessionals[0]) || null;
  if (requestedNutritionistId && !resolvedProfessional) {
    throw new Error("Profissional selecionado inválido");
  }
  const nutritionistId = resolvedProfessional?.id ?? null;
  const includeUnassignedFallback = activeProfessionals.length <= 1;

  const slots = await getAvailableSlots({
    typeId,
    from: new Date(),
    days: 16,
    nutritionistId,
    includeUnassignedFallback,
  });
  if (!slots.some((s) => s.start.getTime() === start.getTime())) throw new Error("Horário indisponível");
  const end = new Date(start.getTime() + type.durationMin * 60_000);
  const isPaidType = type.priceCents > 0;

  const appt = await prisma.$transaction(async (tx) => {
    if (!isPaidType) {
      const available = await isSlotAvailable(
        { start, end, nutritionistId, includeUnassignedFallback },
        tx,
      );
      if (!available) throw new Error("Horário recém-reservado por outro paciente. Escolha outro horário.");
    }
    const created = await tx.appointment.create({
      data: {
        patientId: session.user.id,
        nutritionistId,
        typeId,
        start,
        end,
        status: isPaidType ? AppointmentStatus.REQUESTED : AppointmentStatus.SCHEDULED,
        pixPayload: null,
        pixTxid: null,
        paymentStatus: isPaidType ? PaymentStatus.PENDING : PaymentStatus.WAIVED,
      },
    });
    if (nutritionistId) {
      const existingProfile = await tx.patientProfile.findUnique({
        where: { userId: session.user.id },
        select: { primaryNutritionistId: true },
      });
      if (!existingProfile) {
        await tx.patientProfile.create({
          data: { userId: session.user.id, primaryNutritionistId: nutritionistId },
        });
      } else if (!existingProfile.primaryNutritionistId) {
        await tx.patientProfile.update({
          where: { userId: session.user.id },
          data: { primaryNutritionistId: nutritionistId },
        });
      }
    }
    return created;
  });

  if (!isPaidType) {
    await calendarQueue().add("upsert", { appointmentId: appt.id }).catch(() => null);
  }
  await emitWebhookEvent("appointment.created", {
    appointmentId: appt.id,
    patientId: session.user.id,
    start: appt.start,
    status: appt.status,
  });
  revalidatePath("/conta/consultas");
  revalidatePath("/conta");
  revalidatePath("/admin/agenda");
  revalidatePath("/admin");

  if (isPaidType) {
    redirect(`/conta/consultas?solicitada=${appt.id}`);
  }
  redirect(`/conta/consultas?agendada=${appt.id}`);
}

export async function startAdvancePixPayment(formData: FormData) {
  const session = await requirePatient();
  const appointmentId = String(formData.get("appointmentId") || "");
  const appt = await prisma.appointment.findUnique({
    where: { id: appointmentId },
    include: { type: true },
  });
  if (!appt || appt.patientId !== session.user.id) throw new Error("Consulta não encontrada");
  if (appt.status === AppointmentStatus.CANCELLED || appt.status === AppointmentStatus.COMPLETED) {
    redirect(`/conta/consultas`);
  }
  if (appt.type.priceCents <= 0) {
    redirect(`/conta/consultas`);
  }

  const settings = await getSettings();
  if (!settings.pix.enabled || !settings.pix.key) {
    redirect(`/conta/consultas?solicitada=${appt.id}`);
  }

  const available = await isSlotAvailable({
    start: appt.start,
    end: appt.end,
    excludeAppointmentId: appt.id,
    nutritionistId: appt.nutritionistId,
  });
  if (!available) {
    redirect(`/conta/consultas?erro=ocupado&tipo=${appt.typeId}`);
  }

  if (!appt.pixPayload) {
    const pixTxid = newTxid();
    const pixPayload = buildPixPayload({
      key: settings.pix.key,
      merchantName: settings.pix.merchantName,
      merchantCity: settings.pix.merchantCity,
      amount: appt.type.priceCents / 100,
      txid: pixTxid,
    });
    await prisma.appointment.update({
      where: { id: appt.id },
      data: {
        pixTxid,
        pixPayload,
        paymentStatus: PaymentStatus.PENDING,
      },
    });
    revalidatePath("/conta/pagamentos");
    revalidatePath("/conta/consultas");
    revalidatePath("/conta");
    revalidatePath("/admin/agenda");
    revalidatePath("/admin");
  }

  redirect(`/conta/pagamentos?id=${appt.id}`);
}

export async function joinWaitlist(formData: FormData) {
  const session = await requirePatient();
  const requestedNutritionistId = String(formData.get("nutritionistId") || "").trim() || null;
  const activeProfessionals = await listActiveProfessionals();
  const resolved =
    (requestedNutritionistId
      ? activeProfessionals.find((p) => p.id === requestedNutritionistId)
      : activeProfessionals[0]) || null;
  await prisma.waitlistEntry.create({
    data: {
      patientId: session.user.id,
      nutritionistId: resolved?.id ?? null,
      typeId: String(formData.get("typeId")),
    },
  });
  revalidatePath("/conta/agenda");
  redirect("/conta/espera");
}

export async function cancelAppointment(formData: FormData) {
  const session = await requirePatient();
  const id = String(formData.get("id"));
  const appt = await prisma.appointment.findUnique({ where: { id } });
  if (!appt || appt.patientId !== session.user.id) throw new Error("Consulta não encontrada");
  const wasBlocking = isSlotBlockingStatus(appt.status);
  await prisma.appointment.update({
    where: { id },
    data: { status: AppointmentStatus.CANCELLED, cancelledAt: new Date(), cancelReason: "paciente" },
  });
  if (wasBlocking || appt.googleEventId) {
    await calendarQueue().add("upsert", { appointmentId: id }).catch(() => null);
  }
  if (wasBlocking) {
    await waitlistQueue()
      .add("offer", { typeId: appt.typeId, nutritionistId: appt.nutritionistId })
      .catch(() => null);
  }
  await emitWebhookEvent("appointment.cancelled", { appointmentId: id, patientId: session.user.id });
  revalidatePath("/conta/consultas");
  revalidatePath("/conta/pagamentos");
  revalidatePath("/conta");
  revalidatePath("/admin/agenda");
  revalidatePath("/admin");
}

export async function saveAnamnesis(formData: FormData) {
  const session = await requirePatient();
  const formId = String(formData.get("formId"));
  const form = await prisma.anamnesisForm.findUnique({ where: { id: formId } });
  if (!form || !form.active) return;
  const questions = normalizeFormQuestions(form.questions);
  const answers: Record<string, string> = {};
  for (const q of questions) {
    answers[q.id] = String(formData.get(q.id) || "").trim().slice(0, 4000);
  }
  const scoreSummary = computeAnamnesisScoreSummary(form, answers);
  await prisma.anamnesisResponse.create({
    data: {
      formId,
      patientId: session.user.id,
      answers: answers as unknown as Prisma.InputJsonValue,
      scoreSummary: scoreSummary
        ? (scoreSummary as unknown as Prisma.InputJsonValue)
        : Prisma.DbNull,
    },
  });
  revalidatePath("/conta/anamnese");
  revalidatePath(`/admin/pacientes/${session.user.id}`);
}

export async function submitPatientAnamnesis(input: {
  formId: string;
  answers: Record<string, string>;
}): Promise<{
  ok: boolean;
  message: string;
  responseId?: string;
  submittedAt?: string;
  patientSummary?: PatientSafeScoreSummary | null;
}> {
  try {
    const session = await requirePatient();
    const formId = String(input.formId || "").trim();
    if (!formId) {
      return { ok: false, message: "Formulário inválido." };
    }
    const form = await prisma.anamnesisForm.findUnique({
      where: { id: formId },
      select: {
        id: true,
        active: true,
        questions: true,
        templateKey: true,
        scoringConfig: true,
        shareScoreWithPatient: true,
      },
    });
    if (!form || !form.active) {
      return { ok: false, message: "Este questionário não está disponível no momento." };
    }
    const questions = normalizeFormQuestions(form.questions);
    const sanitizedAnswers: Record<string, string> = {};
    for (const q of questions) {
      sanitizedAnswers[q.id] = String(input.answers?.[q.id] ?? "").trim().slice(0, 4000);
    }
    const scoreSummary = computeAnamnesisScoreSummary(form, sanitizedAnswers);
    const created = await prisma.anamnesisResponse.create({
      data: {
        formId: form.id,
        patientId: session.user.id,
        answers: sanitizedAnswers as unknown as Prisma.InputJsonValue,
        scoreSummary: scoreSummary
          ? (scoreSummary as unknown as Prisma.InputJsonValue)
          : Prisma.DbNull,
      },
      select: { id: true, submittedAt: true },
    });

    revalidatePath("/conta/anamnese");
    revalidatePath(`/admin/pacientes/${session.user.id}`);

    return {
      ok: true,
      responseId: created.id,
      submittedAt: created.submittedAt.toISOString(),
      message: "Respostas enviadas com sucesso! Sua nutricionista analisará tudo antes da consulta.",
      patientSummary: buildPatientSafeResponseSummary(scoreSummary, form.shareScoreWithPatient),
    };
  } catch (err) {
    console.error("[submitPatientAnamnesis]", err);
    return {
      ok: false,
      message: "Não foi possível enviar suas respostas agora. Tente novamente.",
    };
  }
}

export async function saveFollowUp(formData: FormData) {
  const session = await requirePatient();
  const id = String(formData.get("id"));
  const fu = await prisma.followUp.findUnique({ where: { id } });
  if (!fu || fu.patientId !== session.user.id) return;
  const questions = fu.questions as { id: string }[];
  const answers: Record<string, string> = {};
  for (const q of questions) answers[q.id] = String(formData.get(q.id) || "");
  await prisma.followUp.update({ where: { id }, data: { answers, status: "completed", completedAt: new Date() } });
  await emitWebhookEvent("followup.completed", { followUpId: id, patientId: session.user.id });
  revalidatePath("/conta");
}

export type PatientActionState = {
  ok: boolean;
  message: string;
  ts?: number;
  communityOptIn?: boolean;
  communityAlias?: string | null;
} | null;

async function persistPatientPreferences(userId: string, formData: FormData) {
  const communityOptIn = formData.get("communityOptIn") === "on";
  const communityAlias = String(formData.get("communityAlias") || "").trim().slice(0, 32) || null;
  const sexRaw = String(formData.get("biologicalSex") || "");
  const biologicalSex = sexRaw === "MALE" || sexRaw === "FEMALE" ? (sexRaw as BiologicalSex) : undefined;
  const dobRaw = String(formData.get("dateOfBirth") || "");
  const hasRegionField = formData.has("region");
  const region = hasRegionField ? normalizeBrazilRegion(String(formData.get("region") || "")) : undefined;

  const existingProfile = await prisma.patientProfile.findUnique({
    where: { userId },
    select: { communityOptIn: true },
  });

  if (dobRaw) {
    const dt = new Date(dobRaw);
    if (!Number.isNaN(dt.getTime())) {
      await prisma.user.update({ where: { id: userId }, data: { dateOfBirth: dt } });
    }
  }

  const profile = await prisma.patientProfile.upsert({
    where: { userId },
    update: {
      communityOptIn,
      communityAlias,
      ...(biologicalSex ? { biologicalSex } : {}),
      ...(hasRegionField ? { region } : {}),
    },
    create: {
      userId,
      communityOptIn,
      communityAlias,
      biologicalSex: biologicalSex || null,
      region: region ?? null,
    },
  });

  if (Boolean(existingProfile?.communityOptIn) !== communityOptIn) {
    const now = new Date();
    await prisma.consentRecord
      .create({
        data: {
          userId,
          purpose: "community_participation",
          version: "1.0",
          granted: communityOptIn,
          grantedAt: now,
          revokedAt: communityOptIn ? null : now,
        },
      })
      .catch(() => null);
  }

  revalidatePath("/conta/dados");
  revalidatePath("/conta/comunidade");
  revalidatePath("/conta/feed");

  return { communityOptIn: profile.communityOptIn, communityAlias: profile.communityAlias };
}

export async function updatePatientPreferences(formData: FormData) {
  const session = await requirePatient();
  await persistPatientPreferences(session.user.id, formData);
}

export async function savePatientPreferences(
  _prevState: PatientActionState,
  formData: FormData,
): Promise<PatientActionState> {
  try {
    const session = await requirePatient();
    const saved = await persistPatientPreferences(session.user.id, formData);
    return {
      ok: true,
      ts: Date.now(),
      communityOptIn: saved.communityOptIn,
      communityAlias: saved.communityAlias,
      message: saved.communityOptIn
        ? saved.communityAlias
          ? `Preferências salvas! Sua participação na comunidade está ativa como "${saved.communityAlias}".`
          : "Preferências salvas! Sua participação na comunidade está ativa."
        : "Preferências salvas! Sua participação na comunidade está desativada.",
    };
  } catch (err) {
    console.error("[savePatientPreferences]", err);
    return {
      ok: false,
      ts: Date.now(),
      message: "Não foi possível salvar suas preferências agora. Tente novamente.",
    };
  }
}

export async function optInCommunity(
  _prevState: PatientActionState,
  formData: FormData,
): Promise<PatientActionState> {
  try {
    const session = await requirePatient();
    const accepted = formData.get("communityOptIn") === "on";
    if (!accepted) {
      return {
        ok: false,
        ts: Date.now(),
        message: "Marque a confirmação de consentimento LGPD para participar da comunidade.",
      };
    }
    const communityAlias = String(formData.get("communityAlias") || "").trim().slice(0, 32) || null;
    const now = new Date();

    await prisma.patientProfile.upsert({
      where: { userId: session.user.id },
      update: { communityOptIn: true, communityAlias },
      create: { userId: session.user.id, communityOptIn: true, communityAlias },
    });

    await prisma.consentRecord
      .create({
        data: {
          userId: session.user.id,
          purpose: "community_participation",
          version: "1.0",
          granted: true,
          grantedAt: now,
        },
      })
      .catch(() => null);

    revalidatePath("/conta/comunidade");
    revalidatePath("/conta/dados");
    revalidatePath("/conta/feed");

    return {
      ok: true,
      ts: Date.now(),
      communityOptIn: true,
      communityAlias,
      message: communityAlias
        ? `Participação confirmada! Você aparecerá como "${communityAlias}".`
        : "Participação confirmada! Agora você já pode compartilhar conquistas.",
    };
  } catch (err) {
    console.error("[optInCommunity]", err);
    return {
      ok: false,
      ts: Date.now(),
      message: "Não foi possível confirmar sua participação agora. Tente novamente.",
    };
  }
}

export async function toggleFeedReaction(formData: FormData) {
  const session = await requirePatient();
  const postId = String(formData.get("postId"));
  const existing = await prisma.feedReaction.findUnique({
    where: { postId_userId: { postId, userId: session.user.id } },
  });
  if (existing) await prisma.feedReaction.delete({ where: { id: existing.id } });
  else await prisma.feedReaction.create({ data: { postId, userId: session.user.id } });
  revalidatePath("/conta/feed");
  revalidatePath("/conta");
}

export async function toggleFeedBookmark(formData: FormData) {
  const session = await requirePatient();
  const postId = String(formData.get("postId"));
  const existing = await prisma.feedBookmark.findUnique({
    where: { postId_userId: { postId, userId: session.user.id } },
  });
  if (existing) await prisma.feedBookmark.delete({ where: { id: existing.id } });
  else await prisma.feedBookmark.create({ data: { postId, userId: session.user.id } });
  revalidatePath("/conta/feed");
  revalidatePath("/conta");
}

export async function addFeedComment(formData: FormData) {
  const session = await requirePatient();
  const postId = String(formData.get("postId"));
  const body = String(formData.get("body") || "").trim();
  if (!body) return;
  await prisma.feedComment.create({ data: { postId, userId: session.user.id, body } });
  revalidatePath("/conta/feed");
}

export async function logRecommendedDishToDiary(
  postId: string,
): Promise<{ ok: boolean; message: string; entryId?: string }> {
  try {
    const session = await requirePatient();
    const post = await prisma.feedPost.findFirst({
      where: { id: postId, published: true, archived: false },
      select: {
        id: true,
        title: true,
        mealSlot: true,
        coverPath: true,
        portionLabel: true,
        totalGrams: true,
        energyKcal: true,
        proteinG: true,
        carbsG: true,
        fatG: true,
        fiberG: true,
      },
    });
    if (!post) {
      return { ok: false, message: "Prato não encontrado ou indisponível no momento." };
    }

    const slotMeta =
      post.mealSlot && post.mealSlot in MEAL_SLOT_MAP
        ? MEAL_SLOT_MAP[post.mealSlot as MealSlotKey]
        : null;
    const mealName = slotMeta?.diaryMealName || "Refeição";

    const created = await prisma.foodLogEntry.create({
      data: {
        patientId: session.user.id,
        loggedAt: new Date(),
        mealName,
        customLabel: post.portionLabel ? `${post.title} (${post.portionLabel})` : post.title,
        quantity: 1,
        grams: post.totalGrams && post.totalGrams > 0 ? post.totalGrams : 100,
        energyKcal: post.energyKcal ?? 0,
        proteinG: post.proteinG ?? 0,
        carbsG: post.carbsG ?? 0,
        fatG: post.fatG ?? 0,
        fiberG: post.fiberG ?? 0,
        photoPath: post.coverPath || null,
        source: FoodLogSource.PLAN,
        confirmed: true,
        notes: "Registrado do Cardápio de Recomendações",
      },
      select: { id: true },
    });

    revalidatePath("/conta");
    revalidatePath("/conta/diario");
    revalidatePath("/conta/feed");
    return {
      ok: true,
      message: `"${post.title}" registrado em ${mealName}!`,
      entryId: created.id,
    };
  } catch (err) {
    console.error("[logRecommendedDishToDiary]", err);
    return { ok: false, message: "Não foi possível registrar no diário agora." };
  }
}

export async function removeDiaryEntries(
  entryIds: string[],
): Promise<{ ok: boolean; deletedCount: number; message: string }> {
  try {
    const session = await requirePatient();
    const result = await deletePatientFoodLogs(session.user.id, { ids: entryIds });
    if (result.deletedCount === 0) {
      return { ok: false, deletedCount: 0, message: "Registro não encontrado ou já excluído." };
    }
    revalidatePath("/conta");
    revalidatePath("/conta/diario");
    revalidatePath("/conta/feed");
    return {
      ok: true,
      deletedCount: result.deletedCount,
      message:
        result.deletedCount === 1
          ? "Registro removido do diário."
          : `${result.deletedCount} registros removidos do diário.`,
    };
  } catch (err) {
    console.error("[removeDiaryEntries]", err);
    return { ok: false, deletedCount: 0, message: "Não foi possível excluir o registro agora." };
  }
}

export async function joinChallenge(formData: FormData) {
  const session = await requirePatient();
  const challengeId = String(formData.get("challengeId"));
  await prisma.challengeParticipation.upsert({
    where: { challengeId_patientId: { challengeId, patientId: session.user.id } },
    update: {},
    create: { challengeId, patientId: session.user.id, progress: 0, streakDays: 0 },
  });
  revalidatePath("/conta/comunidade");
}

export async function checkInChallenge(formData: FormData) {
  const session = await requirePatient();
  const challengeId = String(formData.get("challengeId"));
  const rawInc = Number(formData.get("increment") || 1);
  const increment = Number.isFinite(rawInc) ? Math.min(100, Math.max(1, Math.round(rawInc))) : 1;
  await prisma.challengeParticipation.upsert({
    where: { challengeId_patientId: { challengeId, patientId: session.user.id } },
    update: { progress: { increment }, streakDays: { increment: 1 } },
    create: { challengeId, patientId: session.user.id, progress: increment, streakDays: 1 },
  });
  revalidatePath("/conta/comunidade");
}

export async function createCommunityPost(formData: FormData) {
  const session = await requirePatient();
  const profile = await prisma.patientProfile.findUnique({ where: { userId: session.user.id } });
  if (!profile?.communityOptIn) throw new Error("Ative sua participação na comunidade em Meus dados (LGPD).");
  const body = String(formData.get("body") || "").trim();
  if (!body) return;
  const challengeId = String(formData.get("challengeId") || "") || null;
  await prisma.communityPost.create({
    data: { patientId: session.user.id, challengeId, body },
  });
  revalidatePath("/conta/comunidade");
}

export async function submitCommunityPost(
  _prevState: PatientActionState,
  formData: FormData,
): Promise<PatientActionState> {
  try {
    const session = await requirePatient();
    const profile = await prisma.patientProfile.findUnique({ where: { userId: session.user.id } });
    if (!profile?.communityOptIn) {
      return {
        ok: false,
        ts: Date.now(),
        message: "Ative sua participação na comunidade antes de publicar (LGPD).",
      };
    }
    const body = String(formData.get("body") || "").trim();
    if (!body) {
      return {
        ok: false,
        ts: Date.now(),
        message: "Escreva uma mensagem antes de publicar no mural.",
      };
    }
    const challengeId = String(formData.get("challengeId") || "") || null;
    await prisma.communityPost.create({
      data: { patientId: session.user.id, challengeId, body },
    });
    revalidatePath("/conta/comunidade");
    return {
      ok: true,
      ts: Date.now(),
      message: "Conquista publicada no mural!",
    };
  } catch (err) {
    console.error("[submitCommunityPost]", err);
    return {
      ok: false,
      ts: Date.now(),
      message: "Não foi possível publicar agora. Tente novamente.",
    };
  }
}

export async function toggleCommunityReaction(formData: FormData) {
  const session = await requirePatient();
  const postId = String(formData.get("postId"));
  const existing = await prisma.communityReaction.findUnique({
    where: { postId_userId: { postId, userId: session.user.id } },
  });
  if (existing) await prisma.communityReaction.delete({ where: { id: existing.id } });
  else await prisma.communityReaction.create({ data: { postId, userId: session.user.id } });
  revalidatePath("/conta/comunidade");
}

export async function toggleRecommendationBookmark(formData: FormData) {
  const session = await requirePatient();
  const itemId = String(formData.get("itemId") || "").trim();
  if (!itemId) return { saved: false };

  const item = await prisma.recommendationItem.findFirst({
    where: { id: itemId, published: true, archived: false },
    select: { id: true },
  });
  if (!item) return { saved: false };

  const existing = await prisma.recommendationBookmark.findUnique({
    where: { itemId_userId: { itemId, userId: session.user.id } },
  });
  let saved = false;
  if (existing) {
    await prisma.recommendationBookmark.delete({ where: { id: existing.id } });
    saved = false;
  } else {
    await prisma.recommendationBookmark.create({ data: { itemId, userId: session.user.id } });
    saved = true;
  }

  revalidatePath("/conta/vitrine");
  revalidatePath("/conta/comunidade");
  revalidatePath("/conta");
  return { saved };
}

export async function exportMyData() {
  const session = await requirePatient();
  const data = await prisma.user.findUnique({
    where: { id: session.user.id },
    select: {
      id: true,
      name: true,
      email: true,
      phone: true,
      dateOfBirth: true,
      timezone: true,
      lgpdConsentAt: true,
      createdAt: true,
      updatedAt: true,
      // Explicitly omit OAuth credentials (withingsAccessToken, withingsRefreshToken)
      profile: {
        select: {
          biologicalSex: true,
          activityLevel: true,
          occupation: true,
          emergencyName: true,
          emergencyPhone: true,
          allergies: true,
          restrictions: true,
          communityOptIn: true,
          communityAlias: true,
          withingsUserId: true,
        },
      },
      appointments: true,
      paymentProofs: true,
      waitlist: true,
      anamnesis: true,
      measurements: true,
      energyCalculations: true,
      goals: true,
      mealPlans: { include: { meals: { include: { items: true } } } },
      foodLogs: true,
      hydrationLogs: true,
      followUps: true,
      directThread: { include: { messages: true } },
      flowSessions: { include: { messages: true } },
      feedComments: true,
      communityPosts: true,
      consentRecords: true,
      pushSubscriptions: { select: { id: true, createdAt: true } },
    },
  });

  await prisma.auditLog
    .create({
      data: {
        userId: session.user.id,
        actorRole: "PATIENT",
        action: "lgpd.dsar.export",
        entity: "User",
        entityId: session.user.id,
      },
    })
    .catch(() => null);

  return JSON.stringify(data, null, 2);
}

export async function deleteMyAccount() {
  const session = await requirePatient();
  const now = new Date();
  await prisma.$transaction([
    prisma.session.deleteMany({ where: { userId: session.user.id } }),
    prisma.account.deleteMany({ where: { userId: session.user.id } }),
    prisma.twoFactor.deleteMany({ where: { userId: session.user.id } }),
    prisma.pushSubscription.deleteMany({ where: { userId: session.user.id } }),
    prisma.flowSession.updateMany({
      where: { userId: session.user.id },
      data: { phone: null },
    }),
    prisma.patientProfile.updateMany({
      where: { userId: session.user.id },
      data: {
        occupation: null,
        emergencyName: null,
        emergencyPhone: null,
        communityOptIn: false,
        communityAlias: null,
        withingsUserId: null,
        withingsAccessToken: null,
        withingsRefreshToken: null,
        withingsTokenExpiry: null,
      },
    }),
    prisma.user.update({
      where: { id: session.user.id },
      data: {
        deletedAt: now,
        email: `deleted-${session.user.id}@invalid.local`,
        phone: null,
        dateOfBirth: null,
        image: null,
        name: "Conta excluída",
      },
    }),
    prisma.auditLog.create({
      data: {
        userId: session.user.id,
        actorRole: "PATIENT",
        action: "lgpd.account.anonymized",
        entity: "User",
        entityId: session.user.id,
        meta: { clinicalRecordsRetainedByLaw: true },
      },
    }),
  ]);
  redirect("/");
}
