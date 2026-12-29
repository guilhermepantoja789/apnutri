import { createHmac, randomBytes } from "crypto";
import { readdir, stat, unlink, writeFile } from "fs/promises";
import path from "path";
import { Worker } from "bullmq";
import IORedis from "ioredis";
import webpush from "web-push";
import { auth, calendar as googleCalendar } from "@googleapis/calendar";
import {
  assertSafeUrl,
  decryptSecret,
  encryptSecret,
  prisma,
  sanitizeLogError,
  AppointmentStatus,
  WaitlistStatus,
  getAvailableSlots,
  formatWhen,
} from "@apnutri/db";
import { getConfigFromEnv, sendTemplate, sendText } from "@apnutri/whatsapp";
import { dispatchPatientRemindersWithDeps } from "./patient-reminders";

const connection = new IORedis(process.env.REDIS_URL || "redis://127.0.0.1:6379", {
  maxRetriesPerRequest: null,
  enableReadyCheck: true,
});

connection.on("error", (err) => {
  console.error("[worker:redis] erro:", sanitizeLogError(err));
});

const ALLOWED_PUSH_HOSTS = [
  /^fcm\.googleapis\.com$/,
  /^android\.googleapis\.com$/,
  /^updates\.push\.services\.mozilla\.com$/,
  /^updates-autopush\.stage\.mozaws\.net$/,
  /^web\.push\.apple\.com$/,
  /\.push\.apple\.com$/,
  /\.notify\.windows\.com$/,
];

const WORKER_INSTANCE_ID = randomBytes(8).toString("hex");
const TICK_LOCK_KEY = "apnutri:worker:tick-lock";
const TICK_LOCK_TTL_MS = 55_000;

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
  const user = await prisma.user.findUnique({ where: { id: userId }, select: { deletedAt: true } });
  if (!user || user.deletedAt) return;

  const subs = await prisma.pushSubscription.findMany({ where: { userId } });
  for (const s of subs) {
    try {
      await assertSafeUrl(s.endpoint, {
        allowHttp: false,
        allowPrivate: false,
        allowedHostPatterns: ALLOWED_PUSH_HOSTS,
      });
      await webpush.sendNotification(
        {
          endpoint: s.endpoint,
          keys: { p256dh: decryptSecret(s.p256dh), auth: decryptSecret(s.auth) },
        },
        JSON.stringify({ title, body, url }),
      );
    } catch (err: unknown) {
      const status = (err as { statusCode?: number }).statusCode;
      if (status === 404 || status === 410) {
        await prisma.pushSubscription.delete({ where: { id: s.id } }).catch(() => null);
      }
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
  await sendText(config, phone, fallback).catch((err) => {
    console.warn("[worker:wa] falha no envio:", sanitizeLogError(err));
  });
}

async function reminders() {
  const now = Date.now();
  const in24h = await prisma.appointment.findMany({
    where: {
      status: { in: [AppointmentStatus.SCHEDULED, AppointmentStatus.CONFIRMED] },
      reminder24hSentAt: null,
      start: { gte: new Date(now + 23 * 3600_000), lte: new Date(now + 25 * 3600_000) },
      patient: { deletedAt: null },
    },
    include: { patient: true, type: true },
  });
  for (const a of in24h) {
    const when = formatWhen(a.start);
    const firstName = a.patient.name.split(/\s+/)[0] || "Paciente";
    await notifyWhatsapp(
      a.patient.phone,
      process.env.WA_TEMPLATE_REMINDER_24H,
      [firstName, when],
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
      patient: { deletedAt: null },
    },
    include: { patient: true, type: true },
  });
  for (const a of in2h) {
    const when = formatWhen(a.start);
    const firstName = a.patient.name.split(/\s+/)[0] || "Paciente";
    await notifyWhatsapp(
      a.patient.phone,
      process.env.WA_TEMPLATE_REMINDER_2H,
      [firstName, when],
      `Em cerca de 2 horas: ${a.type.name} (${when}).`,
    );
    await pushUser(a.patientId, "Consulta em breve", `${a.type.name} · ${when}`);
    await prisma.appointment.update({ where: { id: a.id }, data: { reminder2hSentAt: new Date() } });
  }
}

