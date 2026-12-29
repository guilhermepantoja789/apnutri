const DEFAULT_TIMEZONE = "America/Sao_Paulo";
const HHMM_RE = /^([01]\d|2[0-3]):([0-5]\d)$/;
const YMD_RE = /^(\d{4})-(\d{2})-(\d{2})$/;
const FIXED_TIME_CATCHUP_MIN = 5;

export interface LocalDateParts {
  ymd: string;
  hour: number;
  minute: number;
  minutesOfDay: number;
  hhmm: string;
}

export interface GoalStreakSummary {
  currentStreak: number;
  longestStreak: number;
  completedToday: boolean;
  last7DaysCount: number;
  last14DaysRate: number;
}

export interface ReminderScheduleInput {
  active: boolean;
  kind?: string;
  times?: string[] | null;
  intervalMin?: number | null;
  windowStart?: string | null;
  windowEnd?: string | null;
  quietStart?: string | null;
  quietEnd?: string | null;
  lastSentAt?: Date | string | null;
}

export interface ReminderTriggerDecision {
  due: boolean;
  slotKey?: string;
  reason: string;
}

export interface BehavioralDiaryEntryInput {
  hungerBefore?: number | null;
  satietyAfter?: number | null;
  mood?: string | null;
  symptoms?: string[] | null;
  adherence?: string | null;
}

export interface BehavioralDiarySummary {
  totalEntries: number;
  behavioralEntries: number;
  avgHungerBefore: number | null;
  avgSatietyAfter: number | null;
  moodCounts: Array<{ mood: string; count: number }>;
  topSymptoms: Array<{ symptom: string; count: number }>;
  adherenceCounts: {
    ON_PLAN: number;
    PARTIAL: number;
    OFF_PLAN: number;
    total: number;
    onPlanPct: number | null;
  };
}

export function resolveSafeTimezone(timezone?: string | null): string {
  const candidate = (timezone || "").trim();
  if (!candidate) return DEFAULT_TIMEZONE;
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: candidate }).format(new Date());
    return candidate;
  } catch {
    return DEFAULT_TIMEZONE;
  }
}

export function getLocalDateParts(date: Date, timezone?: string | null): LocalDateParts {
  const tz = resolveSafeTimezone(timezone);
  const formatter = new Intl.DateTimeFormat("en-CA", {
    timeZone: tz,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  });
  const parts = formatter.formatToParts(date);
  const get = (type: string) => parts.find((p) => p.type === type)?.value ?? "00";
  const year = get("year");
  const month = get("month");
  const day = get("day");
  let hour = Number.parseInt(get("hour"), 10);
  if (hour === 24) hour = 0;
  const minute = Number.parseInt(get("minute"), 10);
  const hh = String(hour).padStart(2, "0");
  const mm = String(minute).padStart(2, "0");
  return {
    ymd: `${year}-${month}-${day}`,
    hour,
    minute,
    minutesOfDay: hour * 60 + minute,
    hhmm: `${hh}:${mm}`,
  };
}

export function parseHhmmToMinutes(hhmm?: string | null): number | null {
  if (!hhmm) return null;
  const trimmed = hhmm.trim();
  const match = HHMM_RE.exec(trimmed);
  if (!match) return null;
  return Number.parseInt(match[1], 10) * 60 + Number.parseInt(match[2], 10);
}

function parseYmdToUtcDayNumber(ymd: string): number | null {
  const match = YMD_RE.exec(ymd.trim());
  if (!match) return null;
  const year = Number.parseInt(match[1], 10);
  const month = Number.parseInt(match[2], 10);
  const day = Number.parseInt(match[3], 10);
  const utc = Date.UTC(year, month - 1, day);
  const dt = new Date(utc);
  if (
    dt.getUTCFullYear() !== year ||
    dt.getUTCMonth() !== month - 1 ||
    dt.getUTCDate() !== day
  ) {
    return null;
  }
  return Math.floor(utc / 86_400_000);
}

export function shiftYmd(ymd: string, deltaDays: number): string {
  const dayNum = parseYmdToUtcDayNumber(ymd);
  if (dayNum === null) return ymd;
  return new Date((dayNum + deltaDays) * 86_400_000).toISOString().slice(0, 10);
}

