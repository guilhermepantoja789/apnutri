import { readFileSync } from "fs";
import path from "path";
import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  canAccessFileFolder,
  canClinicalUserAccessPatient,
  CLINICAL_FILE_FOLDERS,
  isBackofficeRole,
  isClinicalRole,
  isReceptionRole,
  isSecretaryRole,
  isStaffRole,
  SECRETARY_ALLOWED_FILE_FOLDERS,
  shouldShowProfessionalSelector,
} from "../lib/rbac";
import { ROLE_META } from "../lib/admin-labels";
import { validateGoogleOAuthPolicy } from "../lib/google-auth";
import { canAccessLabExamOrder, canAccessLabExamRecord, canAccessPatientLabData } from "../lib/lab-exams";
import { canAccessPrescription } from "../lib/prescriptions-shared";

const mockGetAuthenticatedApiUser = vi.fn();
const mockAuditCreate = vi.fn().mockResolvedValue({ id: "audit-1" });

vi.mock("@/lib/session", () => ({
  getAuthenticatedApiUser: (...args: unknown[]) => mockGetAuthenticatedApiUser(...args),
}));

vi.mock("@apnutri/db", async () => {
  const actual = await vi.importActual<typeof import("@apnutri/db")>("@apnutri/db");
  return {
    ...actual,
    verifyFileAccessToken: vi.fn(() => false),
    prisma: {
      auditLog: {
        create: (...args: unknown[]) => mockAuditCreate(...args),
      },
      mealPlan: {
        findUnique: vi.fn(),
      },
      labExamRecord: {
        findMany: vi.fn(),
      },
      prescription: {
        findMany: vi.fn(),
      },
    },
  };
});

function makeAuth(role: "ADMIN" | "NUTRITIONIST" | "SECRETARY" | "PATIENT", id = "user-1") {
  return {
    session: { user: { id, name: "Test User", email: "test@example.com" } },
    user: { id, role, twoFactorEnabled: true },
  };
}