async function dispatchPatientReminders(now = new Date()) {
  await dispatchPatientRemindersWithDeps(now, {
    findActiveReminders: () =>
      prisma.patientReminder.findMany({
        where: {
          active: true,
          patient: {
            deletedAt: null,
            pushSubscriptions: { some: {} },
          },
        },
        include: {
          patient: {
            select: {
              id: true,
              name: true,
              timezone: true,
            },
          },
        },
        take: 500,
      }),
    claimReminder: async (id, expectedLastSentAt, claimedAt) => {
      const res = await prisma.patientReminder.updateMany({
        where: {
          id,
          active: true,
          lastSentAt: expectedLastSentAt,
        },
        data: {
          lastSentAt: claimedAt,
        },
      });
      return res.count;
    },
    sendPush: async (userId, title, body, url) => {
      await pushUser(userId, title, body, url);
    },
  });
}

async function followups() {
  const due = await prisma.followUp.findMany({
    where: {
      status: "pending",
      dueAt: { lte: new Date() },
      patient: { deletedAt: null },
    },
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
    await offerWaitlist(e.typeId, e.nutritionistId);
  }
}

async function offerWaitlist(typeId: string, nutritionistId?: string | null) {
  const entry = await prisma.waitlistEntry.findFirst({
    where: {
      typeId,
      ...(nutritionistId ? { OR: [{ nutritionistId }, { nutritionistId: null }] } : {}),
      status: WaitlistStatus.ACTIVE,
      patient: { deletedAt: null },
    },
    include: { patient: true, type: true },
    orderBy: { createdAt: "asc" },
  });
  if (!entry) return;
  const targetNutritionistId = entry.nutritionistId ?? nutritionistId ?? null;
  const slots = await getAvailableSlots({
    typeId,
    from: new Date(),
    days: 14,
    nutritionistId: targetNutritionistId,
  });
  const slot = slots[0];
  if (!slot) return;
  await prisma.waitlistEntry.update({
    where: { id: entry.id },
    data: { status: WaitlistStatus.OFFERED, offerExpiresAt: new Date(Date.now() + 2 * 3600_000) },
  });
  const when = formatWhen(slot.start);
  const firstName = entry.patient.name.split(/\s+/)[0] || "Paciente";
  await notifyWhatsapp(
    entry.patient.phone,
    process.env.WA_TEMPLATE_WAITLIST,
    [firstName, when],
    `Abriu uma vaga de ${entry.type.name}: ${when}. Você tem 2 horas para agendar no app ou responder aqui.`,
  );
  await pushUser(entry.patientId, "Vaga na lista de espera", when, "/conta/agenda");
}

async function purgeExpiredTokens() {
  const now = new Date();
  await Promise.all([
    prisma.otpCode.deleteMany({ where: { expiresAt: { lt: now } } }).catch(() => null),
    prisma.verification.deleteMany({ where: { expiresAt: { lt: now } } }).catch(() => null),
  ]);
}

const DAILY_HYGIENE_INTERVAL_MS = 24 * 3600_000;
let lastHygieneRunAt = 0;

const TEMP_AUDIO_SWEEP_INTERVAL_MS = 15 * 60_000;
let lastTempAudioSweepAt = 0;

async function cleanupStaleTempAudioFiles(dir: string, maxAgeMs: number): Promise<number> {
  const cutoff = Date.now() - Math.max(0, maxAgeMs);
  let entries;
  try {
    entries = await readdir(dir, { withFileTypes: true });
  } catch {
    return 0;
  }
  let removed = 0;
  for (const entry of entries) {
    if (!entry.isFile()) continue;
    const fullPath = path.join(dir, entry.name);
    try {
      const info = await stat(fullPath);
      if (info.mtimeMs <= cutoff) {
        await unlink(fullPath).catch(() => null);
        removed += 1;
      }
    } catch {
      // Ignore races with active requests
    }
  }
  return removed;
}

async function sweepStaleConsultationTempAudio() {
  if (Date.now() - lastTempAudioSweepAt < TEMP_AUDIO_SWEEP_INTERVAL_MS) return;
  lastTempAudioSweepAt = Date.now();
  const maxAgeMin = Math.max(
    5,
    Number.parseInt(process.env.CONSULTATION_AUDIO_TEMP_MAX_AGE_MIN || "30", 10) || 30,
  );
  const uploadDir = process.env.UPLOAD_DIR || path.join(process.cwd(), "uploads");
  const tempAudioDir = path.resolve(uploadDir, ".tmp", "consultation-audio");
  await cleanupStaleTempAudioFiles(tempAudioDir, maxAgeMin * 60_000).catch(() => null);
}

async function pruneStaleDiskCache(cacheRoot: string, maxAgeMs: number): Promise<number> {
  const cutoff = Date.now() - maxAgeMs;
  let removed = 0;

  async function walk(dir: string, depth: number): Promise<void> {
    if (depth > 3) return;
    let entries;
    try {
      entries = await readdir(dir, { withFileTypes: true });
    } catch {
      return;
    }
    for (const entry of entries) {
      const fullPath = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        await walk(fullPath, depth + 1);
      } else if (entry.isFile()) {
        try {
          const info = await stat(fullPath);
          if (info.mtimeMs < cutoff) {
            await unlink(fullPath).catch(() => null);
            removed += 1;
          }
        } catch {
          // Ignore races with active requests
        }
      }
    }
  }

  await walk(cacheRoot, 0);
  return removed;
}

