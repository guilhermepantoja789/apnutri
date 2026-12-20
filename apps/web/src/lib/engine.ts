import {
  prisma,
  getAvailableSlots,
  listOpenDays,
  formatWhen,
  formatBRL,
  buildPixPayload,
  newTxid,
  AppointmentStatus,
  PaymentStatus,
} from "@apnutri/db";
import { applyInput, parseDefinition, startSession, type FlowDefinition, type OutgoingMessage } from "@apnutri/flows";
import { calendarQueue, waitlistQueue } from "./queue";
import { sendPushToUser } from "./push";
import { getSettings } from "./settings";

export type EngineContext = {
  channel: "WHATSAPP" | "WEB";
  userId?: string | null;
  phone?: string | null;
};

async function loadFlow(slug: string) {
  const flow = await prisma.flow.findUnique({ where: { slug } });
  if (!flow || !flow.active) throw new Error("Fluxo indisponível");
  return flow;
}

function asDef(raw: unknown) {
  return parseDefinition(raw);
}

async function persistMessages(
  sessionId: string,
  direction: "IN" | "OUT",
  messages: OutgoingMessage[],
  inboundText?: string,
) {
  if (direction === "IN" && inboundText) {
    await prisma.chatMessage.create({
      data: { sessionId, direction, type: "text", text: inboundText },
    });
  }
  if (direction === "OUT") {
    for (const m of messages) {
      await prisma.chatMessage.create({
        data: {
          sessionId,
          direction: "OUT",
          type: m.type,
          text: m.text,
          payload: m.options ? { options: m.options } : undefined,
        },
      });
    }
  }
}

async function ensureUser(ctx: EngineContext) {
  if (ctx.userId) return prisma.user.findUnique({ where: { id: ctx.userId } });
  if (ctx.phone) return prisma.user.findUnique({ where: { phone: ctx.phone } });
  return null;
}

