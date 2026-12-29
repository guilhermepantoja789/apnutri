import { AppointmentStatus, Role } from "@prisma/client";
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

export interface ActiveProfessional {
  id: string;
  name: string;
  email: string;
  role: Role;
}

type ProfessionalLookupDb = Pick<typeof prisma, "user">;

export async function listActiveProfessionals(
  db: ProfessionalLookupDb = prisma,
): Promise<ActiveProfessional[]> {
  return db.user.findMany({
    where: {
      deletedAt: null,
      role: { in: [Role.ADMIN, Role.NUTRITIONIST] },
    },
    select: {
      id: true,
      name: true,
      email: true,
      role: true,
    },
    orderBy: [{ createdAt: "asc" }],
  });
}

export async function resolveDefaultNutritionistId(
  db: ProfessionalLookupDb = prisma,
): Promise<string | null> {
  const professionals = await listActiveProfessionals(db);
  return professionals[0]?.id ?? null;
}

function buildNutritionistFilter(
  nutritionistId?: string | null,
  includeUnassignedFallback = false,
): { nutritionistId: string } | { OR: Array<{ nutritionistId: string | null }> } | Record<string, never> {
  if (!nutritionistId) return {};
  if (includeUnassignedFallback) {
    return { OR: [{ nutritionistId }, { nutritionistId: null }] };
  }
  return { nutritionistId };
}

type SchedulingDb = Pick<typeof prisma, "appointment" | "blockedSlot">;

export async function isSlotAvailable(
  opts: {
    start: Date;
    end: Date;
    excludeAppointmentId?: string;
    nutritionistId?: string | null;
    includeUnassignedFallback?: boolean;
  },
  db: SchedulingDb = prisma,
): Promise<boolean> {
  const ownerFilter = buildNutritionistFilter(
    opts.nutritionistId,
    Boolean(opts.includeUnassignedFallback),
  );

  const [busy, blocked] = await Promise.all([
    db.appointment.findFirst({
      where: {
        start: { lt: opts.end },
        end: { gt: opts.start },
        status: { in: SLOT_BLOCKING_STATUSES },
        ...ownerFilter,
        ...(opts.excludeAppointmentId ? { id: { not: opts.excludeAppointmentId } } : {}),
      },
      select: { id: true },
    }),
    db.blockedSlot.findFirst({
      where: {
        start: { lt: opts.end },
        end: { gt: opts.start },
        ...ownerFilter,
      },
      select: { id: true },
    }),
  ]);
  return !busy && !blocked;
}

export type Slot = { start: Date; end: Date; label: string; nutritionistId?: string | null };

type AvailableSlotsDb = Pick<
  typeof prisma,
  "appointmentType" | "availabilityRule" | "appointment" | "blockedSlot"
>;

export async function getAvailableSlots(
  opts: {
    typeId: string;
    from: Date;
    days?: number;
    excludeAppointmentId?: string;
    nutritionistId?: string | null;
    includeUnassignedFallback?: boolean;
    now?: Date;
  },
  db: AvailableSlotsDb = prisma,
) {
  const type = await db.appointmentType.findUnique({ where: { id: opts.typeId } });
  if (!type || !type.active || type.durationMin <= 0) return [] as Slot[];
  const stepMin = type.durationMin + Math.max(0, type.bufferMin);
  if (stepMin <= 0) return [] as Slot[];

  const days = Math.min(90, Math.max(1, Math.floor(opts.days ?? 14)));
  const to = new Date(opts.from.getTime() + days * 86400000);
  const ownerFilter = buildNutritionistFilter(
    opts.nutritionistId,
    Boolean(opts.includeUnassignedFallback),
  );

  const [rules, busy, blocked] = await Promise.all([
    db.availabilityRule.findMany({
      where: ownerFilter,
    }),
    db.appointment.findMany({
      where: {
        start: { lt: to },
        end: { gt: opts.from },
        status: { in: SLOT_BLOCKING_STATUSES },
        ...ownerFilter,
        ...(opts.excludeAppointmentId ? { id: { not: opts.excludeAppointmentId } } : {}),
      },
      select: { start: true, end: true },
    }),
    db.blockedSlot.findMany({
      where: {
        start: { lt: to },
        end: { gt: opts.from },
        ...ownerFilter,
      },
    }),
  ]);

  const slots: Slot[] = [];
  const now = opts.now ?? new Date();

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
            nutritionistId: opts.nutritionistId ?? null,
          });
        }
      }
    }
  }
  return slots;
}

export async function listOpenDays(
  typeId: string,
  days = 14,
  nutritionistId?: string | null,
  includeUnassignedFallback = false,
) {
  const slots = await getAvailableSlots({
    typeId,
    from: new Date(),
    days,
    nutritionistId,
    includeUnassignedFallback,
  });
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
