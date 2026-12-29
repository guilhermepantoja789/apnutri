import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import fs, { existsSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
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
    prescription: {
      findMany: vi.fn(),
      findUnique: vi.fn(),
      create: vi.fn(),
      update: vi.fn(),
      delete: vi.fn(),
    },
    prescriptionItem: {
      deleteMany: vi.fn(),
      createMany: vi.fn(),
    },
    prescriptionTemplate: {
      count: vi.fn().mockResolvedValue(5),
      findMany: vi.fn(),
      findUnique: vi.fn(),
      create: vi.fn(),
      update: vi.fn(),
      delete: vi.fn(),
    },
    auditLog: {
      create: vi.fn().mockResolvedValue({ id: "audit-rx-1" }),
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

import { DEFAULT_PRESCRIPTION_TEMPLATES } from "@apnutri/db";
import {
  canAccessPrescription,
  cloneTemplateItemsForPrescription,
  createPrescriptionSchema,
  formatCompoundedFormulaLines,
  groupPrescriptionItemsByTiming,
  normalizeTemplateItems,
  type PrescriptionItemData,
} from "../lib/prescriptions";
import {
  getOrRenderPrescriptionPdf,
  renderPrescriptionPdfBuffer,
} from "../lib/prescription-pdf";
import {
  GET as listPrescriptions,
  POST as createPrescription,
} from "../app/api/prescriptions/route";
import {
  GET as getPrescription,
  PATCH as patchPrescription,
  DELETE as deletePrescription,
} from "../app/api/prescriptions/[id]/route";
import { GET as getPrescriptionPdf } from "../app/api/prescriptions/[id]/pdf/route";
import {
  GET as listTemplates,
  POST as createTemplate,
} from "../app/api/prescription-templates/route";
import {
  PATCH as patchTemplate,
  DELETE as deleteTemplate,
} from "../app/api/prescription-templates/[id]/route";

const REPO_ROOT = path.resolve(__dirname, "../../../..");

function readRepoFile(relPath: string): string {
  return fs.readFileSync(path.join(REPO_ROOT, relPath), "utf8");
}

describe("Digital Prescriptions & Formula Library (APN-20)", () => {
  const prevUploadDir = process.env.UPLOAD_DIR;
  let tempDir: string | null = null;

  beforeEach(() => {
    vi.clearAllMocks();
    mockRateLimit.mockResolvedValue(true);
    mockPrisma.prescriptionTemplate.count.mockResolvedValue(5);
    mockPrisma.auditLog.create.mockResolvedValue({ id: "audit-rx-1" });
    tempDir = mkdtempSync(path.join(tmpdir(), "apnutri-prescriptions-"));
    process.env.UPLOAD_DIR = tempDir;
  });

  afterEach(() => {
    process.env.UPLOAD_DIR = prevUploadDir;
    if (tempDir) {
      rmSync(tempDir, { recursive: true, force: true });
      tempDir = null;
    }
  });

  it("validates supplement + compounded formula schemas, formats compounded lines, and groups items by timing", () => {
    const valid = createPrescriptionSchema.safeParse({
      patientId: "pat-1",
      title: "Protocolo Sono & Imunidade",
      validityDays: 60,
      professionalName: "Dra. Ana Paula",
      professionalCrn: "CRN-3 12345",
      items: [
        {
          type: "SUPPLEMENT",
          name: "Vitamina D3 2.000 UI",
          dose: "1 cápsula",
          posology: "Ingerir após o almoço.",
          timingLabel: "Almoço",
          route: "Oral",
          quantityLabel: "1 frasco",
          duration: "60 dias",
        },
        {
          type: "COMPOUNDED",
          name: "Fórmula Noturna",
          composition: {
            actives: [
              { substance: "Magnésio Bisglicinato", dose: "200 mg" },
              { substance: "L-Teanina", dose: "150 mg" },
            ],
            pharmaceuticalForm: "Cápsulas vegetais",
            excipient: "Excipiente livre de glúten q.s.p. 1 dose",
          },
          dose: "1 dose",
          posology: "Tomar 1 dose 45 minutos antes de dormir.",
          timingLabel: "Antes de dormir",
          route: "Oral",
          quantityLabel: "Manipular 60 cápsulas",
          duration: "60 dias",
        },
      ],
    });
    expect(valid.success).toBe(true);

    // Compounded item without actives must be rejected
    const invalidCompounded = createPrescriptionSchema.safeParse({
      patientId: "pat-1",
      title: "Inválido",
      items: [
        {
          type: "COMPOUNDED",
          name: "Fórmula sem ativos",
          posology: "Tomar 1 cápsula",
          composition: { actives: [] },
        },
      ],
    });
    expect(invalidCompounded.success).toBe(false);

    // Format compounded lines
    const formatted = formatCompoundedFormulaLines({
      composition: {
        actives: [
          { substance: "Magnésio Bisglicinato", dose: "200 mg" },
          { substance: "L-Teanina", dose: "150 mg" },
        ],
        pharmaceuticalForm: "Cápsulas vegetais",
        excipient: "Excipiente livre de glúten q.s.p. 1 dose",
      },
      quantityLabel: "Manipular 60 cápsulas",
      dose: "1 dose",
    });
    expect(formatted.activeLines).toEqual([
      "Magnésio Bisglicinato — 200 mg",
      "L-Teanina — 150 mg",
    ]);
    expect(formatted.formulationLine).toContain("Cápsulas vegetais");
    expect(formatted.formulationLine).toContain("Excipiente livre de glúten");
    expect(formatted.dispenseLine).toContain("Manipular 60 cápsulas");

    // Grouping by clinical schedule order (Jejum -> Almoço -> Antes de dormir -> Conforme orientação)
    const grouped = groupPrescriptionItemsByTiming([
      { name: "Melatonina", timingLabel: "Antes de dormir" },
      { name: "Ômega-3", timingLabel: "Almoço" },
      { name: "L-Glutamina", timingLabel: "Jejum" },
      { name: "Item livre", timingLabel: null },
    ]);
    expect(grouped.map((g) => g.timing)).toEqual([
      "Jejum",
      "Almoço",
      "Antes de dormir",
      "Conforme orientação",
    ]);
  });

  it("deep-clones template items into a patient prescription without mutating the original template", () => {
    const sourceTemplateItems: PrescriptionItemData[] = normalizeTemplateItems(
      DEFAULT_PRESCRIPTION_TEMPLATES[1].items,
    );
    const originalFirstActiveDose = sourceTemplateItems[0].composition!.actives[0].dose;
    const originalName = sourceTemplateItems[0].name;

    const cloned = cloneTemplateItemsForPrescription(sourceTemplateItems);
    expect(cloned).toHaveLength(sourceTemplateItems.length);

    // Mutate cloned prescription freely
    cloned[0].name = "Fórmula Personalizada Paciente X";
    cloned[0].composition!.actives[0].dose = "350 mg";
    cloned[0].composition!.actives.push({ substance: "Inositol", dose: "500 mg" });

    // Source template must remain completely untouched
    expect(sourceTemplateItems[0].name).toBe(originalName);
    expect(sourceTemplateItems[0].composition!.actives[0].dose).toBe(originalFirstActiveDose);
    expect(sourceTemplateItems[0].composition!.actives).toHaveLength(4);
  });

  it("renders a valid white-label Prescription PDF buffer (%PDF-) and caches it on disk", async () => {
    const samplePrescription = {
      prescriptionId: "rx-pdf-test-1",
      clinicName: "Clínica Ap Nutri",
      tagline: "Nutrição com acompanhamento de verdade",
      primaryColor: "#3F6B4B",
      accentColor: "#C4785A",
      clinicAddress: "Av. Paulista, 1000",
      clinicCity: "São Paulo - SP",
      clinicPhone: "(11) 99999-0000",
      patientName: "Maria Silva",
      patientEmail: "maria@example.com",
      patientDateOfBirth: new Date("1992-05-10T00:00:00.000Z"),
      patientSex: "FEMALE" as const,
      title: "Receituário — Protocolo Sono & Imunidade",
      validityDays: 60,
      validUntil: new Date("2027-02-27T23:59:59.000Z"),
      durationLabel: "60 dias",
      generalNotes: "Manter hidratação adequada e retornar com exames atualizados.",
      items: [
        {
          type: "COMPOUNDED" as const,
          name: "Fórmula Noturna Relaxamento",
          composition: {
            actives: [
              { substance: "Magnésio Bisglicinato", dose: "200 mg" },
              { substance: "L-Teanina", dose: "150 mg" },
            ],
            pharmaceuticalForm: "Cápsulas vegetais",
            excipient: "Excipiente livre de glúten q.s.p. 1 dose",
          },
          dose: "1 dose",
          posology: "Tomar 1 dose 45 minutos antes de dormir.",
          timingLabel: "Antes de dormir",
          route: "Oral",
          quantityLabel: "Manipular 60 cápsulas",
          duration: "60 dias",
        },
        {
          type: "SUPPLEMENT" as const,
          name: "Vitamina D3 2.000 UI",
          dose: "1 cápsula",
          posology: "Ingerir 1 cápsula após o almoço.",
          timingLabel: "Almoço",
          route: "Oral",
          quantityLabel: "1 frasco",
          duration: "60 dias",
          suggestedBrand: "Veículo oleoso",
        },
      ],
      professionalName: "Dra. Ana Paula",
      professionalCrn: "CRN-3 12345",
      issuedAt: new Date("2026-12-29T12:00:00.000Z"),
    };

    const buf = await renderPrescriptionPdfBuffer(samplePrescription);
    expect(Buffer.isBuffer(buf)).toBe(true);
    expect(buf.length).toBeGreaterThan(1000);
    expect(buf.subarray(0, 5).toString("ascii")).toBe("%PDF-");

    const first = await getOrRenderPrescriptionPdf(samplePrescription);
    expect(first.fromCache).toBe(false);
    expect(existsSync(first.filePath)).toBe(true);

    const second = await getOrRenderPrescriptionPdf(samplePrescription);
    expect(second.fromCache).toBe(true);
    expect(second.hash).toBe(first.hash);
  });

  it("enforces RBAC on prescription, PDF, and template endpoints (401/403/404)", async () => {
    expect(canAccessPrescription({ id: "pat-1", role: "PATIENT" }, { patientId: "pat-1" })).toBe(true);
    expect(canAccessPrescription({ id: "pat-2", role: "PATIENT" }, { patientId: "pat-1" })).toBe(false);
    expect(canAccessPrescription({ id: "nutri-1", role: "NUTRITIONIST" }, { patientId: "pat-1" })).toBe(true);

    // 401 unauthenticated
    mockGetAuthenticatedApiUser.mockResolvedValueOnce(null);
    const unauthRes = await listPrescriptions(new NextRequest("http://localhost/api/prescriptions"));
    expect(unauthRes.status).toBe(401);

    // Authenticated as pat-2
    mockGetAuthenticatedApiUser.mockResolvedValue({
      session: { user: { id: "pat-2", name: "Outro Paciente" } },
      user: { id: "pat-2", role: "PATIENT", twoFactorEnabled: false },
    });

    // Patient querying another patient's list -> 403
    const listOther = await listPrescriptions(
      new NextRequest("http://localhost/api/prescriptions?patientId=pat-1"),
    );
    expect(listOther.status).toBe(403);

    // Patient reading another patient's prescription -> 403
    mockPrisma.prescription.findUnique.mockResolvedValueOnce({
      id: "rx-1",
      patientId: "pat-1",
      items: [],
    });
    const getOther = await getPrescription(
      new NextRequest("http://localhost/api/prescriptions/rx-1"),
      { params: Promise.resolve({ id: "rx-1" }) },
    );
    expect(getOther.status).toBe(403);

    // Patient downloading another patient's PDF -> 403
    mockPrisma.prescription.findUnique.mockResolvedValueOnce({
      id: "rx-1",
      patientId: "pat-1",
      title: "Prescrição Pat 1",
      issuedAt: new Date("2026-12-29T12:00:00.000Z"),
      items: [],
      patient: { id: "pat-1", name: "Maria", email: "m@x.com", dateOfBirth: null, profile: null },
    });
    const otherPdf = await getPrescriptionPdf(
      new NextRequest("http://localhost/api/prescriptions/rx-1/pdf"),
      { params: Promise.resolve({ id: "rx-1" }) },
    );
    expect(otherPdf.status).toBe(403);

    // Nonexistent prescription PDF -> 404
    mockPrisma.prescription.findUnique.mockResolvedValueOnce(null);
    const missingPdf = await getPrescriptionPdf(
      new NextRequest("http://localhost/api/prescriptions/missing/pdf"),
      { params: Promise.resolve({ id: "missing" }) },
    );
    expect(missingPdf.status).toBe(404);

    // Patient cannot create/edit/delete prescriptions or access template library
    const createAsPatient = await createPrescription(
      new NextRequest("http://localhost/api/prescriptions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ patientId: "pat-2", title: "Teste", items: [] }),
      }),
    );
    expect(createAsPatient.status).toBe(403);

    const patchAsPatient = await patchPrescription(
      new NextRequest("http://localhost/api/prescriptions/rx-1", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ isActive: false }),
      }),
      { params: Promise.resolve({ id: "rx-1" }) },
    );
    expect(patchAsPatient.status).toBe(403);

    const deleteAsPatient = await deletePrescription(
      new NextRequest("http://localhost/api/prescriptions/rx-1", { method: "DELETE" }),
      { params: Promise.resolve({ id: "rx-1" }) },
    );
    expect(deleteAsPatient.status).toBe(403);

    const listTplAsPatient = await listTemplates(
      new NextRequest("http://localhost/api/prescription-templates"),
    );
    expect(listTplAsPatient.status).toBe(403);

    const createTplAsPatient = await createTemplate(
      new NextRequest("http://localhost/api/prescription-templates", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({}),
      }),
    );
    expect(createTplAsPatient.status).toBe(403);

    const patchTplAsPatient = await patchTemplate(
      new NextRequest("http://localhost/api/prescription-templates/tpl-1", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({}),
      }),
      { params: Promise.resolve({ id: "tpl-1" }) },
    );
    expect(patchTplAsPatient.status).toBe(403);

    const deleteTplAsPatient = await deleteTemplate(
      new NextRequest("http://localhost/api/prescription-templates/tpl-1", { method: "DELETE" }),
      { params: Promise.resolve({ id: "tpl-1" }) },
    );
    expect(deleteTplAsPatient.status).toBe(403);
  });

  it("allows owning patient to download own PDF and nutritionist to create combined prescription with AuditLog", async () => {
    // 1. Owning patient downloads own PDF
    mockGetAuthenticatedApiUser.mockResolvedValue({
      session: { user: { id: "pat-1", name: "Maria Silva" } },
      user: { id: "pat-1", role: "PATIENT", twoFactorEnabled: false },
    });

    mockPrisma.prescription.findUnique.mockResolvedValueOnce({
      id: "rx-own-1",
      patientId: "pat-1",
      authorId: "nutri-1",
      title: "Receituário Imunidade",
      validityDays: 60,
      validUntil: new Date("2027-02-27T23:59:59.000Z"),
      durationLabel: "60 dias",
      generalNotes: "Tomar com refeições.",
      professionalName: "Dra. Ana Paula",
      professionalCrn: "CRN-3 12345",
      isActive: true,
      issuedAt: new Date("2026-12-29T12:00:00.000Z"),
      items: [
        {
          id: "item-1",
          type: "SUPPLEMENT",
          name: "Vitamina D3 2.000 UI",
          compositionJson: null,
          dose: "1 cápsula",
          posology: "Ingerir após o almoço.",
          timingLabel: "Almoço",
          route: "Oral",
          quantityLabel: "1 frasco",
          duration: "60 dias",
          suggestedBrand: null,
          recommendationItemId: null,
          notes: null,
          sortOrder: 0,
        },
      ],
      patient: {
        id: "pat-1",
        name: "Maria Silva",
        email: "maria@example.com",
        dateOfBirth: new Date("1992-05-10T00:00:00.000Z"),
        profile: { biologicalSex: "FEMALE" },
      },
    });

    const pdfRes = await getPrescriptionPdf(
      new NextRequest("http://localhost/api/prescriptions/rx-own-1/pdf"),
      { params: Promise.resolve({ id: "rx-own-1" }) },
    );
    expect(pdfRes.status).toBe(200);
    expect(pdfRes.headers.get("content-type")).toBe("application/pdf");
    expect(pdfRes.headers.get("cache-control")).toBe("private, no-store");
    const pdfBytes = Buffer.from(await pdfRes.arrayBuffer());
    expect(pdfBytes.subarray(0, 5).toString("ascii")).toBe("%PDF-");
    expect(mockPrisma.auditLog.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          userId: "pat-1",
          action: "prescription.pdf_download",
          entity: "Prescription",
          entityId: "rx-own-1",
        }),
      }),
    );

    // 2. Nutritionist creates a prescription combining supplement + compounded formula
    mockGetAuthenticatedApiUser.mockResolvedValue({
      session: { user: { id: "nutri-1", name: "Dra. Ana Paula" } },
      user: { id: "nutri-1", role: "NUTRITIONIST", twoFactorEnabled: true },
    });
    mockPrisma.user.findUnique.mockResolvedValueOnce({ id: "pat-1" });
    mockPrisma.prescription.create.mockImplementationOnce(
      async ({ data }: { data: Record<string, unknown> }) => ({
        id: "rx-created-1",
        patientId: data.patientId,
        authorId: data.authorId,
        appointmentId: data.appointmentId ?? null,
        title: data.title,
        validityDays: data.validityDays ?? null,
        validUntil: data.validUntil ?? null,
        durationLabel: data.durationLabel ?? null,
        generalNotes: data.generalNotes ?? null,
        professionalName: data.professionalName ?? null,
        professionalCrn: data.professionalCrn ?? null,
        isActive: data.isActive ?? true,
        issuedAt: data.issuedAt,
        sentWhatsappAt: null,
        createdAt: new Date("2026-12-29T12:00:00.000Z"),
        updatedAt: new Date("2026-12-29T12:00:00.000Z"),
        items: ((data.items as { create?: Array<Record<string, unknown>> })?.create || []).map(
          (it, idx) => ({
            id: `rx-item-${idx}`,
            ...it,
          }),
        ),
      }),
    );

    const createRes = await createPrescription(
      new NextRequest("http://localhost/api/prescriptions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          patientId: "pat-1",
          title: "Receituário Misto — Sono e Vitamina D",
          validityDays: 60,
          professionalCrn: "CRN-3 12345",
          items: [
            {
              type: "SUPPLEMENT",
              name: "Vitamina D3 2.000 UI",
              dose: "1 cápsula",
              posology: "Ingerir 1 cápsula após o almoço.",
              timingLabel: "Almoço",
              route: "Oral",
              quantityLabel: "1 frasco",
              duration: "60 dias",
            },
            {
              type: "COMPOUNDED",
              name: "Fórmula Noturna",
              composition: {
                actives: [
                  { substance: "Magnésio Bisglicinato", dose: "200 mg" },
                  { substance: "L-Teanina", dose: "150 mg" },
                ],
                pharmaceuticalForm: "Cápsulas vegetais",
                excipient: "Excipiente livre de glúten q.s.p. 1 dose",
              },
              dose: "1 dose",
              posology: "Tomar 1 dose antes de dormir.",
              timingLabel: "Antes de dormir",
              route: "Oral",
              quantityLabel: "Manipular 30 doses",
              duration: "30 dias",
            },
          ],
        }),
      }),
    );
    expect(createRes.status).toBe(201);
    const createdJson = await createRes.json();
    expect(createdJson.prescription.items).toHaveLength(2);
    expect(createdJson.prescription.items[1].type).toBe("COMPOUNDED");
    expect(createdJson.prescription.items[1].composition.actives).toHaveLength(2);
    expect(mockPrisma.auditLog.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          userId: "nutri-1",
          action: "prescription.create",
          entity: "Prescription",
          entityId: "rx-created-1",
        }),
      }),
    );
  });

  it("verifies idempotent SQL migration and initial clinical formula library catalog integrity", () => {
    const goals = new Set(DEFAULT_PRESCRIPTION_TEMPLATES.map((t) => t.clinicalGoal));
    for (const expectedGoal of [
      "Suporte Imunológico",
      "Sono & Ansiedade",
      "Hipertrofia",
      "SOP",
      "Saúde Intestinal",
    ]) {
      expect(goals.has(expectedGoal)).toBe(true);
    }

    const slugs = new Set<string>();
    for (const tpl of DEFAULT_PRESCRIPTION_TEMPLATES) {
      expect(slugs.has(tpl.slug)).toBe(false);
      slugs.add(tpl.slug);
      expect(tpl.items.length).toBeGreaterThanOrEqual(2);
      const hasCompounded = tpl.items.some((i) => i.type === "COMPOUNDED");
      expect(hasCompounded).toBe(true);
      for (const item of tpl.items) {
        expect(item.name.trim().length).toBeGreaterThan(0);
        expect(item.posology.trim().length).toBeGreaterThan(0);
        if (item.type === "COMPOUNDED") {
          expect(item.composition?.actives?.length).toBeGreaterThanOrEqual(2);
        }
      }
    }

    const migration = readRepoFile(
      "packages/db/prisma/migrations/20261229020000_digital_prescriptions/migration.sql",
    );
    expect(migration).toContain("PrescriptionItemType");
    expect(migration).toContain('CREATE TABLE IF NOT EXISTS "Prescription"');
    expect(migration).toContain('CREATE TABLE IF NOT EXISTS "PrescriptionItem"');
    expect(migration).toContain('CREATE TABLE IF NOT EXISTS "PrescriptionTemplate"');
  });
});
