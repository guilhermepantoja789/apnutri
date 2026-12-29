import fs from "node:fs";
import path from "node:path";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

const { mockGetAuthenticatedApiUser, mockPrisma } = vi.hoisted(() => ({
  mockGetAuthenticatedApiUser: vi.fn(),
  mockPrisma: {
    user: { findUnique: vi.fn() },
    food: { findUnique: vi.fn() },
    foodLogEntry: {
      findMany: vi.fn(),
      findFirst: vi.fn(),
      create: vi.fn(),
      update: vi.fn(),
    },
    hydrationLog: {
      findMany: vi.fn(),
      create: vi.fn(),
    },
    goal: {
      findUnique: vi.fn(),
    },
    goalCheckIn: {
      findUnique: vi.fn(),
      upsert: vi.fn(),
      findMany: vi.fn(),
    },
    patientReminder: {
      findMany: vi.fn(),
      findUnique: vi.fn(),
      create: vi.fn(),
      update: vi.fn(),
      delete: vi.fn(),
    },
  },
}));

vi.mock("@/lib/session", () => ({
  getAuthenticatedApiUser: mockGetAuthenticatedApiUser,
}));

vi.mock("@/lib/ai-plate-quota", () => ({
  getPlateAiQuotaStatus: vi.fn().mockResolvedValue(null),
}));

vi.mock("@/lib/ai-food-evolution", () => ({
  learnFromUserDiaryFeedback: vi.fn().mockResolvedValue({ aliasLearned: false, catalogRefined: false }),
}));

vi.mock("@apnutri/db", async () => {
  const actual = await vi.importActual<typeof import("@apnutri/db")>("@apnutri/db");
  return {
    ...actual,
    prisma: mockPrisma,
  };
});

import { PatientReminderKind } from "@apnutri/db";
import { POST as postHabitCheckIn } from "../app/api/habits/check-in/route";
import { GET as getReminders, POST as postReminder } from "../app/api/reminders/route";
import { PATCH as patchReminder, DELETE as deleteReminder } from "../app/api/reminders/[id]/route";
import { POST as postDiary, PATCH as patchDiary } from "../app/api/diary/route";
import {
  dispatchPatientRemindersWithDeps,
  type PatientReminderDispatchRecord,
} from "../../../../apps/worker/src/patient-reminders";

const REPO_ROOT = path.resolve(__dirname, "../../../..");

function jsonRequest(url: string, method: string, body?: unknown): NextRequest {
  return new NextRequest(url, {
    method,
    headers: { "Content-Type": "application/json" },
    ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
  });
}

