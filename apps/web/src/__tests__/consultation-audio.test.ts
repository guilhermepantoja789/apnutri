import { mkdtemp, readdir, rm, utimes, writeFile } from "fs/promises";
import os from "os";
import path from "path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

const {
  mockGetAuthenticatedApiUser,
  mockRateLimit,
  mockUserFindUnique,
  mockAppointmentFindFirst,
  mockConsentCreate,
  mockAiUsageCreate,
  mockAuditCreate,
  mockGetAiConfigFromEnv,
  mockTranscribeAndSummarize,
} = vi.hoisted(() => ({
  mockGetAuthenticatedApiUser: vi.fn(),
  mockRateLimit: vi.fn(),
  mockUserFindUnique: vi.fn(),
  mockAppointmentFindFirst: vi.fn(),
  mockConsentCreate: vi.fn(),
  mockAiUsageCreate: vi.fn(),
  mockAuditCreate: vi.fn(),
  mockGetAiConfigFromEnv: vi.fn(),
  mockTranscribeAndSummarize: vi.fn(),
}));

vi.mock("@apnutri/db", async () => {
  const actualSecurity = await vi.importActual<typeof import("../../../../packages/db/src/security")>(
    "../../../../packages/db/src/security",
  );
  return {
    prisma: {
      user: { findUnique: mockUserFindUnique },
      appointment: { findFirst: mockAppointmentFindFirst },
      consentRecord: { create: mockConsentCreate },
      aiUsageLog: { create: mockAiUsageCreate },
      auditLog: { create: mockAuditCreate },
    },
    Channel: { WEB: "WEB", WHATSAPP: "WHATSAPP" },
    hashIp: actualSecurity.hashIp,
    sanitizeLogError: actualSecurity.sanitizeLogError,
  };
});

vi.mock("@/lib/session", () => ({
  getAuthenticatedApiUser: mockGetAuthenticatedApiUser,
}));

vi.mock("@/lib/rate-limit", () => ({
  rateLimit: mockRateLimit,
  getClientIp: () => "203.0.113.10",
}));

vi.mock("@apnutri/ai", async () => {
  const actual = await vi.importActual<typeof import("../../../../packages/ai/src/index")>(
    "../../../../packages/ai/src/index",
  );
  return {
    ...actual,
    getAiConfigFromEnv: mockGetAiConfigFromEnv,
    transcribeAndSummarizeConsultation: mockTranscribeAndSummarize,
  };
});

import { POST as transcribeAudioPost } from "../app/api/clinical/transcribe-audio/route";
import {
  cleanupStaleTempAudioFiles,
  getConsultationAudioTempDir,
  mergeClinicalListField,
} from "../lib/consultation-audio";

function makeValidWebmBytes(): Uint8Array<ArrayBuffer> {
  // EBML header magic bytes (0x1A 0x45 0xDF 0xA3) + dummy payload
  return new Uint8Array([0x1a, 0x45, 0xdf, 0xa3, 0x9f, 0x42, 0x86, 0x81, 0x01, 0x42, 0xf7, 0x81]);
}

