import { auth, calendar as googleCalendar } from "@googleapis/calendar";
import { prisma } from "@apnutri/db";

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
    access_token: conn.accessToken,
    refresh_token: conn.refreshToken,
    expiry_date: conn.expiry.getTime(),
  });
  client.on("tokens", async (tokens) => {
    await prisma.googleCalendarConnection.update({
      where: { userId },
      data: {
        accessToken: tokens.access_token || conn.accessToken,
        refreshToken: tokens.refresh_token || conn.refreshToken,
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
  const admin = await prisma.user.findFirst({ where: { role: "ADMIN" } });
  if (!admin) return;
  const conn = await prisma.googleCalendarConnection.findUnique({ where: { userId: admin.id } });
  if (!conn) return;

  const { calendar } = await authedCalendar(admin.id);
  const tz = process.env.TZ || "America/Sao_Paulo";
  const body = {
    summary: `${appt.type.name} — ${appt.patient.name}`,
    description: `Apnutri\nPaciente: ${appt.patient.name}\n${appt.notes || ""}`,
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
  const res = await calendar.events.list({
    calendarId: conn.calendarId,
    timeMin,
    timeMax,
    singleEvents: true,
    orderBy: "startTime",
    maxResults: 250,
  });

  const ourIds = new Set(
    (
      await prisma.appointment.findMany({
        where: { googleEventId: { not: null } },
        select: { googleEventId: true },
      })
    ).map((a) => a.googleEventId),
  );

  await prisma.blockedSlot.deleteMany({ where: { source: "google" } });

  for (const ev of res.data.items || []) {
    if (!ev.id || ourIds.has(ev.id)) continue;
    if (ev.status === "cancelled") continue;
    const start = ev.start?.dateTime ? new Date(ev.start.dateTime) : ev.start?.date ? new Date(`${ev.start.date}T00:00:00`) : null;
    const end = ev.end?.dateTime ? new Date(ev.end.dateTime) : ev.end?.date ? new Date(`${ev.end.date}T23:59:59`) : null;
    if (!start || !end) continue;
    await prisma.blockedSlot.upsert({
      where: { googleEventId: ev.id },
      update: { start, end, reason: ev.summary || "Google Calendar" },
      create: {
        start,
        end,
        reason: ev.summary || "Google Calendar",
        googleEventId: ev.id,
        source: "google",
      },
    });
  }
}