async function runDailyRetentionHygiene() {
  if (Date.now() - lastHygieneRunAt < DAILY_HYGIENE_INTERVAL_MS) return;
  lastHygieneRunAt = Date.now();

  const retentionDays = Math.max(90, Number.parseInt(process.env.AUDIT_LOG_RETENTION_DAYS || "365", 10) || 365);
  const auditCutoff = new Date(Date.now() - retentionDays * 86_400_000);
  await prisma.auditLog.deleteMany({ where: { createdAt: { lt: auditCutoff } } }).catch((err) => {
    console.warn("[worker:hygiene] falha ao purgar AuditLog antigo:", sanitizeLogError(err));
  });

  const cacheDays = Math.max(7, Number.parseInt(process.env.CACHE_RETENTION_DAYS || "30", 10) || 30);
  const uploadDir = process.env.UPLOAD_DIR || path.join(process.cwd(), "uploads");
  const cacheRoot = path.resolve(uploadDir, ".cache");
  await pruneStaleDiskCache(cacheRoot, cacheDays * 86_400_000).catch(() => null);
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
    access_token: decryptSecret(conn.accessToken),
    refresh_token: decryptSecret(conn.refreshToken),
    expiry_date: conn.expiry.getTime(),
  });
  client.on("tokens", async (tokens) => {
    await prisma.googleCalendarConnection
      .update({
        where: { id: conn.id },
        data: {
          accessToken: tokens.access_token ? encryptSecret(tokens.access_token) : conn.accessToken,
          refreshToken: tokens.refresh_token ? encryptSecret(tokens.refresh_token) : conn.refreshToken,
          expiry: tokens.expiry_date ? new Date(tokens.expiry_date) : conn.expiry,
        },
      })
      .catch(() => null);
  });
  return client;
}

async function pullGoogle() {
  if (Date.now() - lastGooglePullAt < GOOGLE_PULL_INTERVAL_MS) return;
  const connections = await prisma.googleCalendarConnection.findMany({
    where: { user: { deletedAt: null } },
  });
  if (connections.length === 0) return;
  lastGooglePullAt = Date.now();

  const ourIds = new Set(
    (await prisma.appointment.findMany({ where: { googleEventId: { not: null } }, select: { googleEventId: true } })).map(
      (a) => a.googleEventId,
    ),
  );

  for (const conn of connections) {
    const client = createGoogleOAuthClient(conn);
    if (!client) continue;
    const calendar = googleCalendar({ version: "v3", auth: client });
    const timeMin = new Date().toISOString();
    const timeMax = new Date(Date.now() + 60 * 86400000).toISOString();

    const items: Array<{
      id?: string | null;
      status?: string | null;
      summary?: string | null;
      start?: { dateTime?: string | null; date?: string | null };
      end?: { dateTime?: string | null; date?: string | null };
    }> = [];
    let pageToken: string | undefined;
    let pages = 0;
    do {
      const res = await calendar.events.list({
        calendarId: conn.calendarId,
        timeMin,
        timeMax,
        singleEvents: true,
        orderBy: "startTime",
        maxResults: 250,
        ...(pageToken ? { pageToken } : {}),
      });
      if (res.data.items) items.push(...res.data.items);
      pageToken = res.data.nextPageToken || undefined;
      pages++;
    } while (pageToken && pages < 10);

    const validSlots: Array<{ start: Date; end: Date; reason: string; googleEventId: string }> = [];
    for (const ev of items) {
      if (!ev.id || ourIds.has(ev.id) || ev.status === "cancelled") continue;
      const start = ev.start?.dateTime ? new Date(ev.start.dateTime) : ev.start?.date ? new Date(`${ev.start.date}T00:00:00`) : null;
      const end = ev.end?.dateTime ? new Date(ev.end.dateTime) : ev.end?.date ? new Date(`${ev.end.date}T23:59:59`) : null;
      if (!start || !end) continue;
      validSlots.push({ start, end, reason: ev.summary || "Google Calendar", googleEventId: ev.id });
    }

    await prisma.$transaction(async (tx) => {
      await tx.blockedSlot.deleteMany({ where: { source: "google", nutritionistId: conn.userId } });
      if (validSlots.length > 0) {
        await tx.blockedSlot.createMany({
          data: validSlots.map((s) => ({ ...s, source: "google", nutritionistId: conn.userId })),
          skipDuplicates: true,
        });
      }
    });
  }
}