describe("RBAC domain helpers (ADMIN, NUTRITIONIST, SECRETARY, PATIENT)", () => {
  it("evaluates role classification matrix accurately", () => {
    const matrix = [
      { role: "ADMIN", clinical: true, staff: true, reception: true, backoffice: true, secretary: false },
      { role: "NUTRITIONIST", clinical: true, staff: true, reception: true, backoffice: true, secretary: false },
      { role: "SECRETARY", clinical: false, staff: false, reception: true, backoffice: true, secretary: true },
      { role: "PATIENT", clinical: false, staff: false, reception: false, backoffice: false, secretary: false },
      { role: null, clinical: false, staff: false, reception: false, backoffice: false, secretary: false },
    ] as const;

    for (const row of matrix) {
      expect(isClinicalRole(row.role)).toBe(row.clinical);
      expect(isStaffRole(row.role)).toBe(row.staff);
      expect(isReceptionRole(row.role)).toBe(row.reception);
      expect(isBackofficeRole(row.role)).toBe(row.backoffice);
      expect(isSecretaryRole(row.role)).toBe(row.secretary);
    }

    expect(ROLE_META.SECRETARY).toEqual({ label: "Secretária", tone: "warning" });
  });

  it("enforces file folder access policy strictly for SECRETARY vs clinical roles", () => {
    for (const clinicalFolder of CLINICAL_FILE_FOLDERS) {
      expect(canAccessFileFolder("ADMIN", clinicalFolder)).toBe(true);
      expect(canAccessFileFolder("NUTRITIONIST", clinicalFolder)).toBe(true);
      expect(canAccessFileFolder("SECRETARY", clinicalFolder)).toBe(false);
    }

    for (const allowedFolder of SECRETARY_ALLOWED_FILE_FOLDERS) {
      expect(canAccessFileFolder("SECRETARY", allowedFolder)).toBe(true);
      expect(canAccessFileFolder("ADMIN", allowedFolder)).toBe(true);
      expect(canAccessFileFolder("NUTRITIONIST", allowedFolder)).toBe(true);
    }

    expect(canAccessFileFolder("SECRETARY", "community")).toBe(false);
    expect(canAccessFileFolder("PATIENT", "plans")).toBe(false);
    expect(canAccessFileFolder("PATIENT", "foods")).toBe(true);
  });

  it("enforces clinical patient isolation for NUTRITIONIST while preserving ADMIN full oversight", () => {
    // ADMIN always has access
    expect(
      canClinicalUserAccessPatient({
        actorId: "admin-1",
        actorRole: "ADMIN",
        primaryNutritionistId: "nutri-2",
        sharePatientsAcrossClinic: false,
      }),
    ).toBe(true);

    // NUTRITIONIST can access own patients and unassigned legacy patients
    expect(
      canClinicalUserAccessPatient({
        actorId: "nutri-1",
        actorRole: "NUTRITIONIST",
        primaryNutritionistId: "nutri-1",
        sharePatientsAcrossClinic: false,
      }),
    ).toBe(true);
    expect(
      canClinicalUserAccessPatient({
        actorId: "nutri-1",
        actorRole: "NUTRITIONIST",
        primaryNutritionistId: null,
        sharePatientsAcrossClinic: false,
      }),
    ).toBe(true);

    // NUTRITIONIST cannot access another nutritionist's patient when clinic sharing is off
    expect(
      canClinicalUserAccessPatient({
        actorId: "nutri-1",
        actorRole: "NUTRITIONIST",
        primaryNutritionistId: "nutri-2",
        sharePatientsAcrossClinic: false,
      }),
    ).toBe(false);

    // NUTRITIONIST can access shared clinic patients when explicitly enabled
    expect(
      canClinicalUserAccessPatient({
        actorId: "nutri-1",
        actorRole: "NUTRITIONIST",
        primaryNutritionistId: "nutri-2",
        sharePatientsAcrossClinic: true,
      }),
    ).toBe(true);

    // SECRETARY and PATIENT never get clinical chart access
    expect(
      canClinicalUserAccessPatient({
        actorId: "sec-1",
        actorRole: "SECRETARY",
        primaryNutritionistId: "sec-1",
        sharePatientsAcrossClinic: true,
      }),
    ).toBe(false);
    expect(
      canClinicalUserAccessPatient({
        actorId: "pat-1",
        actorRole: "PATIENT",
        primaryNutritionistId: "pat-1",
        sharePatientsAcrossClinic: true,
      }),
    ).toBe(false);
  });

  it("hides professional selector for solo clinic (<= 1) and shows for multi-professional (>= 2)", () => {
    expect(shouldShowProfessionalSelector(0)).toBe(false);
    expect(shouldShowProfessionalSelector(1)).toBe(false);
    expect(shouldShowProfessionalSelector(2)).toBe(true);
    expect(shouldShowProfessionalSelector(5)).toBe(true);
  });

  it("blocks SECRETARY from lab exams, prescriptions, and Google OAuth bypass", async () => {
    const sec = { id: "sec-1", role: "SECRETARY" as const };
    expect(canAccessPatientLabData(sec, "sec-1")).toBe(false);
    expect(
      canAccessLabExamRecord(sec, {
        patientId: "sec-1",
        releasedToPatient: true,
        uploadedByPatient: true,
      }),
    ).toBe(false);
    expect(canAccessLabExamOrder(sec, { patientId: "sec-1" })).toBe(false);
    expect(canAccessPrescription(sec, { patientId: "sec-1" })).toBe(false);

    const oauthFailure = await validateGoogleOAuthPolicy(
      {
        user: { id: "sec-1", email: "sec@clinica.com", emailVerified: true },
        source: { method: "oauth", action: "sign-in", oauth: { providerId: "google" } },
      },
      async () => ({ deletedAt: null, role: "SECRETARY", twoFactorEnabled: false }),
    );
    expect(oauthFailure?.error).toBe("staff_oauth_blocked");
  });
});

