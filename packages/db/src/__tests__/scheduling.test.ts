import { AppointmentStatus } from "@prisma/client";
import { describe, expect, it, vi } from "vitest";
import {
  getAvailableSlots,
  isSlotAvailable,
  isSlotBlockingStatus,
  SLOT_BLOCKING_STATUSES,
} from "../scheduling";

describe("scheduling slot helpers", () => {
  it("only treats SCHEDULED and CONFIRMED as slot-blocking statuses", () => {
    expect(SLOT_BLOCKING_STATUSES).toEqual([AppointmentStatus.SCHEDULED, AppointmentStatus.CONFIRMED]);
    expect(isSlotBlockingStatus(AppointmentStatus.REQUESTED)).toBe(false);
    expect(isSlotBlockingStatus(AppointmentStatus.CANCELLED)).toBe(false);
    expect(isSlotBlockingStatus(AppointmentStatus.COMPLETED)).toBe(false);
    expect(isSlotBlockingStatus(AppointmentStatus.NO_SHOW)).toBe(false);
    expect(isSlotBlockingStatus(AppointmentStatus.SCHEDULED)).toBe(true);
    expect(isSlotBlockingStatus(AppointmentStatus.CONFIRMED)).toBe(true);
  });

  it("returns true when neither appointments nor blocked slots overlap", async () => {
    const db = {
      appointment: { findFirst: vi.fn().mockResolvedValue(null) },
      blockedSlot: { findFirst: vi.fn().mockResolvedValue(null) },
    };

    const available = await isSlotAvailable(
      {
        start: new Date("2026-12-21T12:00:00Z"),
        end: new Date("2026-12-21T13:00:00Z"),
        excludeAppointmentId: "appt-1",
      },
      db as never,
    );

    expect(available).toBe(true);
    expect(db.appointment.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          status: { in: [AppointmentStatus.SCHEDULED, AppointmentStatus.CONFIRMED] },
          id: { not: "appt-1" },
        }),
      }),
    );
  });

  it("returns false when an overlapping blocking appointment exists", async () => {
    const db = {
      appointment: { findFirst: vi.fn().mockResolvedValue({ id: "busy-1" }) },
      blockedSlot: { findFirst: vi.fn().mockResolvedValue(null) },
    };

    const available = await isSlotAvailable(
      {
        start: new Date("2026-12-21T12:00:00Z"),
        end: new Date("2026-12-21T13:00:00Z"),
      },
      db as never,
    );

    expect(available).toBe(false);
  });

  it("returns false when an overlapping blocked slot exists", async () => {
    const db = {
      appointment: { findFirst: vi.fn().mockResolvedValue(null) },
      blockedSlot: { findFirst: vi.fn().mockResolvedValue({ id: "block-1" }) },
    };

    const available = await isSlotAvailable(
      {
        start: new Date("2026-12-21T12:00:00Z"),
        end: new Date("2026-12-21T13:00:00Z"),
      },
      db as never,
    );

    expect(available).toBe(false);
  });

  it("scopes slot conflict checks by nutritionistId so professionals remain isolated", async () => {
    const db = {
      appointment: { findFirst: vi.fn().mockResolvedValue(null) },
      blockedSlot: { findFirst: vi.fn().mockResolvedValue(null) },
    };

    await isSlotAvailable(
      {
        start: new Date("2026-12-21T12:00:00Z"),
        end: new Date("2026-12-21T13:00:00Z"),
        nutritionistId: "nutri-a",
      },
      db as never,
    );

    expect(db.appointment.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({ nutritionistId: "nutri-a" }),
      }),
    );
    expect(db.blockedSlot.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({ nutritionistId: "nutri-a" }),
      }),
    );
  });

  it("isolates available slots between 2 nutritionists so booking one never blocks the other", async () => {
    // 2026-12-21 is a Monday (weekday = 1) in America/Sao_Paulo (UTC-3)
    const from = new Date("2026-12-21T06:00:00.000Z"); // 03:00 BRT
    const now = new Date("2026-12-21T06:00:00.000Z");

    const allRules = [
      // Nutri A: Monday 08:00 - 10:00 (2 slots of 60m)
      { id: "r-a1", nutritionistId: "nutri-a", weekday: 1, startMin: 480, endMin: 600 },
      // Nutri B: Monday 08:00 - 10:00 AND 14:00 - 16:00 (4 slots of 60m)
      { id: "r-b1", nutritionistId: "nutri-b", weekday: 1, startMin: 480, endMin: 600 },
      { id: "r-b2", nutritionistId: "nutri-b", weekday: 1, startMin: 840, endMin: 960 },
    ];

    // Nutri A has an appointment at 08:00 - 09:00 BRT (11:00 - 12:00 UTC)
    const allAppointments = [
      {
        id: "appt-a-08",
        nutritionistId: "nutri-a",
        start: new Date("2026-12-21T11:00:00.000Z"),
        end: new Date("2026-12-21T12:00:00.000Z"),
        status: AppointmentStatus.CONFIRMED,
      },
    ];

    // Nutri B has a blocked slot at 14:00 - 15:00 BRT (17:00 - 18:00 UTC)
    const allBlocks = [
      {
        id: "block-b-14",
        nutritionistId: "nutri-b",
        start: new Date("2026-12-21T17:00:00.000Z"),
        end: new Date("2026-12-21T18:00:00.000Z"),
      },
    ];

    const matchesOwner = (
      recordOwner: string | null,
      where: { nutritionistId?: string; OR?: Array<{ nutritionistId: string | null }> },
    ) => {
      if (where.nutritionistId !== undefined) return recordOwner === where.nutritionistId;
      if (where.OR) return where.OR.some((clause) => recordOwner === clause.nutritionistId);
      return true;
    };

    const mockDb = {
      appointmentType: {
        findUnique: vi.fn().mockResolvedValue({
          id: "type-1",
          active: true,
          durationMin: 60,
          bufferMin: 0,
        }),
      },
      availabilityRule: {
        findMany: vi.fn().mockImplementation(async ({ where = {} } = {}) =>
          allRules.filter((r) => matchesOwner(r.nutritionistId, where)),
        ),
      },
      appointment: {
        findMany: vi.fn().mockImplementation(async ({ where = {} } = {}) =>
          allAppointments.filter((a) => matchesOwner(a.nutritionistId, where)),
        ),
      },
      blockedSlot: {
        findMany: vi.fn().mockImplementation(async ({ where = {} } = {}) =>
          allBlocks.filter((b) => matchesOwner(b.nutritionistId, where)),
        ),
      },
    };

    const slotsA = await getAvailableSlots(
      { typeId: "type-1", from, days: 1, nutritionistId: "nutri-a", now },
      mockDb as never,
    );
    const slotsB = await getAvailableSlots(
      { typeId: "type-1", from, days: 1, nutritionistId: "nutri-b", now },
      mockDb as never,
    );

    // Nutri A: 08:00 is booked, only 09:00 remains; does NOT see Nutri B's afternoon slots
    expect(slotsA.map((s) => s.label)).toEqual(["2026-12-21 09:00"]);
    expect(slotsA.every((s) => s.nutritionistId === "nutri-a")).toBe(true);

    // Nutri B: 08:00 is STILL AVAILABLE despite Nutri A's booking! 14:00 is blocked for Nutri B; 09:00 & 15:00 open.
    expect(slotsB.map((s) => s.label)).toEqual([
      "2026-12-21 08:00",
      "2026-12-21 09:00",
      "2026-12-21 15:00",
    ]);
    expect(slotsB.every((s) => s.nutritionistId === "nutri-b")).toBe(true);
  });
});
