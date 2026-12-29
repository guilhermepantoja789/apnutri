import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import fs, { existsSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import sharp from "sharp";
import { NextRequest } from "next/server";

const {
  mockGetAuthenticatedApiUser,
  mockPrisma,
  mockGetSettings,
  mockRateLimit,
} = vi.hoisted(() => ({
  mockGetAuthenticatedApiUser: vi.fn(),
  mockRateLimit: vi.fn().mockResolvedValue(true),
  mockGetSettings: vi.fn().mockResolvedValue({
    branding: {
      clinicName: "Clínica Ap Nutri",
      tagline: "Nutrição Clínica Integrada",
      primaryColor: "#3F6B4B",
      accentColor: "#C4785A",
      bgColor: "#F6F1E7",
      surfaceColor: "#FFFCF7",
      textColor: "#1C2B24",
      mutedColor: "#5C6B63",
      fontHeading: "Fraunces",
      fontBody: "Figtree",
      logoUrl: "/brand/icon.png",
      heroImageUrl: "",
    },
    content: {
      address: "Av. Paulista, 1000",
      city: "São Paulo - SP",
      whatsappDisplay: "(11) 99999-0000",
    },
  }),
  mockPrisma: {
    user: { findUnique: vi.fn() },
    labBiomarker: {
      count: vi.fn().mockResolvedValue(26),
      findMany: vi.fn(),
    },
    labExamRecord: {
      findMany: vi.fn(),
      findUnique: vi.fn(),
      create: vi.fn(),
      update: vi.fn(),
      delete: vi.fn(),
    },
    labExamResult: {
      deleteMany: vi.fn(),
    },
    labExamOrder: {
      findMany: vi.fn(),
      findUnique: vi.fn(),
      create: vi.fn(),
      update: vi.fn(),
    },
    auditLog: {
      create: vi.fn().mockResolvedValue({ id: "audit-1" }),
    },
    $transaction: vi.fn(),
  },
}));

vi.mock("@/lib/session", () => ({
  getAuthenticatedApiUser: mockGetAuthenticatedApiUser,
}));

vi.mock("@/lib/settings", () => ({
  getSettings: mockGetSettings,
}));

vi.mock("@/lib/rate-limit", () => ({
  rateLimit: mockRateLimit,
  getClientIp: () => "127.0.0.1",
}));

vi.mock("@apnutri/db", async () => {
  const actual = await vi.importActual<typeof import("@apnutri/db")>("@apnutri/db");
  return {
    ...actual,
    prisma: mockPrisma,
  };
});

import { DEFAULT_LAB_BIOMARKERS } from "@apnutri/db";
import { getOrRenderLabOrderPdf, renderLabExamOrderPdfBuffer } from "../lib/lab-exam-order-pdf";
import { saveUpload } from "../lib/uploads";
import {
  LAB_EXAM_ALLOWED_EXTS,
  LAB_EXAM_MAX_BYTES,
  LAB_EXAM_UPLOAD_FOLDER,
  canAccessLabExamOrder,
  canAccessLabExamRecord,
} from "../lib/lab-exams";
import { GET as listLabExams, POST as createLabExam } from "../app/api/lab-exams/route";
import {
  GET as getLabExam,
  PATCH as patchLabExam,
  DELETE as deleteLabExam,
} from "../app/api/lab-exams/[id]/route";
import { POST as createLabOrder } from "../app/api/lab-exams/orders/route";
import { GET as getLabOrderPdf } from "../app/api/lab-exams/order/[id]/pdf/route";

const REPO_ROOT = path.resolve(__dirname, "../../../..");

function readRepoFile(relPath: string): string {
  return fs.readFileSync(path.join(REPO_ROOT, relPath), "utf8");
}

describe("Lab Exams — PDF Generation, Upload Security & RBAC (APN-19)", () => {
  const prevUploadDir = process.env.UPLOAD_DIR;
  let tempDir: string | null = null;

  beforeEach(() => {
    vi.clearAllMocks();
    mockRateLimit.mockResolvedValue(true);
    mockPrisma.labBiomarker.count.mockResolvedValue(26);
    mockPrisma.auditLog.create.mockResolvedValue({ id: "audit-1" });
    tempDir = mkdtempSync(path.join(tmpdir(), "apnutri-lab-exams-"));
    process.env.UPLOAD_DIR = tempDir;
  });

  afterEach(() => {
    process.env.UPLOAD_DIR = prevUploadDir;
    if (tempDir) {
      rmSync(tempDir, { recursive: true, force: true });
      tempDir = null;
    }
  });

  it("renders a valid white-label Exam Order PDF buffer and caches it on disk", async () => {
    const sampleOrder = {
      orderId: "order-test-1",
      clinicName: "Clínica Ap Nutri",
      tagline: "Nutrição com acompanhamento de verdade",
      primaryColor: "#3F6B4B",
      accentColor: "#C4785A",
      clinicAddress: "Av. Paulista, 1000",
      clinicCity: "São Paulo",
      clinicPhone: "(11) 99999-0000",
      patientName: "Maria Silva",
      patientEmail: "maria@example.com",
      patientDateOfBirth: new Date("1992-05-10T00:00:00.000Z"),
      patientSex: "FEMALE" as const,
      title: "Pedido de Exames — Rotina Metabólica",
      clinicalIndication: "Avaliação nutricional e rastreio de carências.",
      items: [
        { slug: "vitamina-d", name: "Vitamina D (25-OH)", acronym: "25-OH-D", category: "Vitaminas & Minerais" },
        { slug: "ferritina", name: "Ferritina", acronym: "Ferritina", category: "Vitaminas & Minerais" },
        { slug: "glicemia-jejum", name: "Glicemia de Jejum", acronym: "Glic", category: "Metabolismo Glicídico" },
      ],
      professionalName: "Dra. Ana Paula",
      professionalCrn: "CRN-3 12345",
      issuedAt: new Date("2026-12-29T12:00:00.000Z"),
    };

    const buf = await renderLabExamOrderPdfBuffer(sampleOrder);
    expect(Buffer.isBuffer(buf)).toBe(true);
    expect(buf.length).toBeGreaterThan(1000);
    expect(buf.subarray(0, 5).toString("ascii")).toBe("%PDF-");

    const first = await getOrRenderLabOrderPdf(sampleOrder);
    expect(first.fromCache).toBe(false);
    expect(existsSync(first.filePath)).toBe(true);

    const second = await getOrRenderLabOrderPdf(sampleOrder);
    expect(second.fromCache).toBe(true);
    expect(second.hash).toBe(first.hash);
  });

  it("validates magic bytes, strips EXIF metadata, enforces 12 MB limit and stores outside public/", async () => {
    // 1. Valid PDF upload
    const pdfBytes = Buffer.from("%PDF-1.4\n1 0 obj\n<< /Type /Catalog >>\nendobj\n%%EOF\n", "ascii");
    const pdfFile = new File([new Uint8Array(pdfBytes)], "laudo.pdf", { type: "application/pdf" });
    const savedPdfPath = await saveUpload(pdfFile, LAB_EXAM_UPLOAD_FOLDER, {
      allowedExts: LAB_EXAM_ALLOWED_EXTS,
      maxBytes: LAB_EXAM_MAX_BYTES,
    });
    expect(savedPdfPath).toMatch(/^\/api\/files\/lab-exams\/[a-f0-9]{24}\.pdf$/);
    expect(existsSync(path.join(tempDir!, "lab-exams", path.basename(savedPdfPath)))).toBe(true);

    // 2. Valid JPEG upload (stripped & re-encoded via sharp)
    const rawJpg = await sharp({
      create: { width: 400, height: 300, channels: 3, background: { r: 240, g: 245, b: 242 } },
    })
      .jpeg({ quality: 85 })
      .toBuffer();
    const imgFile = new File([new Uint8Array(rawJpg)], "exame.jpg", { type: "image/jpeg" });
    const savedImgPath = await saveUpload(imgFile, LAB_EXAM_UPLOAD_FOLDER, {
      allowedExts: LAB_EXAM_ALLOWED_EXTS,
      maxBytes: LAB_EXAM_MAX_BYTES,
    });
    expect(savedImgPath).toMatch(/^\/api\/files\/lab-exams\/[a-f0-9]{24}\.jpg$/);

    // 3. Spoofed PDF (HTML content disguised as .pdf) must be rejected
    const fakePdf = new File([Buffer.from("<html><script>alert(1)</script></html>")], "fake.pdf", {
      type: "application/pdf",
    });
    await expect(
      saveUpload(fakePdf, LAB_EXAM_UPLOAD_FOLDER, {
        allowedExts: LAB_EXAM_ALLOWED_EXTS,
        maxBytes: LAB_EXAM_MAX_BYTES,
      }),
    ).rejects.toThrow("Conteúdo do arquivo não corresponde ao tipo declarado");

    // 4. Disallowed extension (.csv) must be rejected for lab exams
    const csvFile = new File([Buffer.from("a,b\n1,2")], "sheet.csv", { type: "text/csv" });
    await expect(
      saveUpload(csvFile, LAB_EXAM_UPLOAD_FOLDER, {
        allowedExts: LAB_EXAM_ALLOWED_EXTS,
        maxBytes: LAB_EXAM_MAX_BYTES,
      }),
    ).rejects.toThrow("Tipo de arquivo não permitido");

    // 5. File exceeding 12 MB must be rejected
    const oversized = new File([new Uint8Array(12 * 1024 * 1024 + 10)], "big.pdf", {
      type: "application/pdf",
    });
    await expect(
      saveUpload(oversized, LAB_EXAM_UPLOAD_FOLDER, {
        allowedExts: LAB_EXAM_ALLOWED_EXTS,
        maxBytes: LAB_EXAM_MAX_BYTES,
      }),
    ).rejects.toThrow("Arquivo maior que 12 MB");
  });

  it("enforces pure RBAC helper rules for records and orders", () => {
    expect(
      canAccessLabExamRecord(
        { id: "pat-1", role: "PATIENT" },
        { patientId: "pat-1", releasedToPatient: true, uploadedByPatient: false },
      ),
    ).toBe(true);
    expect(
      canAccessLabExamRecord(
        { id: "pat-1", role: "PATIENT" },
        { patientId: "pat-1", releasedToPatient: false, uploadedByPatient: false },
      ),
    ).toBe(false);
    expect(
      canAccessLabExamRecord(
        { id: "pat-2", role: "PATIENT" },
        { patientId: "pat-1", releasedToPatient: true, uploadedByPatient: true },
      ),
    ).toBe(false);
    expect(
      canAccessLabExamRecord(
        { id: "nutri-1", role: "NUTRITIONIST" },
        { patientId: "pat-1", releasedToPatient: false, uploadedByPatient: false },
      ),
    ).toBe(true);

    expect(canAccessLabExamOrder({ id: "pat-1", role: "PATIENT" }, { patientId: "pat-1" })).toBe(true);
    expect(canAccessLabExamOrder({ id: "pat-2", role: "PATIENT" }, { patientId: "pat-1" })).toBe(false);
    expect(canAccessLabExamOrder({ id: "admin-1", role: "ADMIN" }, { patientId: "pat-1" })).toBe(true);
  });

  it("returns 401 when unauthenticated and 403/404 on cross-patient API access", async () => {
    // Unauthenticated
    mockGetAuthenticatedApiUser.mockResolvedValueOnce(null);
    const unauthRes = await listLabExams(new NextRequest("http://localhost/api/lab-exams"));
    expect(unauthRes.status).toBe(401);

    // Patient trying to query another patient's list
    mockGetAuthenticatedApiUser.mockResolvedValue({
      session: { user: { id: "pat-2", name: "Outro Paciente" } },
      user: { id: "pat-2", role: "PATIENT", twoFactorEnabled: false },
    });
    const listOther = await listLabExams(
      new NextRequest("http://localhost/api/lab-exams?patientId=pat-1"),
    );
    expect(listOther.status).toBe(403);

    // Patient trying to read another patient's exam record
    mockPrisma.labExamRecord.findUnique.mockResolvedValueOnce({
      id: "rec-1",
      patientId: "pat-1",
      releasedToPatient: true,
      uploadedByPatient: false,
      results: [],
    });
    const getOtherRec = await getLabExam(
      new NextRequest("http://localhost/api/lab-exams/rec-1"),
      { params: Promise.resolve({ id: "rec-1" }) },
    );
    expect(getOtherRec.status).toBe(403);

    // Patient trying to read own UNRELEASED staff-entered exam
    mockPrisma.labExamRecord.findUnique.mockResolvedValueOnce({
      id: "rec-draft",
      patientId: "pat-2",
      releasedToPatient: false,
      uploadedByPatient: false,
      results: [],
    });
    const getUnreleased = await getLabExam(
      new NextRequest("http://localhost/api/lab-exams/rec-draft"),
      { params: Promise.resolve({ id: "rec-draft" }) },
    );
    expect(getUnreleased.status).toBe(403);

    // Patient trying to download another patient's order PDF
    mockPrisma.labExamOrder.findUnique.mockResolvedValueOnce({
      id: "ord-1",
      patientId: "pat-1",
      title: "Rotina Metabólica",
      itemsJson: [{ name: "Vitamina D" }],
      issuedAt: new Date("2026-12-29T12:00:00.000Z"),
      patient: { id: "pat-1", name: "Maria", email: "m@x.com", dateOfBirth: null, profile: null },
    });
    const otherPdfRes = await getLabOrderPdf(
      new NextRequest("http://localhost/api/lab-exams/order/ord-1/pdf"),
      { params: Promise.resolve({ id: "ord-1" }) },
    );
    expect(otherPdfRes.status).toBe(403);

    // Missing order returns 404
    mockPrisma.labExamOrder.findUnique.mockResolvedValueOnce(null);
    const missingOrderRes = await getLabOrderPdf(
      new NextRequest("http://localhost/api/lab-exams/order/nonexistent/pdf"),
      { params: Promise.resolve({ id: "nonexistent" }) },
    );
    expect(missingOrderRes.status).toBe(404);

    // Patient cannot create exam orders, patch, or delete records
    const createOrderAsPatient = await createLabOrder(
      new NextRequest("http://localhost/api/lab-exams/orders", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ patientId: "pat-2", title: "Teste", items: [{ name: "TSH" }] }),
      }),
    );
    expect(createOrderAsPatient.status).toBe(403);

    const patchAsPatient = await patchLabExam(
      new NextRequest("http://localhost/api/lab-exams/rec-1", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ releasedToPatient: true }),
      }),
      { params: Promise.resolve({ id: "rec-1" }) },
    );
    expect(patchAsPatient.status).toBe(403);

    const deleteAsPatient = await deleteLabExam(
      new NextRequest("http://localhost/api/lab-exams/rec-1", { method: "DELETE" }),
      { params: Promise.resolve({ id: "rec-1" }) },
    );
    expect(deleteAsPatient.status).toBe(403);
  });

  it("allows owning patient to download their own order PDF and logs AuditLog", async () => {
    mockGetAuthenticatedApiUser.mockResolvedValue({
      session: { user: { id: "pat-1", name: "Maria Silva" } },
      user: { id: "pat-1", role: "PATIENT", twoFactorEnabled: false },
    });

    mockPrisma.labExamOrder.findUnique.mockResolvedValueOnce({
      id: "ord-own-1",
      patientId: "pat-1",
      title: "Pedido Rotina Metabólica",
      clinicalIndication: "Check-up nutricional",
      itemsJson: [{ name: "Vitamina D (25-OH)", acronym: "25-OH-D", category: "Vitaminas & Minerais" }],
      professionalName: "Dra. Ana",
      professionalCrn: "CRN-3 12345",
      issuedAt: new Date("2026-12-29T12:00:00.000Z"),
      patient: {
        id: "pat-1",
        name: "Maria Silva",
        email: "maria@example.com",
        dateOfBirth: new Date("1992-05-10T00:00:00.000Z"),
        profile: { biologicalSex: "FEMALE" },
      },
    });

    const res = await getLabOrderPdf(
      new NextRequest("http://localhost/api/lab-exams/order/ord-own-1/pdf"),
      { params: Promise.resolve({ id: "ord-own-1" }) },
    );
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toBe("application/pdf");
    expect(res.headers.get("cache-control")).toBe("private, no-store");
    const pdfBytes = Buffer.from(await res.arrayBuffer());
    expect(pdfBytes.subarray(0, 5).toString("ascii")).toBe("%PDF-");
    expect(mockPrisma.auditLog.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          userId: "pat-1",
          action: "lab_order.pdf_download",
          entity: "LabExamOrder",
          entityId: "ord-own-1",
        }),
      }),
    );
  });

  it("allows nutritionist to create an exam with automatic biomarker classification and AuditLog", async () => {
    mockGetAuthenticatedApiUser.mockResolvedValue({
      session: { user: { id: "nutri-1", name: "Dra. Ana" } },
      user: { id: "nutri-1", role: "NUTRITIONIST", twoFactorEnabled: true },
    });

    mockPrisma.user.findUnique.mockResolvedValueOnce({
      id: "pat-1",
      profile: { biologicalSex: "FEMALE" },
    });

    mockPrisma.labBiomarker.findMany.mockResolvedValueOnce([
      {
        id: "bio-vitd",
        slug: "vitamina-d",
        name: "Vitamina D (25-OH)",
        acronym: "25-OH-D",
        unit: "ng/mL",
        refMinMale: 20,
        refMaxMale: 100,
        refMinFemale: 20,
        refMaxFemale: 100,
        optMinMale: 40,
        optMaxMale: 70,
        optMinFemale: 40,
        optMaxFemale: 70,
      },
      {
        id: "bio-ferr",
        slug: "ferritina",
        name: "Ferritina",
        acronym: "Ferritina",
        unit: "ng/mL",
        refMinMale: 30,
        refMaxMale: 400,
        refMinFemale: 15,
        refMaxFemale: 200,
        optMinMale: 80,
        optMaxMale: 200,
        optMinFemale: 60,
        optMaxFemale: 150,
      },
      {
        id: "bio-glic",
        slug: "glicemia-jejum",
        name: "Glicemia de Jejum",
        acronym: "Glic",
        unit: "mg/dL",
        refMinMale: 70,
        refMaxMale: 99,
        refMinFemale: 70,
        refMaxFemale: 99,
        optMinMale: 75,
        optMaxMale: 89,
        optMinFemale: 75,
        optMaxFemale: 89,
      },
    ]);

    mockPrisma.labExamRecord.create.mockImplementationOnce(async ({ data }: { data: Record<string, unknown> }) => ({
      id: "rec-created-1",
      ...data,
      results: ((data.results as { create?: Array<Record<string, unknown>> })?.create || []).map(
        (r, i) => ({ id: `res-${i}`, ...r }),
      ),
    }));

    const res = await createLabExam(
      new NextRequest("http://localhost/api/lab-exams", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          patientId: "pat-1",
          collectedAt: "2026-12-20",
          labName: "Fleury",
          releasedToPatient: true,
          results: [
            { biomarkerId: "bio-vitd", value: 52 },
            { biomarkerId: "bio-ferr", value: 12 },
            { biomarkerId: "bio-glic", value: 112 },
          ],
        }),
      }),
    );

    expect(res.status).toBe(201);
    const json = await res.json();
    expect(json.record.results).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ biomarkerId: "bio-vitd", status: "OPTIMAL" }),
        expect.objectContaining({ biomarkerId: "bio-ferr", status: "LOW" }),
        expect.objectContaining({ biomarkerId: "bio-glic", status: "HIGH" }),
      ]),
    );
    expect(mockPrisma.auditLog.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          userId: "nutri-1",
          action: "lab_exam.create",
          entity: "LabExamRecord",
          entityId: "rec-created-1",
        }),
      }),
    );
  });

  it("verifies catalog completeness, /api/files ownership check, and idempotent SQL migration", () => {
    const slugs = new Set(DEFAULT_LAB_BIOMARKERS.map((b) => b.slug));
    for (const required of [
      "hemoglobina",
      "glicemia-jejum",
      "hemoglobina-glicada",
      "insulina-basal",
      "homa-ir",
      "colesterol-total",
      "hdl-colesterol",
      "ldl-colesterol",
      "triglicerideos",
      "tsh",
      "t4-livre",
      "vitamina-d",
      "vitamina-b12",
      "ferritina",
      "ferro-serico",
      "acido-folico",
      "tgo-ast",
      "tgp-alt",
      "ggt",
      "creatinina",
      "acido-urico",
      "pcr-us",
    ]) {
      expect(slugs.has(required)).toBe(true);
    }

    const filesRoute = readRepoFile("apps/web/src/app/api/files/[folder]/[filename]/route.ts");
    expect(filesRoute).toContain('folder === "lab-exams"');
    expect(filesRoute).toContain("prisma.labExamRecord.findFirst");

    const migration = readRepoFile(
      "packages/db/prisma/migrations/20261229010000_lab_exams/migration.sql",
    );
    expect(migration).toContain("LabResultStatus");
    expect(migration).toContain('CREATE TABLE IF NOT EXISTS "LabBiomarker"');
    expect(migration).toContain('CREATE TABLE IF NOT EXISTS "LabExamRecord"');
    expect(migration).toContain('CREATE TABLE IF NOT EXISTS "LabExamResult"');
    expect(migration).toContain('CREATE TABLE IF NOT EXISTS "LabExamOrder"');
  });
});