describe("SECRETARY 403 Forbidden enforcement across real clinical API routes", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockGetAuthenticatedApiUser.mockResolvedValue(makeAuth("SECRETARY", "sec-1"));
  });

  it("returns 403 Forbidden on /api/meal-plans/[id] (GET, PUT, PATCH, DELETE)", async () => {
    const route = await import("../app/api/meal-plans/[id]/route");
    const ctx = { params: Promise.resolve({ id: "plan-1" }) };

    const getRes = await route.GET(new NextRequest("http://localhost/api/meal-plans/plan-1"), ctx);
    expect(getRes.status).toBe(403);

    const putRes = await route.PUT(
      new NextRequest("http://localhost/api/meal-plans/plan-1", { method: "PUT", body: "{}" }),
      ctx,
    );
    expect(putRes.status).toBe(403);

    const patchRes = await route.PATCH(
      new NextRequest("http://localhost/api/meal-plans/plan-1", { method: "PATCH", body: "{}" }),
      ctx,
    );
    expect(patchRes.status).toBe(403);

    const delRes = await route.DELETE(
      new NextRequest("http://localhost/api/meal-plans/plan-1", { method: "DELETE" }),
      ctx,
    );
    expect(delRes.status).toBe(403);
  });

  it("returns 403 Forbidden on /api/diary (GET, POST, PATCH, DELETE)", async () => {
    const route = await import("../app/api/diary/route");

    expect((await route.GET(new NextRequest("http://localhost/api/diary"))).status).toBe(403);
    expect(
      (await route.POST(new NextRequest("http://localhost/api/diary", { method: "POST", body: "{}" }))).status,
    ).toBe(403);
    expect(
      (await route.PATCH(new NextRequest("http://localhost/api/diary", { method: "PATCH", body: "{}" }))).status,
    ).toBe(403);
    expect(
      (await route.DELETE(new NextRequest("http://localhost/api/diary?id=1", { method: "DELETE" }))).status,
    ).toBe(403);
  });

  it("returns 403 Forbidden on /api/bioimpedance/parse-csv and /api/clinical/transcribe-audio", async () => {
    const biaRoute = await import("../app/api/bioimpedance/parse-csv/route");
    const audioRoute = await import("../app/api/clinical/transcribe-audio/route");

    const biaRes = await biaRoute.POST(
      new NextRequest("http://localhost/api/bioimpedance/parse-csv", { method: "POST" }),
    );
    expect(biaRes.status).toBe(403);

    const audioRes = await audioRoute.POST(
      new NextRequest("http://localhost/api/clinical/transcribe-audio", { method: "POST" }),
    );
    expect(audioRes.status).toBe(403);
  });

  it("returns 403 Forbidden on /api/lab-exams, /api/prescriptions, /api/messages, /api/reminders, /api/habits/check-in", async () => {
    const labRoute = await import("../app/api/lab-exams/route");
    const rxRoute = await import("../app/api/prescriptions/route");
    const msgRoute = await import("../app/api/messages/route");
    const remRoute = await import("../app/api/reminders/route");
    const habitRoute = await import("../app/api/habits/check-in/route");

    expect((await labRoute.GET(new NextRequest("http://localhost/api/lab-exams?patientId=p1"))).status).toBe(403);
    expect(
      (await labRoute.POST(new NextRequest("http://localhost/api/lab-exams", { method: "POST", body: "{}" }))).status,
    ).toBe(403);

    expect((await rxRoute.GET(new NextRequest("http://localhost/api/prescriptions?patientId=p1"))).status).toBe(403);
    expect(
      (await rxRoute.POST(new NextRequest("http://localhost/api/prescriptions", { method: "POST", body: "{}" })))
        .status,
    ).toBe(403);

    expect((await msgRoute.GET(new NextRequest("http://localhost/api/messages"))).status).toBe(403);
    expect(
      (await msgRoute.POST(new NextRequest("http://localhost/api/messages", { method: "POST", body: "{}" }))).status,
    ).toBe(403);

    expect((await remRoute.GET(new NextRequest("http://localhost/api/reminders"))).status).toBe(403);
    expect(
      (await remRoute.POST(new NextRequest("http://localhost/api/reminders", { method: "POST", body: "{}" }))).status,
    ).toBe(403);

    expect(
      (await habitRoute.POST(new NextRequest("http://localhost/api/habits/check-in", { method: "POST", body: "{}" })))
        .status,
    ).toBe(403);
  });

  it("returns 403 Forbidden on /api/files for ALL clinical folders while allowing proofs (audited)", async () => {
    const filesRoute = await import("../app/api/files/[folder]/[filename]/route");
    const fakeFilename = "a1b2c3d4e5f6a1b2c3d4e5f6.pdf";

    for (const folder of ["plans", "lab-exams", "bia-reports", "meals", "chat-media", "chat-audio"]) {
      const res = await filesRoute.GET(
        new NextRequest(`http://localhost/api/files/${folder}/${fakeFilename}`),
        { params: Promise.resolve({ folder, filename: fakeFilename }) },
      );
      expect(res.status).toBe(403);
    }

    // Payment proofs are permitted for SECRETARY reception Pix reconciliation (non-403; 404 when absent on disk)
    const proofRes = await filesRoute.GET(
      new NextRequest(`http://localhost/api/files/proofs/${fakeFilename}`),
      { params: Promise.resolve({ folder: "proofs", filename: fakeFilename }) },
    );
    expect(proofRes.status).toBe(404);
    expect(mockAuditCreate).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          userId: "sec-1",
          actorRole: "SECRETARY",
          action: "file.download",
          entity: "UploadFile",
          entityId: `proofs/${fakeFilename}`,
        }),
      }),
    );
  });
});

