import { beforeEach, describe, expect, it, vi } from "vitest";
import fs from "node:fs";
import path from "node:path";
import { NextRequest } from "next/server";

const { mockGetAuthenticatedApiUser, mockPrisma, mockRevalidatePath } = vi.hoisted(() => ({
  mockGetAuthenticatedApiUser: vi.fn(),
  mockRevalidatePath: vi.fn(),
  mockPrisma: {
    anamnesisForm: {
      findMany: vi.fn(),
      findUnique: vi.fn(),
      create: vi.fn(),
    },
    anamnesisResponse: {
      create: vi.fn(),
    },
    user: {
      findUnique: vi.fn(),
    },
  },
}));

vi.mock("@/lib/session", () => ({
  getAuthenticatedApiUser: mockGetAuthenticatedApiUser,
}));

vi.mock("next/cache", () => ({
  revalidatePath: mockRevalidatePath,
}));

vi.mock("@apnutri/db", async () => {
  const actual = await vi.importActual<typeof import("@apnutri/db")>("@apnutri/db");
  return {
    ...actual,
    prisma: mockPrisma,
  };
});

import {
  CLINICAL_QUESTIONNAIRE_KEYS,
  compareQuestionnaireScores,
  getClinicalQuestionnaireTemplate,
  scoreClinicalQuestionnaire,
} from "@apnutri/nutrition";
import {
  buildPatientSafeResponseSummary,
  computeAnamnesisScoreSummary,
  parseStoredScoreSummary,
} from "../lib/questionnaires";
import { GET as listAdminQuestionnaires, POST as importAdminQuestionnaire } from "../app/api/admin/questionnaires/route";
import { POST as submitPatientAnamnesisApi } from "../app/api/patient/anamnesis/route";

const REPO_ROOT = path.resolve(__dirname, "../../../..");

function readRepoFile(relPath: string): string {
  return fs.readFileSync(path.join(REPO_ROOT, relPath), "utf8");
}

