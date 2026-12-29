import { auth, calendar as googleCalendar } from "@googleapis/calendar";
import { decryptSecret, encryptSecret, prisma } from "@apnutri/db";

export function googleClient() {
  const clientId = process.env.GOOGLE_CLIENT_ID;
  const clientSecret = process.env.GOOGLE_CLIENT_SECRET;
  const redirectUri = process.env.GOOGLE_REDIRECT_URI;
  if (!clientId || !clientSecret || !redirectUri) return null;
  return new auth.OAuth2(clientId, clientSecret, redirectUri);
}

export function googleAuthUrl(state: string) {
  const client = googleClient();
  if (!client) return null;
  return client.generateAuthUrl({
    access_type: "offline",
    prompt: "consent",
    scope: ["https://www.googleapis.com/auth/calendar"],
    state,
  });
}

async function authedCalendar(userId: string) {
  const client = googleClient();
  if (!client) throw new Error("Google OAuth não configurado");
  const conn = await prisma.googleCalendarConnection.findUnique({ where: { userId } });
  if (!conn) throw new Error("Google Calendar não conectado");
  client.setCredentials({
    access_token: decryptSecret(conn.accessToken),
    refresh_token: decryptSecret(conn.refreshToken),
    expiry_date: conn.expiry.getTime(),
  });
  client.on("tokens", async (tokens) => {
    await prisma.googleCalendarConnection.update({
      where: { userId },
      data: {
        accessToken: tokens.access_token ? encryptSecret(tokens.access_token) : conn.accessToken,
        refreshToken: tokens.refresh_token ? encryptSecret(tokens.refresh_token) : conn.refreshToken,
        expiry: tokens.expiry_date ? new Date(tokens.expiry_date) : conn.expiry,
      },
    });
  });
  return { calendar: googleCalendar({ version: "v3", auth: client }), conn };
}

export async function upsertAppointmentEvent(appointmentId: string) {
  const appt = await prisma.appointment.findUnique({
    where: { id: appointmentId },
    include: { patient: true, type: true },
  });
  if (!appt) return;

  // Prefer the assigned professional's Google Calendar; fallback to first connected admin for legacy appointments
  let ownerUserId = appt.nutritionistId;
  let conn = ownerUserId
    ? await prisma.googleCalendarConnection.findUnique({ where: { userId: ownerUserId } })
    : null;

  if (!conn) {
    const admin = await prisma.user.findFirst({ where: { role: "ADMIN", deletedAt: null } });
    if (admin) {
      ownerUserId = admin.id;
      conn = await prisma.googleCalendarConnection.findUnique({ where: { userId: admin.id } });
    }
  }
  if (!conn || !ownerUserId) return;

  const { calendar } = await authedCalendar(ownerUserId);
  const tz = process.env.TZ || "America/Sao_Paulo";
  // Minimize PII/PHI synced to external Google Calendar (LGPD Art. 6 III / Art. 11)
  const firstName = appt.patient.name.split(/\s+/)[0] || "Paciente";
  const body = {
    summary: `${appt.type.name} — ${firstName}`,
    description: `Consulta Apnutri #${appt.id.slice(-6)}`,
    start: { dateTime: appt.start.toISOString(), timeZone: tz },
    end: { dateTime: appt.end.toISOString(), timeZone: tz },
  };

  if (appt.status === "CANCELLED" && appt.googleEventId) {
    await calendar.events.delete({ calendarId: conn.calendarId, eventId: appt.googleEventId }).catch(() => null);
    await prisma.appointment.update({ where: { id: appt.id }, data: { googleEventId: null } });
    return;
  }

  if (appt.googleEventId) {
    await calendar.events.patch({
      calendarId: conn.calendarId,
      eventId: appt.googleEventId,
      requestBody: body,
    });
  } else {
    const created = await calendar.events.insert({ calendarId: conn.calendarId, requestBody: body });
    if (created.data.id) {
      await prisma.appointment.update({ where: { id: appt.id }, data: { googleEventId: created.data.id } });
    }
  }
}

export async function pullBusyFromGoogle(adminUserId: string) {
  const { calendar, conn } = await authedCalendar(adminUserId);
  const timeMin = new Date().toISOString();
  const timeMax = new Date(Date.now() + 60 * 86400000).toISOString();
  const items: Array<{ id?: string | null; status?: string | null; summary?: string | null; start?: { dateTime?: string | null; date?: string | null }; end?: { dateTime?: string | null; date?: string | null } }> = [];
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

  const ourIds = new Set(
    (
      await prisma.appointment.findMany({
        where: { googleEventId: { not: null } },
        select: { googleEventId: true },
      })
    ).map((a) => a.googleEventId),
  );

  const validSlots: Array<{ start: Date; end: Date; reason: string; googleEventId: string }> = [];
  for (const ev of items) {
    if (!ev.id || ourIds.has(ev.id) || ev.status === "cancelled") continue;
    const start = ev.start?.dateTime ? new Date(ev.start.dateTime) : ev.start?.date ? new Date(`${ev.start.date}T00:00:00`) : null;
    const end = ev.end?.dateTime ? new Date(ev.end.dateTime) : ev.end?.date ? new Date(`${ev.end.date}T23:59:59`) : null;
    if (!start || !end) continue;
    validSlots.push({ start, end, reason: ev.summary || "Google Calendar", googleEventId: ev.id });
  }

  await prisma.$transaction(async (tx) => {
    await tx.blockedSlot.deleteMany({ where: { source: "google", nutritionistId: adminUserId } });
    if (validSlots.length > 0) {
      await tx.blockedSlot.createMany({
        data: validSlots.map((s) => ({ ...s, source: "google", nutritionistId: adminUserId })),
        skipDuplicates: true,
      });
    }
  });
}
