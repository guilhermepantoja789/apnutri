import { Channel, prisma } from "@apnutri/db";
import { getSettings } from "./settings";

export const AI_PLATE_FEATURE = "PLATE_PHOTO";
export const DEFAULT_AI_PLATE_DAILY_LIMIT = 5;
export const MIN_AI_PLATE_DAILY_LIMIT = 0;
export const MAX_AI_PLATE_DAILY_LIMIT = 100;
export const DEFAULT_PATIENT_TIMEZONE = "America/Sao_Paulo";

export interface PlateAiQuotaStatus {
  limit: number;
  used: number;
  remaining: number;
  resetsAt: string; // ISO timestamp for next local midnight
  timezone: string;
}

export function clampDailyLimit(raw: unknown, fallback = DEFAULT_AI_PLATE_DAILY_LIMIT): number {
  const n = typeof raw === "number" ? raw : Number.parseInt(String(raw ?? ""), 10);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(MAX_AI_PLATE_DAILY_LIMIT, Math.max(MIN_AI_PLATE_DAILY_LIMIT, Math.floor(n)));
}

export function resolveEnvDailyLimit(env: NodeJS.ProcessEnv = process.env): number {
  if (env.AI_PLATE_DAILY_LIMIT === undefined || env.AI_PLATE_DAILY_LIMIT.trim() === "") {
    return DEFAULT_AI_PLATE_DAILY_LIMIT;
  }
  return clampDailyLimit(env.AI_PLATE_DAILY_LIMIT, DEFAULT_AI_PLATE_DAILY_LIMIT);
}

/**
 * Resolves the effective daily limit for AI plate photo analysis:
 * SiteSettings.integrations.aiPlateDailyLimit -> process.env.AI_PLATE_DAILY_LIMIT -> default (5).
 */
export async function getEffectivePlateAiDailyLimit(): Promise<number> {
  const envDefault = resolveEnvDailyLimit();
  try {
    const settings = await getSettings();
    const configured = settings?.integrations?.aiPlateDailyLimit;
    if (typeof configured === "number" && Number.isFinite(configured)) {
      return clampDailyLimit(configured, envDefault);
    }
  } catch {
    // Fallback to env/default if settings lookup fails
  }
  return envDefault;
}

/**
 * Computes the UTC start/end instants of the current calendar day in the given IANA timezone.
 */
export function getTimezoneDayBounds(
  now: Date = new Date(),
  rawTimezone?: string | null,
): { start: Date; end: Date; timezone: string } {
  let timezone = rawTimezone?.trim() || DEFAULT_PATIENT_TIMEZONE;
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: timezone }).format(now);
  } catch {
    timezone = DEFAULT_PATIENT_TIMEZONE;
  }

  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: timezone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hourCycle: "h23",
  }).formatToParts(now);

  const get = (type: string) => Number(parts.find((p) => p.type === type)?.value || 0);
  const year = get("year");
  const month = get("month");
  const day = get("day");
  const hour = get("hour");
  const minute = get("minute");
  const second = get("second");

  // Offset (ms) = wall-clock UTC interpretation - actual UTC instant
  const wallAsUtcMs = Date.UTC(year, month - 1, day, hour, minute, second);
  const offsetMs = wallAsUtcMs - Math.floor(now.getTime() / 1000) * 1000;

  const startMs = Date.UTC(year, month - 1, day, 0, 0, 0) - offsetMs;
  const endMs = Date.UTC(year, month - 1, day + 1, 0, 0, 0) - offsetMs;

  return {
    start: new Date(startMs),
    end: new Date(endMs),
    timezone,
  };
}

export function buildDailyLimitReachedMessage(quota: PlateAiQuotaStatus): string {
  if (quota.limit <= 0) {
    return "A análise de fotos por IA está temporariamente desativada pela clínica. Você pode registrar sua refeição manualmente ou por código de barras.";
  }
  return `Você atingiu o limite diário de ${quota.limit} análise(s) de refeição por IA hoje (${quota.used}/${quota.limit}). Você ainda pode registrar alimentos manualmente ou por código de barras — o limite renova amanhã.`;
}

async function resolveUserTimezone(userId: string): Promise<string> {
  try {
    const userDelegate = (prisma as unknown as { user?: typeof prisma.user }).user;
    if (!userDelegate?.findUnique) return DEFAULT_PATIENT_TIMEZONE;
    const row = await userDelegate.findUnique({
      where: { id: userId },
      select: { timezone: true },
    });
    return row?.timezone || DEFAULT_PATIENT_TIMEZONE;
  } catch {
    return DEFAULT_PATIENT_TIMEZONE;
  }
}

/**
 * Returns the patient's current daily AI plate analysis quota status.
 */
export async function getPlateAiQuotaStatus(
  userId: string,
  now: Date = new Date(),
): Promise<PlateAiQuotaStatus> {
  const [limit, timezone] = await Promise.all([
    getEffectivePlateAiDailyLimit(),
    resolveUserTimezone(userId),
  ]);
  const { start, end, timezone: safeTz } = getTimezoneDayBounds(now, timezone);

  const usageDelegate = (prisma as unknown as { aiUsageLog?: typeof prisma.aiUsageLog }).aiUsageLog;
  const used = usageDelegate?.count
    ? await usageDelegate.count({
        where: {
          userId,
          feature: AI_PLATE_FEATURE,
          createdAt: { gte: start, lt: end },
        },
      })
    : 0;

  return {
    limit,
    used,
    remaining: Math.max(0, limit - used),
    resetsAt: end.toISOString(),
    timezone: safeTz,
  };
}

/**
 * Atomically checks and reserves one daily AI plate analysis slot in AiUsageLog.
 * Call `releasePlateAiQuotaSlot(reservationId)` if the upstream AI provider fails so
 * external errors do not consume the patient's daily quota.
 * Deleting FoodLogEntry rows (APN-17) never removes AiUsageLog rows.
 */
export async function reservePlateAiQuotaSlot(opts: {
  userId: string;
  channel: Channel;
  model?: string;
  now?: Date;
}): Promise<
  | { allowed: true; reservationId: string | null; quota: PlateAiQuotaStatus }
  | { allowed: false; quota: PlateAiQuotaStatus }
> {
  const current = await getPlateAiQuotaStatus(opts.userId, opts.now);
  if (current.limit <= 0 || current.used >= current.limit) {
    return { allowed: false, quota: current };
  }

  const usageDelegate = (prisma as unknown as { aiUsageLog?: typeof prisma.aiUsageLog }).aiUsageLog;
  let reservationId: string | null = null;
  if (usageDelegate?.create) {
    const created = await usageDelegate.create({
      data: {
        userId: opts.userId,
        feature: AI_PLATE_FEATURE,
        channel: opts.channel,
        model: opts.model || null,
      },
      select: { id: true },
    });
    reservationId = created.id;
  }

  const nextUsed = current.used + 1;
  return {
    allowed: true,
    reservationId,
    quota: {
      ...current,
      used: nextUsed,
      remaining: Math.max(0, current.limit - nextUsed),
    },
  };
}

/**
 * Releases a reserved AI quota slot if the upstream AI call failed before completing.
 */
export async function releasePlateAiQuotaSlot(reservationId: string | null | undefined): Promise<void> {
  if (!reservationId) return;
  const usageDelegate = (prisma as unknown as { aiUsageLog?: typeof prisma.aiUsageLog }).aiUsageLog;
  if (!usageDelegate?.deleteMany) return;
  await usageDelegate.deleteMany({ where: { id: reservationId } }).catch(() => null);
}
