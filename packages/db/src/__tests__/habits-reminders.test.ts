import { describe, expect, it } from "vitest";
import {
  computeGoalStreak,
  getLocalDateParts,
  isWithinQuietHours,
  shouldTriggerReminder,
  summarizeBehavioralDiary,
} from "../habits-reminders";

describe("getLocalDateParts", () => {
  it("formats local date and time in America/Sao_Paulo (UTC-3)", () => {
    const dt = new Date("2026-12-29T11:30:00Z");
    const parts = getLocalDateParts(dt, "America/Sao_Paulo");
    expect(parts.ymd).toBe("2026-12-29");
    expect(parts.hour).toBe(8);
    expect(parts.minute).toBe(30);
    expect(parts.minutesOfDay).toBe(8 * 60 + 30);
    expect(parts.hhmm).toBe("08:30");
  });

  it("formats local date and time in America/Manaus (UTC-4) crossing day boundary", () => {
    const dt = new Date("2026-12-29T02:15:00Z");
    const parts = getLocalDateParts(dt, "America/Manaus");
    expect(parts.ymd).toBe("2026-12-28");
    expect(parts.hhmm).toBe("22:15");
  });

  it("falls back safely to America/Sao_Paulo on invalid timezone", () => {
    const dt = new Date("2026-12-29T15:00:00Z");
    const parts = getLocalDateParts(dt, "Invalid/Zone");
    expect(parts.hhmm).toBe("12:00");
  });
});

describe("isWithinQuietHours", () => {
  it("handles overnight wrap (22:00 to 07:00)", () => {
    expect(isWithinQuietHours(21 * 60 + 59, "22:00", "07:00")).toBe(false);
    expect(isWithinQuietHours(22 * 60, "22:00", "07:00")).toBe(true);
    expect(isWithinQuietHours(23 * 60 + 30, "22:00", "07:00")).toBe(true);
    expect(isWithinQuietHours(0, "22:00", "07:00")).toBe(true);
    expect(isWithinQuietHours(6 * 60 + 59, "22:00", "07:00")).toBe(true);
    expect(isWithinQuietHours(7 * 60, "22:00", "07:00")).toBe(false);
  });

  it("handles same-day quiet window (13:00 to 15:00)", () => {
    expect(isWithinQuietHours(12 * 60 + 59, "13:00", "15:00")).toBe(false);
    expect(isWithinQuietHours(13 * 60, "13:00", "15:00")).toBe(true);
    expect(isWithinQuietHours(14 * 60 + 59, "13:00", "15:00")).toBe(true);
    expect(isWithinQuietHours(15 * 60, "13:00", "15:00")).toBe(false);
  });

  it("returns false when quiet hours are unset or equal", () => {
    expect(isWithinQuietHours(12 * 60, null, null)).toBe(false);
    expect(isWithinQuietHours(22 * 60, "22:00", "22:00")).toBe(false);
  });
});

describe("shouldTriggerReminder", () => {
  it("skips inactive reminders", () => {
    const decision = shouldTriggerReminder(
      {
        active: false,
        times: ["08:00"],
        lastSentAt: null,
      },
      new Date("2026-12-29T11:00:00Z"),
      "America/Sao_Paulo",
    );
    expect(decision.due).toBe(false);
    expect(decision.reason).toBe("inactive");
  });

  it("skips reminders during overnight quiet hours", () => {
    const decision = shouldTriggerReminder(
      {
        active: true,
        times: ["23:00"],
        quietStart: "22:00",
        quietEnd: "07:00",
        lastSentAt: null,
      },
      new Date("2026-12-30T02:00:00Z"), // 23:00 America/Sao_Paulo
      "America/Sao_Paulo",
    );
    expect(decision.due).toBe(false);
    expect(decision.reason).toBe("quiet_hours");
  });

  it("triggers fixed-time reminder at exact time and within 5-minute catch-up window in patient timezone", () => {
    const base = {
      active: true,
      times: ["08:00", "21:00"],
      quietStart: "22:00",
      quietEnd: "07:00",
      lastSentAt: null,
    };

    // 08:00 in Sao Paulo (UTC-3) = 11:00Z
    const exact = shouldTriggerReminder(base, new Date("2026-12-29T11:00:00Z"), "America/Sao_Paulo");
    expect(exact.due).toBe(true);
    expect(exact.slotKey).toBe("2026-12-29@08:00");

    // 08:04 catch-up still due
    const catchup = shouldTriggerReminder(base, new Date("2026-12-29T11:04:00Z"), "America/Sao_Paulo");
    expect(catchup.due).toBe(true);
    expect(catchup.slotKey).toBe("2026-12-29@08:00");

    // 08:05 outside 5-min window
    const missed = shouldTriggerReminder(base, new Date("2026-12-29T11:05:00Z"), "America/Sao_Paulo");
    expect(missed.due).toBe(false);
    expect(missed.reason).toBe("outside_scheduled_times");

    // In America/Manaus (UTC-4), 11:00Z is 07:00 local -> NOT due yet; 12:00Z is 08:00 local -> DUE!
    expect(shouldTriggerReminder(base, new Date("2026-12-29T11:00:00Z"), "America/Manaus").due).toBe(false);
    expect(shouldTriggerReminder(base, new Date("2026-12-29T12:00:00Z"), "America/Manaus").due).toBe(true);
  });

  it("prevents duplicate fixed-time dispatch in the same date+slot via lastSentAt", () => {
    const reminder = {
      active: true,
      times: ["08:00"],
      lastSentAt: new Date("2026-12-29T11:01:00Z"), // 08:01 Sao Paulo
    };

    const sameSlot = shouldTriggerReminder(
      reminder,
      new Date("2026-12-29T11:03:00Z"), // 08:03 Sao Paulo
      "America/Sao_Paulo",
    );
    expect(sameSlot.due).toBe(false);
    expect(sameSlot.reason).toBe("already_sent_slot");

    const nextDay = shouldTriggerReminder(
      reminder,
      new Date("2026-12-30T11:00:00Z"), // 08:00 next day
      "America/Sao_Paulo",
    );
    expect(nextDay.due).toBe(true);
    expect(nextDay.slotKey).toBe("2026-12-30@08:00");
  });

  it("enforces interval window and interval cadence without duplicate dispatches", () => {
    const hydration = {
      active: true,
      intervalMin: 120,
      windowStart: "08:00",
      windowEnd: "20:00",
      quietStart: "22:00",
      quietEnd: "07:00",
      lastSentAt: null as Date | null,
    };

    // 07:59 local (10:59Z) -> outside window
    const before = shouldTriggerReminder(hydration, new Date("2026-12-29T10:59:00Z"), "America/Sao_Paulo");
    expect(before.due).toBe(false);
    expect(before.reason).toBe("outside_window");

    // 20:01 local (23:01Z) -> outside window
    const after = shouldTriggerReminder(hydration, new Date("2026-12-29T23:01:00Z"), "America/Sao_Paulo");
    expect(after.due).toBe(false);
    expect(after.reason).toBe("outside_window");

    // 08:00 local (11:00Z) with lastSentAt = null -> due
    const first = shouldTriggerReminder(hydration, new Date("2026-12-29T11:00:00Z"), "America/Sao_Paulo");
    expect(first.due).toBe(true);
    expect(first.reason).toBe("interval_due");

    // 90 minutes later -> not elapsed yet
    const tooSoon = shouldTriggerReminder(
      { ...hydration, lastSentAt: new Date("2026-12-29T11:00:00Z") },
      new Date("2026-12-29T12:30:00Z"),
      "America/Sao_Paulo",
    );
    expect(tooSoon.due).toBe(false);
    expect(tooSoon.reason).toBe("interval_not_elapsed");

    // 120 minutes later -> due again
    const nextSlot = shouldTriggerReminder(
      { ...hydration, lastSentAt: new Date("2026-12-29T11:00:00Z") },
      new Date("2026-12-29T13:00:00Z"),
      "America/Sao_Paulo",
    );
    expect(nextSlot.due).toBe(true);
    expect(nextSlot.reason).toBe("interval_due");
  });
});