async function runAction(
  action: string,
  data: Record<string, unknown>,
  ctx: EngineContext,
): Promise<{ data: Record<string, unknown>; extraMessages: OutgoingMessage[] }> {
  const extraMessages: OutgoingMessage[] = [];
  const user = await ensureUser(ctx);
  const settings = await getSettings();

  if (action === "list_appointment_types") {
    const types = await prisma.appointmentType.findMany({ where: { active: true }, orderBy: { sortOrder: "asc" } });
    data.types = types.map((t) => ({ id: t.id, name: t.name, durationMin: t.durationMin, priceCents: t.priceCents }));
    extraMessages.push({
      type: "list",
      text: "Qual tipo de consulta?",
      options: types.map((t) => ({
        id: t.id,
        title: t.name.slice(0, 24),
      })),
    });
  }

  if (action === "list_available_days") {
    const typeId = String(data.typeId || data.lastChoiceId || "");
    if (!typeId) {
      extraMessages.push({ type: "text", text: "Escolha o tipo de consulta primeiro." });
      return { data, extraMessages };
    }
    data.typeId = typeId;
    const days = await listOpenDays(typeId, 14);
    if (!days.length) {
      extraMessages.push({
        type: "buttons",
        text: "Não há vagas nos próximos 14 dias. Quer entrar na lista de espera?",
        options: [{ id: "wait", title: "Lista de espera" }],
      });
      data.noSlots = true;
    } else {
      extraMessages.push({
        type: "list",
        text: "Escolha o dia:",
        options: days.slice(0, 10).map((d) => ({ id: d.date, title: d.date })),
      });
    }
  }

  if (action === "list_slots") {
    const typeId = String(data.typeId || "");
    const day = String(data.day || data.lastChoiceId || "");
    data.day = day;
    const slots = (await getAvailableSlots({ typeId, from: new Date(), days: 16 })).filter((s) =>
      s.label.startsWith(day),
    );
    extraMessages.push({
      type: "list",
      text: `Horários em ${day}:`,
      options: slots.slice(0, 10).map((s) => ({ id: s.start.toISOString(), title: s.label.slice(11) })),
    });
  }

  if (action === "create_appointment") {
    if (!user) {
      extraMessages.push({
        type: "text",
        text: "Para agendar, crie sua conta no site ou verifique seu WhatsApp com o código de acesso.",
      });
      return { data, extraMessages };
    }
    const typeId = String(data.typeId || "");
    const startIso = String(data.slot || data.lastChoiceId || "");
    const type = await prisma.appointmentType.findUnique({ where: { id: typeId } });
    const start = new Date(startIso);
    if (!type || Number.isNaN(start.getTime())) {
      extraMessages.push({ type: "text", text: "Não consegui confirmar esse horário. Tente de novo." });
      return { data, extraMessages };
    }
    const end = new Date(start.getTime() + type.durationMin * 60_000);
    const clash = await prisma.appointment.findFirst({
      where: {
        start: { lt: end },
        end: { gt: start },
        status: { in: [AppointmentStatus.SCHEDULED, AppointmentStatus.CONFIRMED] },
      },
    });
    if (clash) {
      extraMessages.push({ type: "text", text: "Esse horário acabou de ser ocupado. Escolha outro." });
      return { data, extraMessages };
    }

    let pixPayload: string | null = null;
    let pixTxid: string | null = null;
    if (settings.pix.enabled && settings.pix.key) {
      pixTxid = newTxid();
      pixPayload = buildPixPayload({
        key: settings.pix.key,
        merchantName: settings.pix.merchantName,
        merchantCity: settings.pix.merchantCity,
        amount: type.priceCents / 100,
        txid: pixTxid,
      });
    }

    const appt = await prisma.appointment.create({
      data: {
        patientId: user.id,
        typeId: type.id,
        start,
        end,
        status: AppointmentStatus.SCHEDULED,
        paymentStatus: type.priceCents > 0 ? PaymentStatus.PENDING : PaymentStatus.WAIVED,
        pixPayload,
        pixTxid,
      },
    });
    data.appointmentId = appt.id;
    await calendarQueue().add("upsert", { appointmentId: appt.id }).catch(() => null);
    extraMessages.push({
      type: "text",
      text: `Consulta de ${type.name} em ${formatWhen(start)} (${formatBRL(type.priceCents)}).`,
    });
    if (pixPayload) {
      extraMessages.push({ type: "text", text: `Pix copia-e-cola:\n${pixPayload}` });
    }
  }

  if (action === "list_my_appointments") {
    if (!user) {
      extraMessages.push({ type: "text", text: "Não encontrei sua conta vinculada a este número." });
      return { data, extraMessages };
    }
    const list = await prisma.appointment.findMany({
      where: {
        patientId: user.id,
        start: { gte: new Date() },
        status: { in: [AppointmentStatus.SCHEDULED, AppointmentStatus.CONFIRMED] },
      },
      include: { type: true },
      orderBy: { start: "asc" },
      take: 8,
    });
    data.appointments = list.map((a) => ({ id: a.id, label: `${formatWhen(a.start)} · ${a.type.name}` }));
    if (!list.length) extraMessages.push({ type: "text", text: "Você não tem consultas futuras." });
    else {
      extraMessages.push({
        type: "list",
        text: "Suas consultas:",
        options: list.map((a) => ({ id: a.id, title: formatWhen(a.start).slice(0, 24) })),
      });
    }
  }

  if (action === "cancel_appointment") {
    const id = String(data.appointmentId || data.lastChoiceId || "");
    const appt = await prisma.appointment.findUnique({ where: { id } });
    if (!appt || (user && appt.patientId !== user.id)) {
      extraMessages.push({ type: "text", text: "Não encontrei essa consulta." });
      return { data, extraMessages };
    }
    await prisma.appointment.update({
      where: { id },
      data: { status: AppointmentStatus.CANCELLED, cancelledAt: new Date(), cancelReason: "paciente" },
    });
    await calendarQueue().add("upsert", { appointmentId: id }).catch(() => null);
    await waitlistQueue().add("offer", { typeId: appt.typeId }).catch(() => null);
    extraMessages.push({ type: "text", text: "Consulta cancelada." });
  }

  if (action === "send_latest_plan") {
    if (!user) {
      extraMessages.push({ type: "text", text: "Vincule sua conta para receber o plano." });
      return { data, extraMessages };
    }
    const plan = await prisma.mealPlan.findFirst({
      where: { patientId: user.id, publishedAt: { not: null } },
      orderBy: { publishedAt: "desc" },
    });
    if (!plan) extraMessages.push({ type: "text", text: "Ainda não há plano publicado." });
    else {
      extraMessages.push({
        type: "text",
        text: `*${plan.title}*\n\n${plan.bodyMd || "Seu plano está no aplicativo, em Meu plano."}${plan.filePath ? `\nArquivo: ${process.env.APP_URL}${plan.filePath}` : ""}`,
      });
    }
  }

  if (action === "start_anamnesis") {
    const form = await prisma.anamnesisForm.findFirst({ where: { active: true }, orderBy: { createdAt: "desc" } });
    data.formId = form?.id;
    data.answers = {};
    data.qIndex = 0;
    const questions = (form?.questions as { id: string; label: string }[]) || [];
    extraMessages.push({ type: "text", text: questions[0]?.label || "Formulário vazio." });
  }

  if (action === "anamnesis_next") {
    const form = await prisma.anamnesisForm.findUnique({ where: { id: String(data.formId || "") } });
    const questions = (form?.questions as { id: string; label: string }[]) || [];
    const idx = Number(data.qIndex || 0);
    const answers = (data.answers as Record<string, string>) || {};
    if (questions[idx] && data.lastAnswer) {
      answers[questions[idx].id] = String(data.lastAnswer);
      data.answers = answers;
      data.qIndex = idx + 1;
    }
    const next = questions[Number(data.qIndex)];
    if (!next) {
      if (user && form) {
        await prisma.anamnesisResponse.create({
          data: { formId: form.id, patientId: user.id, answers },
        });
      }
      extraMessages.push({ type: "text", text: "Anamnese concluída. Obrigada!" });
      data.completedAnamnesis = true;
    } else {
      extraMessages.push({ type: "text", text: next.label });
    }
  }

  if (action === "send_pix") {
    if (!user) {
      extraMessages.push({ type: "text", text: "Não encontrei sua conta." });
      return { data, extraMessages };
    }
    const appt = await prisma.appointment.findFirst({
      where: { patientId: user.id, paymentStatus: { in: [PaymentStatus.PENDING, PaymentStatus.SUBMITTED] } },
      orderBy: { start: "desc" },
    });
    if (!appt?.pixPayload) extraMessages.push({ type: "text", text: "Não há Pix pendente." });
    else extraMessages.push({ type: "text", text: `Pix copia-e-cola:\n${appt.pixPayload}` });
  }

  if (action === "join_waitlist") {
    if (!user) {
      extraMessages.push({ type: "text", text: "Crie sua conta para entrar na lista de espera." });
      return { data, extraMessages };
    }
    const typeId = String(data.typeId || "");
    const type = typeId
      ? await prisma.appointmentType.findUnique({ where: { id: typeId } })
      : await prisma.appointmentType.findFirst({ where: { active: true } });
    if (!type) {
      extraMessages.push({ type: "text", text: "Tipo de consulta indisponível." });
      return { data, extraMessages };
    }
    await prisma.waitlistEntry.create({
      data: { patientId: user.id, typeId: type.id, status: "ACTIVE" },
    });
    extraMessages.push({ type: "text", text: "Você está na lista de espera. Eu aviso quando abrir vaga." });
    await sendPushToUser(user.id, "Lista de espera", "Você entrou na lista de espera da Apnutri.", "/conta/espera");
  }

  if (action === "followup_next") {
    if (!user) return { data, extraMessages };
    const fu = await prisma.followUp.findFirst({
      where: { patientId: user.id, status: { in: ["pending", "sent"] } },
      orderBy: { dueAt: "asc" },
    });
    if (!fu) {
      extraMessages.push({ type: "text", text: "Não há acompanhamento pendente agora." });
      return { data, extraMessages };
    }
    const questions = fu.questions as { id: string; label: string }[];
    const answers = (fu.answers as Record<string, string>) || {};
    const idx = Number(data.fuIndex || 0);
    if (questions[idx] && data.lastAnswer) {
      answers[questions[idx].id] = String(data.lastAnswer);
      data.fuIndex = idx + 1;
    }
    const next = questions[Number(data.fuIndex || 0)];
    if (!next) {
      await prisma.followUp.update({
        where: { id: fu.id },
        data: { answers, status: "completed", completedAt: new Date() },
      });
      extraMessages.push({ type: "text", text: "Recebi seu acompanhamento. A nutri vê no prontuário." });
    } else {
      extraMessages.push({ type: "text", text: next.label });
      await prisma.followUp.update({ where: { id: fu.id }, data: { answers, status: "sent", sentAt: fu.sentAt || new Date() } });
    }
  }

  return { data, extraMessages };
}