async function upsertGoogleEvent(appointmentId: string) {
  const appt = await prisma.appointment.findUnique({
    where: { id: appointmentId },
    include: { patient: true, type: true },
  });
  if (!appt) return;

  const conn =
    (appt.nutritionistId
      ? await prisma.googleCalendarConnection.findUnique({ where: { userId: appt.nutritionistId } })
      : null) || (await prisma.googleCalendarConnection.findFirst());
  if (!conn) return;
  const client = createGoogleOAuthClient(conn);
  if (!client) return;
  const calendar = googleCalendar({ version: "v3", auth: client });
  // Minimize PII synced to external Google Calendar (LGPD Art. 6 III)
  const firstName = appt.patient.name.split(/\s+/)[0] || "Paciente";
  const body = {
    summary: `${appt.type.name} — ${firstName}`,
    description: `Consulta Apnutri #${appt.id.slice(-6)}`,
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

  const targets: Array<{ id?: string; url: string; secret: string; isInternalN8n?: boolean }> = endpoints
    .filter((ep) => ep.events.includes(event) || ep.events.includes("*"))
    .map((ep) => ({ id: ep.id, url: ep.url, secret: decryptSecret(ep.secret) }));

  if (process.env.N8N_WEBHOOK_URL) {
    const n8nSecret = process.env.N8N_WEBHOOK_SECRET?.trim();
    if (!n8nSecret) {
      console.warn("[worker:webhooks] N8N_WEBHOOK_URL definido sem N8N_WEBHOOK_SECRET; envio ignorado por segurança.");
    } else {
      let isInternalN8n = false;
      try {
        const parsed = new URL(process.env.N8N_WEBHOOK_URL);
        isInternalN8n = parsed.hostname === "n8n";
      } catch {
        isInternalN8n = false;
      }
      targets.push({
        url: process.env.N8N_WEBHOOK_URL,
        secret: n8nSecret,
        isInternalN8n,
      });
    }
  }

  let transientError: Error | null = null;

  for (const t of targets) {
    try {
      await assertSafeUrl(t.url, {
        allowHttp: Boolean(t.isInternalN8n) || process.env.NODE_ENV !== "production",
        allowPrivate: Boolean(t.isInternalN8n),
        allowedHostPatterns: t.isInternalN8n ? [/^n8n$/] : undefined,
      });
    } catch (err) {
      if (t.id) {
        await prisma.webhookEndpoint
          .update({
            where: { id: t.id },
            data: { lastStatus: 0, lastError: sanitizeLogError(err) },
          })
          .catch(() => null);
      }
      continue;
    }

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
        redirect: "error",
      });
      clearTimeout(timeout);
      if (t.id) {
        await prisma.webhookEndpoint
          .update({
            where: { id: t.id },
            data: { lastStatus: res.status, lastError: res.ok ? null : `HTTP ${res.status}` },
          })
          .catch(() => null);
      }
      if (res.status >= 500 || res.status === 429) {
        transientError = new Error(`Webhook HTTP ${res.status}`);
      }
    } catch (err) {
      const safeErr = sanitizeLogError(err);
      if (t.id) {
        await prisma.webhookEndpoint
          .update({
            where: { id: t.id },
            data: { lastStatus: 0, lastError: safeErr },
          })
          .catch(() => null);
      }
      transientError = new Error(safeErr);
    }
  }

  // Rethrow transient failure so BullMQ exponential backoff retries execute
  if (transientError) {
    throw transientError;
  }
}

function boundedConcurrency(envVar: string, fallback: number, max: number): number {
  const parsed = Number.parseInt(process.env[envVar] || "", 10);
  if (!Number.isFinite(parsed) || parsed < 1) return fallback;
  return Math.min(max, parsed);
}

const WORKER_LOCK_DURATION_MS = 60_000;

