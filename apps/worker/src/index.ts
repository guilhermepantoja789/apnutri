import { createHmac } from "crypto";
import { writeFile } from "fs/promises";
import { Queue, Worker } from "bullmq";
import IORedis from "ioredis";
import webpush from "web-push";
import { auth, calendar as googleCalendar } from "@googleapis/calendar";
import {
  prisma,
  AppointmentStatus,
  PaymentStatus,
  WaitlistStatus,
  getAvailableSlots,
  formatWhen,
} from "@apnutri/db";
import { getConfigFromEnv, sendTemplate, sendText } from "@apnutri/whatsapp";

const connection = new IORedis(process.env.REDIS_URL || "redis://127.0.0.1:6379", {
  maxRetriesPerRequest: null,
});

const TZ_OFFSET_CHECK = 60_000;

function setupPush() {
  if (!process.env.VAPID_PUBLIC_KEY || !process.env.VAPID_PRIVATE_KEY) return false;
  webpush.setVapidDetails(
    process.env.VAPID_SUBJECT || "mailto:nutri@localhost",
    process.env.VAPID_PUBLIC_KEY,
    process.env.VAPID_PRIVATE_KEY,
  );
  return true;
}

async function pushUser(userId: string, title: string, body: string, url = "/conta") {
  if (!setupPush()) return;
  const subs = await prisma.pushSubscription.findMany({ where: { userId } });
  for (const s of subs) {
    try {
      await webpush.sendNotification(
        { endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } },
        JSON.stringify({ title, body, url }),
      );
    } catch (err: unknown) {
      const status = (err as { statusCode?: number }).statusCode;
      if (status === 404 || status === 410) await prisma.pushSubscription.delete({ where: { id: s.id } }).catch(() => null);
    }
  }
}

async function notifyWhatsapp(phone: string | null, template: string | undefined, params: string[], fallback: string) {
  const config = getConfigFromEnv();
  if (!config || !phone) return;
  const lang = process.env.WA_TEMPLATE_LANG || "pt_BR";
  if (template) {
    try {
      await sendTemplate(config, phone, template, lang, params);
      return;
    } catch {
      /* janela 24h: tenta texto */
    }
  }
  await sendText(config, phone, fallback).catch(() => null);
}

async function reminders() {
  const now = Date.now();
  const in24h = await prisma.appointment.findMany({
    where: {
      status: { in: [AppointmentStatus.SCHEDULED, AppointmentStatus.CONFIRMED] },
      reminder24hSentAt: null,
      start: { gte: new Date(now + 23 * 3600_000), lte: new Date(now + 25 * 3600_000) },
    },
    include: { patient: true, type: true },
  });
  for (const a of in24h) {
    const when = formatWhen(a.start);
    await notifyWhatsapp(
      a.patient.phone,
      process.env.WA_TEMPLATE_REMINDER_24H,
      [a.patient.name, when],
      `Lembrete: sua consulta de ${a.type.name} é ${when}. Responda para confirmar.`,
    );
    await pushUser(a.patientId, "Consulta amanhã", `${a.type.name} · ${when}`);
    await prisma.appointment.update({ where: { id: a.id }, data: { reminder24hSentAt: new Date() } });
  }

  const in2h = await prisma.appointment.findMany({
    where: {
      status: { in: [AppointmentStatus.SCHEDULED, AppointmentStatus.CONFIRMED] },
      reminder2hSentAt: null,
      start: { gte: new Date(now + 90 * 60_000), lte: new Date(now + 150 * 60_000) },
    },
    include: { patient: true, type: true },
  });
  for (const a of in2h) {
    const when = formatWhen(a.start);
    await notifyWhatsapp(
      a.patient.phone,
      process.env.WA_TEMPLATE_REMINDER_2H,
      [a.patient.name, when],
      `Em cerca de 2 horas: ${a.type.name} (${when}).`,
    );
    await pushUser(a.patientId, "Consulta em breve", `${a.type.name} · ${when}`);
    await prisma.appointment.update({ where: { id: a.id }, data: { reminder2hSentAt: new Date() } });
  }
}

async function followups() {
  const due = await prisma.followUp.findMany({
    where: { status: "pending", dueAt: { lte: new Date() } },
    include: { patient: true },
    take: 20,
  });
  for (const f of due) {
    const questions = f.questions as { label: string }[];
    const text = `${f.title}\n${questions[0]?.label || "Como você está?"}`;
    await notifyWhatsapp(f.patient.phone, undefined, [], text);
    await pushUser(f.patientId, "Acompanhamento", f.title, "/conta/chat");
    await prisma.followUp.update({ where: { id: f.id }, data: { status: "sent", sentAt: new Date() } });
  }
}

