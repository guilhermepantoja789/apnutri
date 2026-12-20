import { AppointmentStatus } from "@prisma/client";
import { prisma } from "./client";

const TZ = process.env.TZ || "America/Sao_Paulo";
const formatterCache = new Map<string, Intl.DateTimeFormat>();

function getTzFormatter(timeZone: string) {
  let fmt = formatterCache.get(timeZone);
  if (!fmt) {
    fmt = new Intl.DateTimeFormat("en-CA", {
      timeZone,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      hourCycle: "h23",
    });
    formatterCache.set(timeZone, fmt);
  }
  return fmt;
}

export function minutesToLabel(min: number) {
  const h = Math.floor(min / 60);
  const m = min % 60;
  return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`;
}

export function dateInTimeZone(date: Date, timeZone = TZ) {
  const fmt = getTzFormatter(timeZone);
  const parts = Object.fromEntries(fmt.formatToParts(date).map((p) => [p.type, p.value]));
  return {
    ymd: `${parts.year}-${parts.month}-${parts.day}`,
    hour: Number(parts.hour),
    minute: Number(parts.minute),
    weekday: new Date(`${parts.year}-${parts.month}-${parts.day}T12:00:00Z`).getUTCDay(),
  };
}

function zonedDate(ymd: string, minutes: number, timeZone = TZ) {
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  const desiredUtcMs = Date.UTC(
    Number(ymd.slice(0, 4)),
    Number(ymd.slice(5, 7)) - 1,
    Number(ymd.slice(8, 10)),
    h,
    m,
    0,
  );
  // First estimate using UTC timestamp, then compute full date+time delta (handles UTC midnight crossings)
  let guess = new Date(desiredUtcMs);
  for (let i = 0; i < 2; i++) {
    const local = dateInTimeZone(guess, timeZone);
    const localAsUtcMs = Date.UTC(
      Number(local.ymd.slice(0, 4)),
      Number(local.ymd.slice(5, 7)) - 1,
      Number(local.ymd.slice(8, 10)),
      local.hour,
      local.minute,
      0,
    );
    const diffMs = desiredUtcMs - localAsUtcMs;
    if (diffMs === 0) break;
    guess = new Date(guess.getTime() + diffMs);
  }
  return guess;
}

function overlaps(aStart: Date, aEnd: Date, bStart: Date, bEnd: Date) {
  return aStart < bEnd && aEnd > bStart;
}

export const SLOT_BLOCKING_STATUSES: AppointmentStatus[] = [
  AppointmentStatus.SCHEDULED,
  AppointmentStatus.CONFIRMED,
];

export function isSlotBlockingStatus(status: AppointmentStatus): boolean {
  return SLOT_BLOCKING_STATUSES.includes(status);
}

type SchedulingDb = Pick<typeof prisma, "appointment" | "blockedSlot">;

export async function isSlotAvailable(
  opts: { start: Date; end: Date; excludeAppointmentId?: string },
  db: SchedulingDb = prisma,
): Promise<boolean> {
  const [busy, blocked] = await Promise.all([
    db.appointment.findFirst({
      where: {
        start: { lt: opts.end },
        end: { gt: opts.start },
        status: { in: SLOT_BLOCKING_STATUSES },
        ...(opts.excludeAppointmentId ? { id: { not: opts.excludeAppointmentId } } : {}),
      },
      select: { id: true },
    }),
    db.blockedSlot.findFirst({
      where: {
        start: { lt: opts.end },
        end: { gt: opts.start },
      },
      select: { id: true },
    }),
  ]);
  return !busy && !blocked;
}

export type Slot = { start: Date; end: Date; label: string };

export async function getAvailableSlots(opts: {
  typeId: string;
  from: Date;
  days?: number;
  excludeAppointmentId?: string;
}) {
  const type = await prisma.appointmentType.findUnique({ where: { id: opts.typeId } });
  if (!type || !type.active || type.durationMin <= 0) return [] as Slot[];
  const stepMin = type.durationMin + Math.max(0, type.bufferMin);
  if (stepMin <= 0) return [] as Slot[];

  const days = Math.min(90, Math.max(1, Math.floor(opts.days ?? 14)));
  const to = new Date(opts.from.getTime() + days * 86400000);
  const rules = await prisma.availabilityRule.findMany();
  const busy = await prisma.appointment.findMany({
    where: {
      start: { lt: to },
      end: { gt: opts.from },
      status: { in: SLOT_BLOCKING_STATUSES },
      ...(opts.excludeAppointmentId ? { id: { not: opts.excludeAppointmentId } } : {}),
    },
    select: { start: true, end: true },
  });
  const blocked = await prisma.blockedSlot.findMany({
    where: { start: { lt: to }, end: { gt: opts.from } },
  });

  const slots: Slot[] = [];
  const now = new Date();

  for (let d = 0; d < days; d++) {
    const day = new Date(opts.from.getTime() + d * 86400000);
    const { ymd, weekday } = dateInTimeZone(day);
    const dayRules = rules.filter((r) => r.weekday === weekday);
    for (const rule of dayRules) {
      for (let t = rule.startMin; t + type.durationMin <= rule.endMin; t += stepMin) {
        const start = zonedDate(ymd, t);
        const end = zonedDate(ymd, t + type.durationMin);
        if (start <= now) continue;
        const taken =
          busy.some((b) => overlaps(start, end, b.start, b.end)) ||
          blocked.some((b) => overlaps(start, end, b.start, b.end));
        if (!taken) {
          slots.push({
            start,
            end,
            label: `${ymd} ${minutesToLabel(t)}`,
          });
        }
      }
    }
  }
  return slots;
}

export async function listOpenDays(typeId: string, days = 14) {
  const slots = await getAvailableSlots({ typeId, from: new Date(), days });
  const map = new Map<string, number>();
  for (const s of slots) {
    const day = s.label.slice(0, 10);
    map.set(day, (map.get(day) || 0) + 1);
  }
  return [...map.entries()].map(([date, count]) => ({ date, count }));
}

export function formatBRL(cents: number) {
  return (cents / 100).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
}

export function formatWhen(date: Date) {
  return new Intl.DateTimeFormat("pt-BR", {
    timeZone: TZ,
    weekday: "short",
    day: "2-digit",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
  }).format(date);
}