describe("SQL migration idempotency & zero-downtime backfill (APN-31)", () => {
  it("contains idempotent enum addition, multi-professional columns/FKs, and zero-downtime backfill", () => {
    const migrationPath = path.resolve(
      __dirname,
      "../../../../packages/db/prisma/migrations/20261229070000_secretary_rbac_multi_professional/migration.sql",
    );
    const sql = readFileSync(migrationPath, "utf8");

    expect(sql).toContain("ALTER TYPE \"Role\" ADD VALUE IF NOT EXISTS 'SECRETARY'");
    expect(sql).toContain('ALTER TABLE "PatientProfile" ADD COLUMN IF NOT EXISTS "primaryNutritionistId" TEXT');
    expect(sql).toContain('ALTER TABLE "AvailabilityRule" ADD COLUMN IF NOT EXISTS "nutritionistId" TEXT');
    expect(sql).toContain('ALTER TABLE "BlockedSlot" ADD COLUMN IF NOT EXISTS "nutritionistId" TEXT');
    expect(sql).toContain('ALTER TABLE "Appointment" ADD COLUMN IF NOT EXISTS "nutritionistId" TEXT');
    expect(sql).toContain('ALTER TABLE "WaitlistEntry" ADD COLUMN IF NOT EXISTS "nutritionistId" TEXT');
    expect(sql).toContain('ALTER TABLE "MealPlan" ADD COLUMN IF NOT EXISTS "nutritionistId" TEXT');

    // Backfill targets earliest active NUTRITIONIST/ADMIN without touching templates or using newly added SECRETARY enum value
    expect(sql).toContain("\"role\" IN ('NUTRITIONIST', 'ADMIN')");
    expect(sql).toContain('WHERE "nutritionistId" IS NULL');
    expect(sql).toContain('AND "isTemplate" = false');
    expect(sql).toContain('WHERE "primaryNutritionistId" IS NULL');
    expect(sql).not.toContain("'SECRETARY' =");
  });
});