describe("POST /api/clinical/transcribe-audio & LGPD temp audio lifecycle (APN-25)", () => {
  let tmpUploadRoot = "";
  const originalUploadDir = process.env.UPLOAD_DIR;
  const originalMaxMb = process.env.CONSULTATION_AUDIO_MAX_MB;

  beforeEach(async () => {
    vi.clearAllMocks();
    tmpUploadRoot = await mkdtemp(path.join(os.tmpdir(), "apnutri-audio-test-"));
    process.env.UPLOAD_DIR = tmpUploadRoot;
    delete process.env.CONSULTATION_AUDIO_MAX_MB;

    mockRateLimit.mockResolvedValue(true);
    mockUserFindUnique.mockResolvedValue({ id: "patient_1", deletedAt: null });
    mockAppointmentFindFirst.mockResolvedValue({ id: "appt_1" });
    mockConsentCreate.mockResolvedValue({ id: "consent_1" });
    mockAiUsageCreate.mockResolvedValue({ id: "usage_1" });
    mockAuditCreate.mockResolvedValue({ id: "audit_1" });
    mockGetAiConfigFromEnv.mockReturnValue({
      provider: "gemini",
      apiKey: "test-key",
      model: "gemini-2.5-flash",
    });
  });

  afterEach(async () => {
    if (originalUploadDir === undefined) delete process.env.UPLOAD_DIR;
    else process.env.UPLOAD_DIR = originalUploadDir;

    if (originalMaxMb === undefined) delete process.env.CONSULTATION_AUDIO_MAX_MB;
    else process.env.CONSULTATION_AUDIO_MAX_MB = originalMaxMb;

    if (tmpUploadRoot) {
      await rm(tmpUploadRoot, { recursive: true, force: true }).catch(() => null);
    }
  });

  it("returns 401 when request is unauthenticated", async () => {
    mockGetAuthenticatedApiUser.mockResolvedValueOnce(null);
    const req = new NextRequest("http://localhost/api/clinical/transcribe-audio", { method: "POST" });
    const res = await transcribeAudioPost(req);
    expect(res.status).toBe(401);
    expect(mockTranscribeAndSummarize).not.toHaveBeenCalled();
  });

  it("returns 403 Forbidden when authenticated user is PATIENT", async () => {
    mockGetAuthenticatedApiUser.mockResolvedValueOnce({
      user: { id: "patient_1", role: "PATIENT", twoFactorEnabled: false },
    });
    const req = new NextRequest("http://localhost/api/clinical/transcribe-audio", { method: "POST" });
    const res = await transcribeAudioPost(req);
    expect(res.status).toBe(403);
    expect(mockTranscribeAndSummarize).not.toHaveBeenCalled();
  });

  it("returns 400 when patient consentConfirmed is missing or false", async () => {
    mockGetAuthenticatedApiUser.mockResolvedValueOnce({
      user: { id: "nutri_1", role: "NUTRITIONIST", twoFactorEnabled: true },
    });
    const form = new FormData();
    form.append("patientId", "patient_1");
    form.append("consentConfirmed", "false");
    form.append("audio", new File([makeValidWebmBytes()], "consulta.webm", { type: "audio/webm" }));

    const req = new NextRequest("http://localhost/api/clinical/transcribe-audio", {
      method: "POST",
      body: form,
    });
    const res = await transcribeAudioPost(req);
    const body = await res.json();

    expect(res.status).toBe(400);
    expect(body.error).toMatch(/consentimento/i);
    expect(mockTranscribeAndSummarize).not.toHaveBeenCalled();
  });

  it("rejects disguised files with invalid magic bytes cleanly with 400", async () => {
    mockGetAuthenticatedApiUser.mockResolvedValueOnce({
      user: { id: "nutri_1", role: "NUTRITIONIST", twoFactorEnabled: true },
    });
    const form = new FormData();
    form.append("patientId", "patient_1");
    form.append("consentConfirmed", "true");
    form.append(
      "audio",
      new File(["<html><script>alert(1)</script></html>"], "fake-audio.mp3", { type: "audio/mpeg" }),
    );

    const req = new NextRequest("http://localhost/api/clinical/transcribe-audio", {
      method: "POST",
      body: form,
    });
    const res = await transcribeAudioPost(req);
    const body = await res.json();

    expect(res.status).toBe(400);
    expect(body.error).toMatch(/magic bytes/i);
    expect(mockTranscribeAndSummarize).not.toHaveBeenCalled();
  });

  it("rejects audio exceeding CONSULTATION_AUDIO_MAX_MB with 400 before processing", async () => {
    process.env.CONSULTATION_AUDIO_MAX_MB = "1";
    mockGetAuthenticatedApiUser.mockResolvedValueOnce({
      user: { id: "admin_1", role: "ADMIN", twoFactorEnabled: true },
    });
    const oversized = new Uint8Array(1024 * 1024 + 512);
    oversized.set([0x1a, 0x45, 0xdf, 0xa3], 0);

    const form = new FormData();
    form.append("patientId", "patient_1");
    form.append("consentConfirmed", "true");
    form.append("audio", new File([oversized], "longa.webm", { type: "audio/webm" }));

    const req = new NextRequest("http://localhost/api/clinical/transcribe-audio", {
      method: "POST",
      body: form,
    });
    const res = await transcribeAudioPost(req);
    const body = await res.json();

    expect(res.status).toBe(400);
    expect(body.error).toMatch(/limite máximo/i);
    expect(mockTranscribeAndSummarize).not.toHaveBeenCalled();
  });

  it("processes valid audio, records ConsentRecord + AiUsageLog + AuditLog without leaking clinical text, and removes temp file", async () => {
    const logSpy = vi.spyOn(console, "log").mockImplementation(() => {});
    const warnSpy = vi.spyOn(console, "warn").mockImplementation(() => {});
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});

    const sensitivePhrase = "SEGREDO_CLINICO_GASTRITE_SEVERA_PACIENTE";
    mockGetAuthenticatedApiUser.mockResolvedValueOnce({
      user: { id: "nutri_1", role: "NUTRITIONIST", twoFactorEnabled: true },
    });

    const tempDir = getConsultationAudioTempDir(tmpUploadRoot);
    let filesPresentDuringProcessing = 0;

    mockTranscribeAndSummarize.mockImplementationOnce(async () => {
      const duringFiles = await readdir(tempDir);
      filesPresentDuringProcessing = duringFiles.length;
      return {
        summary: `Resumo contendo ${sensitivePhrase}`,
        objectives: "Redução de peso.",
        dietaryRoutine: "Café, almoço e jantar.",
        symptomsAndHistory: sensitivePhrase,
        lifestyleHabits: "Sono irregular.",
        agreedConduct: "Ajuste alimentar gradual.",
        alerts: ["Intolerância à lactose"],
        suggestedAllergies: ["Lactose"],
        suggestedRestrictions: ["Sem fritura"],
        rawTranscript: `Transcrição completa: ${sensitivePhrase}`,
        provider: "gemini",
        model: "gemini-2.5-flash",
      };
    });

    const form = new FormData();
    form.append("patientId", "patient_1");
    form.append("consentConfirmed", "true");
    form.append("appointmentId", "appt_1");
    form.append("durationSec", "420");
    form.append("audio", new File([makeValidWebmBytes()], "consulta.webm", { type: "audio/webm" }));

    const req = new NextRequest("http://localhost/api/clinical/transcribe-audio", {
      method: "POST",
      headers: { "user-agent": "Vitest-Agent/1.0" },
      body: form,
    });

    try {
      const res = await transcribeAudioPost(req);
      const body = await res.json();

      expect(res.status).toBe(200);
      expect(filesPresentDuringProcessing).toBe(1);

      // Guaranteed temp file removal after success
      const remainingFiles = await readdir(tempDir);
      expect(remainingFiles).toEqual([]);

      // Governance & LGPD records
      expect(mockConsentCreate).toHaveBeenCalledWith({
        data: expect.objectContaining({
          userId: "patient_1",
          purpose: "ai_consultation_audio",
          granted: true,
        }),
      });
      expect(mockAiUsageCreate).toHaveBeenCalledWith({
        data: expect.objectContaining({
          userId: "nutri_1",
          feature: "consultation_audio",
          channel: "WEB",
          model: "gemini-2.5-flash",
        }),
      });
      expect(mockAuditCreate).toHaveBeenCalledWith({
        data: expect.objectContaining({
          userId: "nutri_1",
          actorRole: "NUTRITIONIST",
          action: "clinical.audio_transcribe",
          entity: "User",
          entityId: "patient_1",
          meta: expect.objectContaining({
            provider: "gemini",
            model: "gemini-2.5-flash",
            durationSec: 420,
            mimeType: "audio/webm",
          }),
        }),
      });

      // Zero leakage of clinical text into AuditLog or console.*
      const auditJson = JSON.stringify(mockAuditCreate.mock.calls[0][0]);
      expect(auditJson).not.toContain(sensitivePhrase);
      expect(auditJson).not.toContain("Transcrição completa");
      expect(auditJson).not.toContain("Lactose");

      const consoleOutput = [
        ...logSpy.mock.calls.flat(),
        ...warnSpy.mock.calls.flat(),
        ...errorSpy.mock.calls.flat(),
      ].join(" ");
      expect(consoleOutput).not.toContain(sensitivePhrase);

      expect(body.result.suggestedAllergies).toEqual(["Lactose"]);
      expect(body.formattedNote).toContain("## Registro de Consulta (Assistido por IA)");
    } finally {
      logSpy.mockRestore();
      warnSpy.mockRestore();
      errorSpy.mockRestore();
    }
  });

  it("unconditionally deletes temp audio file when AI provider throws an error", async () => {
    mockGetAuthenticatedApiUser.mockResolvedValueOnce({
      user: { id: "nutri_1", role: "NUTRITIONIST", twoFactorEnabled: true },
    });

    const tempDir = getConsultationAudioTempDir(tmpUploadRoot);
    let filesPresentBeforeThrow = 0;

    mockTranscribeAndSummarize.mockImplementationOnce(async () => {
      const duringFiles = await readdir(tempDir);
      filesPresentBeforeThrow = duringFiles.length;
      throw new Error("Gemini API 503: upstream unavailable");
    });

    const form = new FormData();
    form.append("patientId", "patient_1");
    form.append("consentConfirmed", "true");
    form.append("audio", new File([makeValidWebmBytes()], "consulta.webm", { type: "audio/webm" }));

    const req = new NextRequest("http://localhost/api/clinical/transcribe-audio", {
      method: "POST",
      body: form,
    });

    const res = await transcribeAudioPost(req);
    expect(res.status).toBe(502);
    expect(filesPresentBeforeThrow).toBe(1);

    // Crucial LGPD invariant: temp audio is removed even when AI throws
    const remainingFiles = await readdir(tempDir);
    expect(remainingFiles).toEqual([]);
  });

  it("cleanupStaleTempAudioFiles removes only stale files and keeps fresh ones", async () => {
    const dir = await mkdtemp(path.join(os.tmpdir(), "apnutri-stale-audio-"));
    try {
      const stalePath = path.join(dir, "stale-recording.webm");
      const freshPath = path.join(dir, "fresh-recording.webm");
      await writeFile(stalePath, makeValidWebmBytes());
      await writeFile(freshPath, makeValidWebmBytes());

      const oneHourAgo = new Date(Date.now() - 60 * 60_000);
      await utimes(stalePath, oneHourAgo, oneHourAgo);

      const removed = await cleanupStaleTempAudioFiles(dir, 30 * 60_000);
      expect(removed).toBe(1);

      const remaining = await readdir(dir);
      expect(remaining).toEqual(["fresh-recording.webm"]);
    } finally {
      await rm(dir, { recursive: true, force: true }).catch(() => null);
    }
  });

  it("mergeClinicalListField merges allergies/restrictions cleanly without overwriting or duplicating", () => {
    expect(mergeClinicalListField("Camarão, Amendoim", ["amendoim", "Lactose", "camarao", "Nozes"])).toBe(
      "Camarão, Amendoim, Lactose, Nozes",
    );
    expect(mergeClinicalListField(null, ["Sem glúten", "Vegetariano"])).toBe("Sem glúten, Vegetariano");
  });
});