async function findOrCreateSession(ctx: EngineContext, slug = "welcome") {
  const existing = await prisma.flowSession.findFirst({
    where: {
      status: "ACTIVE",
      channel: ctx.channel,
      ...(ctx.userId ? { userId: ctx.userId } : {}),
      ...(ctx.phone && !ctx.userId ? { phone: ctx.phone } : {}),
    },
    orderBy: { updatedAt: "desc" },
  });
  if (existing) return { session: existing, isNew: false as const, initialMessages: [] as OutgoingMessage[] };
  const flow = await loadFlow(slug);
  const def = asDef(flow.definition);
  const started = startSession(def, { clinicName: (await getSettings()).branding.clinicName });
  const created = await prisma.flowSession.create({
    data: {
      channel: ctx.channel,
      userId: ctx.userId || undefined,
      phone: ctx.phone || undefined,
      flowId: flow.id,
      currentNodeId: started.currentNodeId,
      data: started.data as object,
    },
  });
  return { session: created, isNew: true as const, initialMessages: started.messages };
}

export async function getOrCreateSession(ctx: EngineContext, slug = "welcome") {
  const { session } = await findOrCreateSession(ctx, slug);
  return session;
}

export async function handleTurn(ctx: EngineContext, text: string, optionId?: string) {
  const input = optionId || text;
  const found = await findOrCreateSession(ctx);
  let session = found.session;

  await persistMessages(session.id, "IN", [], text || optionId || "");

  if (found.isNew && !optionId) {
    await persistMessages(session.id, "OUT", found.initialMessages);
    return { sessionId: session.id, messages: found.initialMessages };
  }

  let flow = await prisma.flow.findUnique({ where: { id: session.flowId } });
  if (!flow) throw new Error("Fluxo ausente");
  let def: FlowDefinition = asDef(flow.definition);
  const settings = await getSettings();
  const baseData = { ...(session.data as object), clinicName: settings.branding.clinicName } as Record<string, unknown>;

  if (optionId) {
    baseData.lastChoiceId = optionId;
    const types = await prisma.appointmentType.findMany();
    if (types.some((t) => t.id === optionId)) baseData.typeId = optionId;
    if (/^\d{4}-\d{2}-\d{2}$/.test(optionId)) baseData.day = optionId;
    if (optionId.includes("T")) baseData.slot = optionId;
    if (optionId.length > 10 && !baseData.appointmentId) {
      const appt = await prisma.appointment.findUnique({ where: { id: optionId } });
      if (appt) baseData.appointmentId = optionId;
    }
    if (optionId === "wait") {
      const r = await runAction("join_waitlist", baseData, ctx);
      await persistMessages(session.id, "OUT", r.extraMessages);
      return { sessionId: session.id, messages: r.extraMessages };
    }
  }

  let step = applyInput(def, session.currentNodeId, { ...baseData, lastAnswer: text }, input);

  if (step.gotoFlow) {
    flow = await loadFlow(step.gotoFlow);
    def = asDef(flow.definition);
    step = startSession(def, { ...step.data, clinicName: settings.branding.clinicName });
    session = await prisma.flowSession.update({
      where: { id: session.id },
      data: { flowId: flow.id, currentNodeId: step.currentNodeId, data: step.data as object },
    });
  }

  const messages: OutgoingMessage[] = [...step.messages];
  let data = step.data;

  if (step.pendingAction) {
    const acted = await runAction(step.pendingAction, data, ctx);
    data = acted.data;
    if (acted.extraMessages.length) {
      messages.push(...acted.extraMessages.filter((m) => m.text));
    }
  }

  await prisma.flowSession.update({
    where: { id: session.id },
    data: {
      currentNodeId: step.currentNodeId,
      data: data as object,
      status: step.completed ? "COMPLETED" : "ACTIVE",
    },
  });
  await persistMessages(session.id, "OUT", messages);
  return { sessionId: session.id, messages };
}

export async function bootstrapWelcome(ctx: EngineContext) {
  const flow = await loadFlow("welcome");
  const def = asDef(flow.definition);
  const settings = await getSettings();
  const started = startSession(def, { clinicName: settings.branding.clinicName });
  const session = await prisma.flowSession.create({
    data: {
      channel: ctx.channel,
      userId: ctx.userId || undefined,
      phone: ctx.phone || undefined,
      flowId: flow.id,
      currentNodeId: started.currentNodeId,
      data: started.data as object,
    },
  });
  await persistMessages(session.id, "OUT", started.messages);
  return { sessionId: session.id, messages: started.messages };
}