const workers = [
  new Worker("calendar", async (job) => upsertGoogleEvent(job.data.appointmentId), {
    connection,
    concurrency: boundedConcurrency("WORKER_CONCURRENCY_CALENDAR", 2, 4),
    lockDuration: WORKER_LOCK_DURATION_MS,
  }),
  new Worker("waitlist", async (job) => offerWaitlist(job.data.typeId, job.data.nutritionistId), {
    connection,
    concurrency: boundedConcurrency("WORKER_CONCURRENCY_WAITLIST", 2, 4),
    lockDuration: WORKER_LOCK_DURATION_MS,
  }),
  new Worker(
    "push",
    async (job) => {
      await pushUser(job.data.userId, job.data.title, job.data.body, job.data.url);
    },
    {
      connection,
      concurrency: boundedConcurrency("WORKER_CONCURRENCY_PUSH", 5, 10),
      limiter: { max: 30, duration: 10_000 },
      lockDuration: WORKER_LOCK_DURATION_MS,
    },
  ),
  new Worker(
    "webhooks",
    async (job) => {
      await dispatchWebhooks(String(job.data.event), (job.data.payload || {}) as Record<string, unknown>);
    },
    {
      connection,
      concurrency: boundedConcurrency("WORKER_CONCURRENCY_WEBHOOKS", 5, 10),
      limiter: { max: 20, duration: 10_000 },
      lockDuration: WORKER_LOCK_DURATION_MS,
    },
  ),
];

for (const w of workers) {
  w.on("error", (err) => {
    console.error(`[worker:${w.name}] erro:`, sanitizeLogError(err));
  });
  w.on("failed", (job, err) => {
    console.error(`[worker:${w.name}] job ${job?.id || "?"} falhou:`, sanitizeLogError(err));
  });
}

const HEARTBEAT_FILE = process.env.WORKER_HEARTBEAT_FILE || "/tmp/apnutri-worker-heartbeat";

async function writeHeartbeat() {
  // Verify both Redis and Postgres are alive before reporting healthy
  const pong = await connection.ping().catch(() => null);
  if (pong !== "PONG") return;
  await prisma.$queryRaw`SELECT 1`;
  await writeFile(HEARTBEAT_FILE, String(Date.now()), { mode: 0o600 }).catch(() => null);
}

let tickPromise: Promise<void> | null = null;

async function tick() {
  if (tickPromise) return;
  const run = (async () => {
    // Distributed lock prevents duplicate notifications across overlapping ticks or multi-replica deployments
    const acquired = await connection
      .set(TICK_LOCK_KEY, WORKER_INSTANCE_ID, "PX", TICK_LOCK_TTL_MS, "NX")
      .catch(() => null);
    if (acquired !== "OK") {
      await writeHeartbeat().catch(() => null);
      return;
    }

    try {
      await reminders();
      await dispatchPatientReminders(new Date());
      await followups();
      await expireWaitlist();
      await purgeExpiredTokens();
      await sweepStaleConsultationTempAudio();
      await runDailyRetentionHygiene();
      await pullGoogle().catch((e) => console.error("[worker:google]", sanitizeLogError(e)));
      await writeHeartbeat();
    } catch (e) {
      console.error("[worker:tick]", sanitizeLogError(e));
    } finally {
      // Release lock only if still owned by this instance
      await connection
        .eval(
          'if redis.call("get", KEYS[1]) == ARGV[1] then return redis.call("del", KEYS[1]) else return 0 end',
          1,
          TICK_LOCK_KEY,
          WORKER_INSTANCE_ID,
        )
        .catch(() => null);
    }
  })();

  tickPromise = run.finally(() => {
    tickPromise = null;
  });
  await tickPromise;
}

console.log("Apnutri worker iniciado");
void writeHeartbeat().catch(() => null);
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

  const forceTimer = setTimeout(() => {
    console.error("[worker] timeout no graceful shutdown, forçando saída.");
    process.exit(1);
  }, 15_000);
  forceTimer.unref();

  await Promise.allSettled([
    tickPromise || Promise.resolve(),
    ...workers.map((w) => w.close()),
  ]);
  await connection.quit().catch(() => connection.disconnect());
  await prisma.$disconnect().catch(() => null);
  clearTimeout(forceTimer);
  process.exit(0);
}

process.on("SIGTERM", () => {
  void shutdown("SIGTERM");
});
process.on("SIGINT", () => {
  void shutdown("SIGINT");
});