describe("APN-26: Behavioral Diary, Habit Check-in & Push Reminders", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe("POST /api/habits/check-in", () => {
    it("rejects unauthenticated requests with 401", async () => {
      mockGetAuthenticatedApiUser.mockResolvedValueOnce(null);
      const res = await postHabitCheckIn(
        jsonRequest("http://localhost/api/habits/check-in", "POST", { goalId: "g1" }),
      );
      expect(res.status).toBe(401);
    });

    it("enforces ownership: patient cannot check in another patient's goal (403)", async () => {
      mockGetAuthenticatedApiUser.mockResolvedValueOnce({
        user: { id: "patient-A", role: "PATIENT" },
      });
      mockPrisma.goal.findUnique.mockResolvedValueOnce({
        id: "g-other",
        patientId: "patient-B",
        patient: { id: "patient-B", timezone: "America/Sao_Paulo", deletedAt: null },
      });

      const res = await postHabitCheckIn(
        jsonRequest("http://localhost/api/habits/check-in", "POST", { goalId: "g-other" }),
      );
      expect(res.status).toBe(403);
      expect(mockPrisma.goalCheckIn.upsert).not.toHaveBeenCalled();
    });

    it("atomically upserts check-in on (goalId, date) without duplicates and returns updated streak", async () => {
      mockGetAuthenticatedApiUser.mockResolvedValueOnce({
        user: { id: "patient-1", role: "PATIENT" },
      });
      mockPrisma.goal.findUnique.mockResolvedValueOnce({
        id: "goal-water",
        patientId: "patient-1",
        patient: { id: "patient-1", timezone: "America/Sao_Paulo", deletedAt: null },
      });
      mockPrisma.goalCheckIn.findUnique.mockResolvedValueOnce(null);
      mockPrisma.goalCheckIn.upsert.mockResolvedValueOnce({
        id: "ci-1",
        goalId: "goal-water",
        patientId: "patient-1",
        date: "2026-12-29",
        completed: true,
        value: null,
        note: null,
      });
      mockPrisma.goalCheckIn.findMany.mockResolvedValueOnce([
        { date: "2026-12-29" },
        { date: "2026-12-28" },
      ]);

      const res = await postHabitCheckIn(
        jsonRequest("http://localhost/api/habits/check-in", "POST", {
          goalId: "goal-water",
          date: "2026-12-29",
        }),
      );
      expect(res.status).toBe(200);
      const data = await res.json();
      expect(data.checkIn.completed).toBe(true);
      expect(mockPrisma.goalCheckIn.upsert).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { goalId_date: { goalId: "goal-water", date: "2026-12-29" } },
          create: expect.objectContaining({ completed: true }),
          update: expect.objectContaining({ completed: true }),
        }),
      );
      expect(data.streak).toEqual(
        expect.objectContaining({
          longestStreak: 2,
        }),
      );
    });
  });

  describe("/api/reminders & /api/reminders/[id]", () => {
    it("blocks patient from reading or modifying another patient's reminders (403)", async () => {
      mockGetAuthenticatedApiUser.mockResolvedValueOnce({
        user: { id: "patient-1", role: "PATIENT" },
      });
      const getRes = await getReminders(
        new NextRequest("http://localhost/api/reminders?patientId=patient-2"),
      );
      expect(getRes.status).toBe(403);

      mockGetAuthenticatedApiUser.mockResolvedValueOnce({
        user: { id: "patient-1", role: "PATIENT" },
      });
      mockPrisma.patientReminder.findUnique.mockResolvedValueOnce({
        id: "rem-2",
        patientId: "patient-2",
        times: ["08:00"],
        intervalMin: null,
      });
      const patchRes = await patchReminder(
        jsonRequest("http://localhost/api/reminders/rem-2", "PATCH", { active: false }),
        { params: Promise.resolve({ id: "rem-2" }) },
      );
      expect(patchRes.status).toBe(403);

      mockGetAuthenticatedApiUser.mockResolvedValueOnce({
        user: { id: "patient-1", role: "PATIENT" },
      });
      mockPrisma.patientReminder.findUnique.mockResolvedValueOnce({
        id: "rem-2",
        patientId: "patient-2",
      });
      const delRes = await deleteReminder(
        new NextRequest("http://localhost/api/reminders/rem-2", { method: "DELETE" }),
        { params: Promise.resolve({ id: "rem-2" }) },
      );
      expect(delRes.status).toBe(403);
    });

    it("rejects invalid HH:mm format or missing schedule with 400", async () => {
      mockGetAuthenticatedApiUser.mockResolvedValueOnce({
        user: { id: "patient-1", role: "PATIENT" },
      });
      const badTime = await postReminder(
        jsonRequest("http://localhost/api/reminders", "POST", {
          kind: "SUPPLEMENT",
          label: "Creatina",
          times: ["25:99"],
        }),
      );
      expect(badTime.status).toBe(400);

      mockGetAuthenticatedApiUser.mockResolvedValueOnce({
        user: { id: "patient-1", role: "PATIENT" },
      });
      const noSchedule = await postReminder(
        jsonRequest("http://localhost/api/reminders", "POST", {
          kind: "HYDRATION",
          label: "Água",
          times: [],
          intervalMin: null,
        }),
      );
      expect(noSchedule.status).toBe(400);
    });

    it("creates valid hydration reminder for patient and allows staff to manage for a patient", async () => {
      mockGetAuthenticatedApiUser.mockResolvedValueOnce({
        user: { id: "staff-1", role: "NUTRITIONIST" },
      });
      mockPrisma.user.findUnique.mockResolvedValueOnce({ id: "patient-9", deletedAt: null });
      mockPrisma.patientReminder.create.mockResolvedValueOnce({
        id: "rem-water",
        patientId: "patient-9",
        kind: PatientReminderKind.HYDRATION,
        label: "Beber água",
        times: [],
        intervalMin: 120,
        windowStart: "08:00",
        windowEnd: "20:00",
        quietStart: "22:00",
        quietEnd: "07:00",
        active: true,
        lastSentAt: null,
      });

      const res = await postReminder(
        jsonRequest("http://localhost/api/reminders", "POST", {
          patientId: "patient-9",
          kind: "HYDRATION",
          label: "Beber água",
          intervalMin: 120,
          windowStart: "08:00",
          windowEnd: "20:00",
          quietStart: "22:00",
          quietEnd: "07:00",
        }),
      );
      expect(res.status).toBe(201);
      const data = await res.json();
      expect(data.reminder.patientId).toBe("patient-9");
      expect(data.reminder.intervalMin).toBe(120);
    });
  });

  describe("Behavioral /api/diary validation & persistence", () => {
    it("persists optional behavioral fields on POST /api/diary and rejects invalid bounds", async () => {
      mockGetAuthenticatedApiUser.mockResolvedValueOnce({
        user: { id: "patient-1", role: "PATIENT" },
      });
      mockPrisma.foodLogEntry.create.mockImplementationOnce(async (args: { data: Record<string, unknown> }) => ({
        id: "entry-1",
        ...args.data,
      }));

      const okRes = await postDiary(
        jsonRequest("http://localhost/api/diary", "POST", {
          type: "food",
          mealName: "Almoço",
          customLabel: "Prato feito",
          grams: 350,
          hungerBefore: 4,
          satietyAfter: 4,
          mood: "CALM",
          symptoms: ["Inchaço", "inchaço", "Refluxo"],
          adherence: "ON_PLAN",
        }),
      );
      expect(okRes.status).toBe(201);
      const okData = await okRes.json();
      expect(okData.entry.hungerBefore).toBe(4);
      expect(okData.entry.satietyAfter).toBe(4);
      expect(okData.entry.mood).toBe("CALM");
      expect(okData.entry.symptoms).toEqual(["Inchaço", "Refluxo"]);
      expect(okData.entry.adherence).toBe("ON_PLAN");

      // Invalid hungerBefore (out of 1..5)
      mockGetAuthenticatedApiUser.mockResolvedValueOnce({
        user: { id: "patient-1", role: "PATIENT" },
      });
      const badRes = await postDiary(
        jsonRequest("http://localhost/api/diary", "POST", {
          type: "food",
          mealName: "Jantar",
          hungerBefore: 7,
        }),
      );
      expect(badRes.status).toBe(400);
    });

    it("updates behavioral fields via PATCH /api/diary", async () => {
      mockGetAuthenticatedApiUser.mockResolvedValueOnce({
        user: { id: "patient-1", role: "PATIENT" },
      });
      mockPrisma.foodLogEntry.findFirst.mockResolvedValueOnce({
        id: "entry-1",
        patientId: "patient-1",
        foodId: null,
        measureId: null,
        customLabel: "Lanche",
        quantity: 1,
        grams: 150,
        energyKcal: 250,
        proteinG: 15,
        carbsG: 30,
        fatG: 8,
        fiberG: 4,
        food: null,
        measure: null,
      });
      mockPrisma.foodLogEntry.update.mockImplementationOnce(async (args: { data: Record<string, unknown> }) => ({
        id: "entry-1",
        ...args.data,
      }));

      const res = await patchDiary(
        jsonRequest("http://localhost/api/diary", "PATCH", {
          id: "entry-1",
          hungerBefore: 5,
          satietyAfter: 3,
          mood: "STRESSED",
          symptoms: ["Sonolência"],
          adherence: "PARTIAL",
        }),
      );
      expect(res.status).toBe(200);
      const data = await res.json();
      expect(data.entry.mood).toBe("STRESSED");
      expect(data.entry.adherence).toBe("PARTIAL");
      expect(data.entry.symptoms).toEqual(["Sonolência"]);
    });
  });

  describe("Worker reminder dispatch idempotency & security contract", () => {
    it("dispatches exactly 1 push when claimed and 0 when already claimed or outside window", async () => {
      const now = new Date("2026-12-29T11:00:00Z"); // 08:00 America/Sao_Paulo
      const rows: PatientReminderDispatchRecord[] = [
        {
          id: "r-due",
          patientId: "p-1",
          kind: PatientReminderKind.SUPPLEMENT,
          label: "Creatina 5g",
          times: ["08:00"],
          intervalMin: null,
          windowStart: null,
          windowEnd: null,
          quietStart: "22:00",
          quietEnd: "07:00",
          active: true,
          lastSentAt: null,
          patient: { id: "p-1", name: "Ana", timezone: "America/Sao_Paulo" },
        },
        {
          id: "r-race-lost",
          patientId: "p-2",
          kind: PatientReminderKind.HYDRATION,
          label: "Água",
          times: [],
          intervalMin: 120,
          windowStart: "08:00",
          windowEnd: "20:00",
          quietStart: "22:00",
          quietEnd: "07:00",
          active: true,
          lastSentAt: null,
          patient: { id: "p-2", name: "Bia", timezone: "America/Sao_Paulo" },
        },
        {
          id: "r-inactive",
          patientId: "p-3",
          kind: PatientReminderKind.MEAL,
          label: "Almoço",
          times: ["08:00"],
          intervalMin: null,
          windowStart: null,
          windowEnd: null,
          quietStart: null,
          quietEnd: null,
          active: false,
          lastSentAt: null,
          patient: { id: "p-3", name: "Caio", timezone: "America/Sao_Paulo" },
        },
      ];

      const sendPush = vi.fn().mockResolvedValue(undefined);
      const claimReminder = vi.fn(async (id: string) => (id === "r-due" ? 1 : 0));

      const result = await dispatchPatientRemindersWithDeps(now, {
        findActiveReminders: async () => rows,
        claimReminder,
        sendPush,
      });

      expect(result).toEqual({ checked: 3, sent: 1, skipped: 2 });
      expect(sendPush).toHaveBeenCalledTimes(1);
      expect(sendPush).toHaveBeenCalledWith(
        "p-1",
        "Lembrete de suplemento",
        "Creatina 5g",
        "/conta/prescricoes",
      );
    });

    it("wires dispatchPatientReminders inside worker tick() lock and uses anti-SSRF pushUser", () => {
      const workerSrc = fs.readFileSync(path.join(REPO_ROOT, "apps/worker/src/index.ts"), "utf8");
      expect(workerSrc).toContain("dispatchPatientReminders");
      expect(workerSrc).toContain("TICK_LOCK_KEY");
      expect(workerSrc).toContain("ALLOWED_PUSH_HOSTS");
      expect(workerSrc).toContain("assertSafeUrl");
      expect(workerSrc).toContain("lastSentAt: expectedLastSentAt");
    });
  });

  describe("Idempotent SQL migration integrity", () => {
    it("contains idempotent DDL for enums, columns, unique check-in constraint, and reminder indexes", () => {
      const sqlPath = path.join(
        REPO_ROOT,
        "packages/db/prisma/migrations/20261229040000_behavioral_diary_habits_reminders/migration.sql",
      );
      expect(fs.existsSync(sqlPath)).toBe(true);
      const sql = fs.readFileSync(sqlPath, "utf8");
      expect(sql).toContain("CREATE TYPE \"FoodLogMood\"");
      expect(sql).toContain("CREATE TYPE \"FoodLogAdherence\"");
      expect(sql).toContain("CREATE TYPE \"PatientReminderKind\"");
      expect(sql).toContain("ADD COLUMN IF NOT EXISTS \"hungerBefore\"");
      expect(sql).toContain("ADD COLUMN IF NOT EXISTS \"satietyAfter\"");
      expect(sql).toContain("ADD COLUMN IF NOT EXISTS \"symptoms\"");
      expect(sql).toContain("CREATE TABLE IF NOT EXISTS \"GoalCheckIn\"");
      expect(sql).toContain("CREATE UNIQUE INDEX IF NOT EXISTS \"GoalCheckIn_goalId_date_key\"");
      expect(sql).toContain("CREATE TABLE IF NOT EXISTS \"PatientReminder\"");
      expect(sql).toContain("CREATE INDEX IF NOT EXISTS \"PatientReminder_active_kind_idx\"");
    });
  });
});