export function computeGoalStreak(completedDates: string[], todayYmd: string): GoalStreakSummary {
  const todayDayNum = parseYmdToUtcDayNumber(todayYmd);
  if (todayDayNum === null) {
    return {
      currentStreak: 0,
      longestStreak: 0,
      completedToday: false,
      last7DaysCount: 0,
      last14DaysRate: 0,
    };
  }

  const daySet = new Set<number>();
  for (const raw of completedDates) {
    const num = parseYmdToUtcDayNumber(raw);
    if (num !== null) daySet.add(num);
  }

  const completedToday = daySet.has(todayDayNum);

  // Current streak counts consecutive days ending today, or ending yesterday if today is not yet checked in
  let currentStreak = 0;
  let cursor = completedToday ? todayDayNum : todayDayNum - 1;
  while (daySet.has(cursor)) {
    currentStreak += 1;
    cursor -= 1;
  }

  // Longest streak across all recorded completed dates
  const sortedDays = [...daySet].sort((a, b) => a - b);
  let longestStreak = 0;
  let run = 0;
  let prevDay: number | null = null;
  for (const day of sortedDays) {
    if (prevDay !== null && day === prevDay + 1) {
      run += 1;
    } else {
      run = 1;
    }
    if (run > longestStreak) longestStreak = run;
    prevDay = day;
  }

  let last7DaysCount = 0;
  for (let i = 0; i < 7; i++) {
    if (daySet.has(todayDayNum - i)) last7DaysCount += 1;
  }

  let last14DaysCount = 0;
  for (let i = 0; i < 14; i++) {
    if (daySet.has(todayDayNum - i)) last14DaysCount += 1;
  }

  return {
    currentStreak,
    longestStreak,
    completedToday,
    last7DaysCount,
    last14DaysRate: Math.round((last14DaysCount / 14) * 100),
  };
}

export function isWithinQuietHours(
  minutesOfDay: number,
  quietStart?: string | null,
  quietEnd?: string | null,
): boolean {
  const start = parseHhmmToMinutes(quietStart);
  const end = parseHhmmToMinutes(quietEnd);
  if (start === null || end === null || start === end) return false;

  if (start < end) {
    return minutesOfDay >= start && minutesOfDay < end;
  }
  // Overnight wrap (e.g., 22:00 to 07:00)
  return minutesOfDay >= start || minutesOfDay < end;
}

function isInsideActiveWindow(
  minutesOfDay: number,
  windowStart?: string | null,
  windowEnd?: string | null,
): boolean {
  const start = parseHhmmToMinutes(windowStart);
  const end = parseHhmmToMinutes(windowEnd);
  if (start === null && end === null) return true;
  if (start !== null && end === null) return minutesOfDay >= start;
  if (start === null && end !== null) return minutesOfDay <= end;
  if (start! <= end!) {
    return minutesOfDay >= start! && minutesOfDay <= end!;
  }
  // Overnight window (rare, e.g., night-shift worker 20:00..06:00)
  return minutesOfDay >= start! || minutesOfDay <= end!;
}

export function shouldTriggerReminder(
  reminder: ReminderScheduleInput,
  now: Date,
  timezone?: string | null,
): ReminderTriggerDecision {
  if (!reminder.active) {
    return { due: false, reason: "inactive" };
  }

  const localNow = getLocalDateParts(now, timezone);

  if (isWithinQuietHours(localNow.minutesOfDay, reminder.quietStart, reminder.quietEnd)) {
    return { due: false, reason: "quiet_hours" };
  }

  const lastSentDate =
    reminder.lastSentAt != null
      ? reminder.lastSentAt instanceof Date
        ? reminder.lastSentAt
        : new Date(reminder.lastSentAt)
      : null;
  const validLastSent =
    lastSentDate && !Number.isNaN(lastSentDate.getTime()) ? lastSentDate : null;
  const lastLocal = validLastSent ? getLocalDateParts(validLastSent, timezone) : null;

  // 1. Fixed schedule times (HH:mm) with 5-minute catch-up window
  const validTimes = (reminder.times || [])
    .map((t) => ({ raw: t.trim(), mins: parseHhmmToMinutes(t) }))
    .filter((t): t is { raw: string; mins: number } => t.mins !== null)
    .sort((a, b) => b.mins - a.mins);

  if (validTimes.length > 0) {
    for (const scheduled of validTimes) {
      const diff = localNow.minutesOfDay - scheduled.mins;
      if (diff >= 0 && diff < FIXED_TIME_CATCHUP_MIN) {
        const slotKey = `${localNow.ymd}@${scheduled.raw}`;
        if (
          lastLocal &&
          lastLocal.ymd === localNow.ymd &&
          lastLocal.minutesOfDay >= scheduled.mins &&
          lastLocal.minutesOfDay < scheduled.mins + FIXED_TIME_CATCHUP_MIN
        ) {
          return { due: false, slotKey, reason: "already_sent_slot" };
        }
        return { due: true, slotKey, reason: "fixed_time_due" };
      }
    }
    if (!reminder.intervalMin || reminder.intervalMin <= 0) {
      return { due: false, reason: "outside_scheduled_times" };
    }
  }

  // 2. Interval-based schedule (e.g., hydration every 120 min inside 08:00..20:00)
  if (reminder.intervalMin && reminder.intervalMin > 0) {
    if (!isInsideActiveWindow(localNow.minutesOfDay, reminder.windowStart, reminder.windowEnd)) {
      return { due: false, reason: "outside_window" };
    }

    const intervalMs = reminder.intervalMin * 60_000;
    if (validLastSent) {
      if (lastLocal && lastLocal.ymd === localNow.ymd && lastLocal.hhmm === localNow.hhmm) {
        return { due: false, reason: "already_sent_minute" };
      }
      const elapsedMs = now.getTime() - validLastSent.getTime();
      if (elapsedMs < intervalMs) {
        return { due: false, reason: "interval_not_elapsed" };
      }
    }

    const windowStartMin = parseHhmmToMinutes(reminder.windowStart) ?? 0;
    const offset = Math.max(0, localNow.minutesOfDay - windowStartMin);
    const slotIndex = Math.floor(offset / reminder.intervalMin);
    const slotKey = `${localNow.ymd}@interval:${reminder.intervalMin}:${slotIndex}`;
    return { due: true, slotKey, reason: "interval_due" };
  }

  return { due: false, reason: "no_schedule" };
}