describe("computeGoalStreak", () => {
  it("returns zero metrics when no check-ins exist", () => {
    expect(computeGoalStreak([], "2026-12-29")).toEqual({
      currentStreak: 0,
      longestStreak: 0,
      completedToday: false,
      last7DaysCount: 0,
      last14DaysRate: 0,
    });
  });

  it("computes consecutive streaks, deduplicates repeated dates, and calculates 7d/14d rates", () => {
    const res = computeGoalStreak(
      [
        "2026-12-29",
        "2026-12-29", // duplicate ignored
        "2026-12-28",
        "2026-12-27",
        // gap on Dec 26
        "2026-12-25",
        "2026-12-24",
        "2026-12-23",
        "2026-12-22",
        "2026-12-21",
      ],
      "2026-12-29",
    );
    expect(res.completedToday).toBe(true);
    expect(res.currentStreak).toBe(3);
    expect(res.longestStreak).toBe(5);
    expect(res.last7DaysCount).toBe(6);
    expect(res.last14DaysRate).toBe(Math.round((8 / 14) * 100));
  });

  it("preserves active streak ending yesterday when today is not checked in yet", () => {
    const res = computeGoalStreak(["2026-12-28", "2026-12-27"], "2026-12-29");
    expect(res.completedToday).toBe(false);
    expect(res.currentStreak).toBe(2);
    expect(res.longestStreak).toBe(2);
  });
});

describe("summarizeBehavioralDiary", () => {
  it("aggregates hunger, satiety, moods, top symptoms, and adherence distribution", () => {
    const summary = summarizeBehavioralDiary([
      {
        hungerBefore: 4,
        satietyAfter: 4,
        mood: "ANXIOUS",
        symptoms: ["Inchaço", "Refluxo"],
        adherence: "PARTIAL",
      },
      {
        hungerBefore: 3,
        satietyAfter: 3,
        mood: "CALM",
        symptoms: ["Inchaço"],
        adherence: "ON_PLAN",
      },
      {
        hungerBefore: 2,
        satietyAfter: 5,
        mood: "ANXIOUS",
        symptoms: [],
        adherence: "ON_PLAN",
      },
      {
        // entry without behavioral metadata
        hungerBefore: null,
        satietyAfter: null,
        mood: null,
        symptoms: [],
        adherence: null,
      },
    ]);

    expect(summary.totalEntries).toBe(4);
    expect(summary.behavioralEntries).toBe(3);
    expect(summary.avgHungerBefore).toBe(3);
    expect(summary.avgSatietyAfter).toBe(4);
    expect(summary.moodCounts[0]).toEqual({ mood: "ANXIOUS", count: 2 });
    expect(summary.topSymptoms[0]).toEqual({ symptom: "Inchaço", count: 2 });
    expect(summary.adherenceCounts).toEqual({
      ON_PLAN: 2,
      PARTIAL: 1,
      OFF_PLAN: 0,
      total: 3,
      onPlanPct: 67,
    });
  });
});