describe("Clinical Questionnaires — Import, Server Scoring, Evolution & Policy (APN-28)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("imports all 4 clinical library templates in 1 click without breaking existing custom forms", async () => {
    mockGetAuthenticatedApiUser.mockResolvedValue({
      user: { id: "staff-1", role: "NUTRITIONIST", name: "Dra. Ana" },
    });

    const existingCustomForm = {
      id: "custom-1",
      title: "Anamnese Livre Inicial",
      description: "Perguntas abertas",
      questions: [{ id: "objetivo", label: "Qual seu objetivo?", type: "textarea" }],
      templateKey: null,
      scoringConfig: null,
      shareScoreWithPatient: false,
      active: true,
      createdAt: new Date("2026-10-01T10:00:00.000Z"),
      _count: { responses: 5 },
    };

    const createdForms: Array<typeof existingCustomForm & { templateKey: string | null; scoringConfig: unknown }> = [
      existingCustomForm,
    ];

    for (const key of CLINICAL_QUESTIONNAIRE_KEYS) {
      mockPrisma.anamnesisForm.create.mockImplementationOnce(async ({ data }) => {
        const rec = {
          id: `form-${key}`,
          title: data.title,
          description: data.description,
          questions: data.questions,
          templateKey: data.templateKey,
          scoringConfig: data.scoringConfig,
          shareScoreWithPatient: data.shareScoreWithPatient,
          active: data.active,
          createdAt: new Date("2026-12-29T05:00:00.000Z"),
          _count: { responses: 0 },
        };
        createdForms.push(rec);
        return rec;
      });

      const req = new NextRequest("http://localhost:3000/api/admin/questionnaires", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ templateKey: key }),
      });

      const res = await importAdminQuestionnaire(req);
      expect(res.status).toBe(201);
      const json = await res.json();
      expect(json.ok).toBe(true);
      expect(json.form.templateKey).toBe(key);
      expect(json.form.questions.length).toBeGreaterThan(0);
    }

    mockPrisma.anamnesisForm.findMany.mockResolvedValueOnce(createdForms);
    const listRes = await listAdminQuestionnaires();
    expect(listRes.status).toBe(200);
    const listJson = await listRes.json();
    expect(listJson.forms).toHaveLength(5);
    expect(listJson.forms.some((f: { id: string; templateKey: string | null }) => f.id === "custom-1" && f.templateKey === null)).toBe(true);
    expect(listJson.library).toHaveLength(4);
  });

  it("blocks non-staff users from importing clinical questionnaires", async () => {
    mockGetAuthenticatedApiUser.mockResolvedValue({
      user: { id: "pat-1", role: "PATIENT", name: "Maria" },
    });

    const req = new NextRequest("http://localhost:3000/api/admin/questionnaires", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ templateKey: "qrm" }),
    });

    const res = await importAdminQuestionnaire(req);
    expect(res.status).toBe(403);
  });

  it("computes QRM and Dysbiosis scoreSummary deterministically on the server and enforces non-alarmist patient policy", async () => {
    mockGetAuthenticatedApiUser.mockResolvedValue({
      user: { id: "patient-1", role: "PATIENT", name: "João" },
    });

    // 1. QRM with high symptom score, shareScoreWithPatient = false
    const qrmTpl = getClinicalQuestionnaireTemplate("qrm")!;
    const highQrmAnswers = Object.fromEntries(qrmTpl.questions.map((q) => [q.id, "4"]));

    mockPrisma.anamnesisForm.findUnique.mockResolvedValueOnce({
      id: "form-qrm",
      title: qrmTpl.title,
      active: true,
      questions: qrmTpl.questions,
      templateKey: "qrm",
      scoringConfig: qrmTpl.scoringConfig,
      shareScoreWithPatient: false,
    });

    let persistedQrmScore: unknown = null;
    mockPrisma.anamnesisResponse.create.mockImplementationOnce(async ({ data }) => {
      persistedQrmScore = data.scoreSummary;
      return { id: "resp-qrm-1", submittedAt: new Date("2026-12-29T05:10:00.000Z") };
    });

    const qrmReq = new NextRequest("http://localhost:3000/api/patient/anamnesis", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ formId: "form-qrm", answers: highQrmAnswers }),
    });

    const qrmRes = await submitPatientAnamnesisApi(qrmReq);
    expect(qrmRes.status).toBe(201);
    const qrmJson = await qrmRes.json();

    // Server persisted full clinical score summary
    const parsedQrm = parseStoredScoreSummary(persistedQrmScore);
    expect(parsedQrm).not.toBeNull();
    expect(parsedQrm?.totalScore).toBe(96);
    expect(parsedQrm?.classification.band).toBe("high");
    expect(parsedQrm?.subscores).toHaveLength(6);

    // Patient response MUST NOT expose score or alarmist clinical interpretation when shareScoreWithPatient=false
    expect(qrmJson.patientSummary).toBeNull();
    expect(JSON.stringify(qrmJson)).not.toContain("Alta carga sintomática");
    expect(JSON.stringify(qrmJson)).not.toContain("hipersensibilidade");

    // 2. Dysbiosis with high risk, shareScoreWithPatient = true -> still strictly neutral!
    const dysTpl = getClinicalQuestionnaireTemplate("dysbiosis")!;
    const highDysAnswers = Object.fromEntries(dysTpl.questions.map((q) => [q.id, "3"]));

    mockPrisma.anamnesisForm.findUnique.mockResolvedValueOnce({
      id: "form-dys",
      title: dysTpl.title,
      active: true,
      questions: dysTpl.questions,
      templateKey: "dysbiosis",
      scoringConfig: dysTpl.scoringConfig,
      shareScoreWithPatient: true,
    });

    let persistedDysScore: unknown = null;
    mockPrisma.anamnesisResponse.create.mockImplementationOnce(async ({ data }) => {
      persistedDysScore = data.scoreSummary;
      return { id: "resp-dys-1", submittedAt: new Date("2026-12-29T05:15:00.000Z") };
    });

    const dysReq = new NextRequest("http://localhost:3000/api/patient/anamnesis", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ formId: "form-dys", answers: highDysAnswers }),
    });

    const dysRes = await submitPatientAnamnesisApi(dysReq);
    expect(dysRes.status).toBe(201);
    const dysJson = await dysRes.json();

    const parsedDys = parseStoredScoreSummary(persistedDysScore);
    expect(parsedDys?.totalScore).toBe(30);
    expect(parsedDys?.classification.band).toBe("high");
    expect(parsedDys?.classification.label).toBe("Alto Risco");

    // Even when shared, patientSummary omits clinicalSummary and alarmist "Alto Risco" label
    expect(dysJson.patientSummary).not.toBeNull();
    expect(dysJson.patientSummary.totalScore).toBe(30);
    expect(dysJson.patientSummary.patientSummary).toBeTruthy();
    expect(JSON.stringify(dysJson.patientSummary)).not.toContain("Alto Risco");
    expect(JSON.stringify(dysJson.patientSummary)).not.toContain("clinicalSummary");
  });

  it("keeps custom forms backwards compatible with null scoreSummary", () => {
    const customSummary = computeAnamnesisScoreSummary(
      { templateKey: null, scoringConfig: null },
      { objetivo: "Ganhar massa muscular" },
    );
    expect(customSummary).toBeNull();
    expect(buildPatientSafeResponseSummary(customSummary, true)).toBeNull();
  });

  it("tracks multi-consultation score evolution cleanly for the clinical chart", () => {
    const qrmTpl = getClinicalQuestionnaireTemplate("qrm")!;
    const firstAnswers = Object.fromEntries(
      qrmTpl.questions.map((q, idx) => [q.id, idx < 17 ? "4" : "0"]), // 17 * 4 = 68 pts
    );
    const secondAnswers = Object.fromEntries(
      qrmTpl.questions.map((q, idx) => [q.id, idx < 6 ? "4" : "0"]), // 6 * 4 = 24 pts
    );

    const s1 = scoreClinicalQuestionnaire("qrm", firstAnswers);
    const s2 = scoreClinicalQuestionnaire("qrm", secondAnswers);

    const evolution = compareQuestionnaireScores([
      { id: "c1", submittedAt: "2026-10-01T12:00:00.000Z", scoreSummary: s1 },
      { id: "c2", submittedAt: "2026-12-01T12:00:00.000Z", scoreSummary: s2 },
    ]);

    expect(evolution.firstScore).toBe(68);
    expect(evolution.latestScore).toBe(24);
    expect(evolution.deltaFromPrevious).toBe(-44);
    expect(evolution.trend).toBe("improved");
  });

  it("provides an idempotent SQL migration and extends Prisma schema cleanly", () => {
    const migrationSql = readRepoFile(
      "packages/db/prisma/migrations/20261229050000_clinical_questionnaires/migration.sql",
    );
    expect(migrationSql).toContain('ALTER TABLE "AnamnesisForm" ADD COLUMN IF NOT EXISTS "templateKey"');
    expect(migrationSql).toContain('ALTER TABLE "AnamnesisForm" ADD COLUMN IF NOT EXISTS "scoringConfig"');
    expect(migrationSql).toContain(
      'ALTER TABLE "AnamnesisForm" ADD COLUMN IF NOT EXISTS "shareScoreWithPatient"',
    );
    expect(migrationSql).toContain('CREATE INDEX IF NOT EXISTS "AnamnesisForm_templateKey_idx"');
    expect(migrationSql).toContain('ALTER TABLE "AnamnesisResponse" ADD COLUMN IF NOT EXISTS "scoreSummary"');

    const schemaPrisma = readRepoFile("packages/db/prisma/schema.prisma");
    expect(schemaPrisma).toContain("templateKey           String?");
    expect(schemaPrisma).toContain("scoringConfig         Json?");
    expect(schemaPrisma).toContain("shareScoreWithPatient Boolean             @default(false)");
    expect(schemaPrisma).toContain("scoreSummary Json?");
  });
});