export function summarizeBehavioralDiary(entries: BehavioralDiaryEntryInput[]): BehavioralDiarySummary {
  let behavioralEntries = 0;
  let hungerSum = 0;
  let hungerCount = 0;
  let satietySum = 0;
  let satietyCount = 0;

  const moodMap = new Map<string, number>();
  const symptomMap = new Map<string, number>();
  const adherenceCounts = {
    ON_PLAN: 0,
    PARTIAL: 0,
    OFF_PLAN: 0,
    total: 0,
    onPlanPct: null as number | null,
  };

  for (const entry of entries) {
    const symptoms = (entry.symptoms || []).map((s) => s.trim()).filter(Boolean);
    const hasBehavioral =
      entry.hungerBefore != null ||
      entry.satietyAfter != null ||
      Boolean(entry.mood) ||
      symptoms.length > 0 ||
      Boolean(entry.adherence);

    if (hasBehavioral) behavioralEntries += 1;

    if (typeof entry.hungerBefore === "number" && Number.isFinite(entry.hungerBefore)) {
      hungerSum += entry.hungerBefore;
      hungerCount += 1;
    }
    if (typeof entry.satietyAfter === "number" && Number.isFinite(entry.satietyAfter)) {
      satietySum += entry.satietyAfter;
      satietyCount += 1;
    }
    if (entry.mood) {
      moodMap.set(entry.mood, (moodMap.get(entry.mood) || 0) + 1);
    }
    for (const s of symptoms) {
      symptomMap.set(s, (symptomMap.get(s) || 0) + 1);
    }
    if (entry.adherence === "ON_PLAN" || entry.adherence === "PARTIAL" || entry.adherence === "OFF_PLAN") {
      adherenceCounts[entry.adherence] += 1;
      adherenceCounts.total += 1;
    }
  }

  if (adherenceCounts.total > 0) {
    adherenceCounts.onPlanPct = Math.round((adherenceCounts.ON_PLAN / adherenceCounts.total) * 100);
  }

  const moodCounts = [...moodMap.entries()]
    .map(([mood, count]) => ({ mood, count }))
    .sort((a, b) => b.count - a.count || a.mood.localeCompare(b.mood));

  const topSymptoms = [...symptomMap.entries()]
    .map(([symptom, count]) => ({ symptom, count }))
    .sort((a, b) => b.count - a.count || a.symptom.localeCompare(b.symptom))
    .slice(0, 8);

  return {
    totalEntries: entries.length,
    behavioralEntries,
    avgHungerBefore: hungerCount > 0 ? Math.round((hungerSum / hungerCount) * 10) / 10 : null,
    avgSatietyAfter: satietyCount > 0 ? Math.round((satietySum / satietyCount) * 10) / 10 : null,
    moodCounts,
    topSymptoms,
    adherenceCounts,
  };
}