async function expireWaitlist() {
  const expired = await prisma.waitlistEntry.findMany({
    where: { status: WaitlistStatus.OFFERED, offerExpiresAt: { lt: new Date() } },
  });
  for (const e of expired) {
    await prisma.waitlistEntry.update({ where: { id: e.id }, data: { status: WaitlistStatus.EXPIRED } });
    await offerWaitlist(e.typeId);
  }
}

async function offerWaitlist(typeId: string) {
  const entry = await prisma.waitlistEntry.findFirst({
    where: { typeId, status: WaitlistStatus.ACTIVE },
    include: { patient: true, type: true },
    orderBy: { createdAt: "asc" },
  });
  if (!entry) return;
  const slots = await getAvailableSlots({ typeId, from: new Date(), days: 14 });
  const slot = slots[0];
  if (!slot) return;
  await prisma.waitlistEntry.update({
    where: { id: entry.id },
    data: { status: WaitlistStatus.OFFERED, offerExpiresAt: new Date(Date.now() + 2 * 3600_000) },
  });
  const when = formatWhen(slot.start);
  await notifyWhatsapp(
    entry.patient.phone,
    process.env.WA_TEMPLATE_WAITLIST,
    [entry.patient.name, when],
    `Abriu uma vaga de ${entry.type.name}: ${when}. Você tem 2 horas para agendar no app ou responder aqui.`,
  );
  await pushUser(entry.patientId, "Vaga na lista de espera", when, "/conta/agenda");
}

const APP_TZ = process.env.TZ || "America/Sao_Paulo";
const GOOGLE_PULL_INTERVAL_MS = 5 * 60_000;
let lastGooglePullAt = 0;

function createGoogleOAuthClient(conn: { id: string; accessToken: string; refreshToken: string; expiry: Date }) {
  const clientId = process.env.GOOGLE_CLIENT_ID;
  const clientSecret = process.env.GOOGLE_CLIENT_SECRET;
  const redirectUri = process.env.GOOGLE_REDIRECT_URI;
  if (!clientId || !clientSecret || !redirectUri) return null;
  const client = new auth.OAuth2(clientId, clientSecret, redirectUri);
  client.setCredentials({
    access_token: conn.accessToken,
    refresh_token: conn.refreshToken,
    expiry_date: conn.expiry.getTime(),
  });
  client.on("tokens", async (tokens) => {
    await prisma.googleCalendarConnection
      .update({
        where: { id: conn.id },
        data: {
          accessToken: tokens.access_token || conn.accessToken,
          refreshToken: tokens.refresh_token || conn.refreshToken,
          expiry: tokens.expiry_date ? new Date(tokens.expiry_date) : conn.expiry,
        },
      })
      .catch(() => null);
  });
  return client;
}

async function pullGoogle() {
  if (Date.now() - lastGooglePullAt < GOOGLE_PULL_INTERVAL_MS) return;
  const conn = await prisma.googleCalendarConnection.findFirst();
  if (!conn) return;
  const client = createGoogleOAuthClient(conn);
  if (!client) return;
  lastGooglePullAt = Date.now();
  const calendar = googleCalendar({ version: "v3", auth: client });
  const timeMin = new Date().toISOString();
  const timeMax = new Date(Date.now() + 60 * 86400000).toISOString();
  const res = await calendar.events.list({
    calendarId: conn.calendarId,
    timeMin,
    timeMax,
    singleEvents: true,
    orderBy: "startTime",
    maxResults: 250,
  });
  const ourIds = new Set(
    (await prisma.appointment.findMany({ where: { googleEventId: { not: null } }, select: { googleEventId: true } })).map(
      (a) => a.googleEventId,
    ),
  );
  await prisma.blockedSlot.deleteMany({ where: { source: "google" } });
  for (const ev of res.data.items || []) {
    if (!ev.id || ourIds.has(ev.id) || ev.status === "cancelled") continue;
    const start = ev.start?.dateTime ? new Date(ev.start.dateTime) : ev.start?.date ? new Date(`${ev.start.date}T00:00:00`) : null;
    const end = ev.end?.dateTime ? new Date(ev.end.dateTime) : ev.end?.date ? new Date(`${ev.end.date}T23:59:59`) : null;
    if (!start || !end) continue;
    await prisma.blockedSlot.upsert({
      where: { googleEventId: ev.id },
      update: { start, end, reason: ev.summary || "Google Calendar" },
      create: { start, end, reason: ev.summary || "Google Calendar", googleEventId: ev.id, source: "google" },
    });
  }
}

