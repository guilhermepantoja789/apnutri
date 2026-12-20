import { AppointmentStatus } from "@prisma/client";
import { describe, expect, it, vi } from "vitest";
import { isSlotAvailable, isSlotBlockingStatus, SLOT_BLOCKING_STATUSES } from "../scheduling";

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
});