async function upsertGoogleEvent(appointmentId: string) {
  const conn = await prisma.googleCalendarConnection.findFirst();
  if (!conn) return;
  const appt = await prisma.appointment.findUnique({
    where: { id: appointmentId },
    include: { patient: true, type: true },
  });
  if (!appt) return;
  const client = createGoogleOAuthClient(conn);
  if (!client) return;
  const calendar = googleCalendar({ version: "v3", auth: client });
  const body = {
    summary: `${appt.type.name} — ${appt.patient.name}`,
    description: `Apnutri · ${appt.patient.email}`,
    start: { dateTime: appt.start.toISOString(), timeZone: APP_TZ },
    end: { dateTime: appt.end.toISOString(), timeZone: APP_TZ },
  };
  if ((appt.status === AppointmentStatus.CANCELLED || appt.status === AppointmentStatus.REQUESTED) && appt.googleEventId) {
    await calendar.events.delete({ calendarId: conn.calendarId, eventId: appt.googleEventId }).catch(() => null);
    await prisma.appointment.update({ where: { id: appt.id }, data: { googleEventId: null } });
    return;
  }
  if (appt.status === AppointmentStatus.CANCELLED || appt.status === AppointmentStatus.REQUESTED) {
    return;
  }
  if (appt.googleEventId) {
    await calendar.events.patch({ calendarId: conn.calendarId, eventId: appt.googleEventId, requestBody: body });
  } else {
    const created = await calendar.events.insert({ calendarId: conn.calendarId, requestBody: body });
    if (created.data.id) await prisma.appointment.update({ where: { id: appt.id }, data: { googleEventId: created.data.id } });
  }
}

async function dispatchWebhooks(event: string, payload: Record<string, unknown>) {
  const endpoints = await prisma.webhookEndpoint.findMany({
    where: { active: true },
  });
  const body = JSON.stringify({
    event,
    timestamp: new Date().toISOString(),
    data: payload,
  });

  const targets: Array<{ id?: string; url: string; secret: string }> = endpoints
    .filter((ep) => ep.events.includes(event) || ep.events.includes("*"))
    .map((ep) => ({ id: ep.id, url: ep.url, secret: ep.secret }));

  if (process.env.N8N_WEBHOOK_URL) {
    targets.push({
      url: process.env.N8N_WEBHOOK_URL,
      secret: process.env.N8N_WEBHOOK_SECRET || process.env.BETTER_AUTH_SECRET || "apnutri",
    });
  }

  for (const t of targets) {
    const signature = "sha256=" + createHmac("sha256", t.secret).update(body).digest("hex");
    try {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 8000);
      const res = await fetch(t.url, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "X-Apnutri-Event": event,
          "X-Apnutri-Signature": signature,
        },
        body,
        signal: controller.signal,
      });
      clearTimeout(timeout);
      if (t.id) {
        await prisma.webhookEndpoint.update({
          where: { id: t.id },
          data: { lastStatus: res.status, lastError: res.ok ? null : `HTTP ${res.status}` },
        });
      }
    } catch (err) {
      if (t.id) {
        await prisma.webhookEndpoint.update({
          where: { id: t.id },
          data: { lastStatus: 0, lastError: err instanceof Error ? err.message.slice(0, 200) : "Erro de rede" },
        });
      }
    }
  }
}

const calendarQ = new Queue("calendar", { connection });
const waitlistQ = new Queue("waitlist", { connection });

const workers = [
  new Worker("calendar", async (job) => upsertGoogleEvent(job.data.appointmentId), { connection }),
  new Worker("waitlist", async (job) => offerWaitlist(job.data.typeId), { connection }),
  new Worker(
    "push",
    async (job) => {
      await pushUser(job.data.userId, job.data.title, job.data.body, job.data.url);
    },
    { connection },
  ),
  new Worker(
    "webhooks",
    async (job) => {
      await dispatchWebhooks(String(job.data.event), (job.data.payload || {}) as Record<string, unknown>);
    },
    { connection },
  ),
];

const HEARTBEAT_FILE = process.env.WORKER_HEARTBEAT_FILE || "/tmp/apnutri-worker-heartbeat";

async function writeHeartbeat() {
  await writeFile(HEARTBEAT_FILE, String(Date.now())).catch(() => null);
}

async function tick() {
  try {
    await reminders();
    await followups();
    await expireWaitlist();
    await pullGoogle().catch((e) => console.error("google", e));
    await writeHeartbeat();
  } catch (e) {
    console.error("tick", e);
  }
}

void PaymentStatus;
void TZ_OFFSET_CHECK;

console.log("Apnutri worker iniciado");
void writeHeartbeat();
void tick();
const tickInterval = setInterval(() => {
  void tick();
}, 60_000);

let shuttingDown = false;
async function shutdown(signal: string) {
  if (shuttingDown) return;
  shuttingDown = true;
  console.log(`Apnutri worker encerrando (${signal})...`);
  clearInterval(tickInterval);
  await Promise.allSettled([
    ...workers.map((w) => w.close()),
    calendarQ.close(),
    waitlistQ.close(),
  ]);
  await connection.quit().catch(() => connection.disconnect());
  await prisma.$disconnect().catch(() => null);
  process.exit(0);
}

process.on("SIGTERM", () => {
  void shutdown("SIGTERM");
});
process.on("SIGINT", () => {
  void shutdown("SIGINT");
});
