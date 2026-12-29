import { z } from "zod";
import { hashIp, prisma, seedLabBiomarkers } from "@apnutri/db";
import type { LabExamOrderItem } from "@apnutri/nutrition";
import { isSecretaryRole, isStaffRole, type AppRole } from "./admin-labels";
import { MAX_UPLOAD_BYTES } from "./uploads";

export const LAB_EXAM_UPLOAD_FOLDER = "lab-exams";
export const LAB_EXAM_MAX_BYTES = MAX_UPLOAD_BYTES; // 12 MB
export const LAB_EXAM_ALLOWED_EXTS: ReadonlySet<string> = new Set([
  "pdf",
  "jpg",
  "jpeg",
  "png",
  "webp",
]);

export const labExamResultInputSchema = z.object({
  biomarkerId: z.string().trim().min(1, "Biomarcador obrigatório"),
  value: z.coerce.number().refine((n) => Number.isFinite(n) && n >= 0 && n <= 1_000_000, {
    message: "Valor numérico inválido",
  }),
  unit: z.string().trim().max(40).optional(),
  note: z.string().trim().max(300).optional().nullable(),
});

export const createLabExamRecordSchema = z.object({
  patientId: z.string().trim().min(1, "Paciente obrigatório"),
  collectedAt: z.string().trim().min(1, "Data da coleta obrigatória"),
  labName: z.string().trim().max(120).optional().nullable(),
  notes: z.string().trim().max(2000).optional().nullable(),
  releasedToPatient: z.boolean().optional().default(false),
  results: z.array(labExamResultInputSchema).max(100).optional().default([]),
});

export const updateLabExamRecordSchema = z.object({
  collectedAt: z.string().trim().min(1).optional(),
  labName: z.string().trim().max(120).optional().nullable(),
  notes: z.string().trim().max(2000).optional().nullable(),
  releasedToPatient: z.boolean().optional(),
  markReviewed: z.boolean().optional(),
  results: z.array(labExamResultInputSchema).max(100).optional(),
});

export const labExamOrderItemSchema = z.object({
  slug: z.string().trim().max(80).optional(),
  name: z.string().trim().min(1, "Nome do exame obrigatório").max(160),
  acronym: z.string().trim().max(32).optional(),
  category: z.string().trim().max(80).optional(),
  note: z.string().trim().max(240).optional(),
});

export const createLabExamOrderSchema = z.object({
  patientId: z.string().trim().min(1, "Paciente obrigatório"),
  title: z.string().trim().min(2, "Título obrigatório").max(140),
  presetKey: z.string().trim().max(60).optional().nullable(),
  clinicalIndication: z.string().trim().max(1500).optional().nullable(),
  items: z.array(labExamOrderItemSchema).min(1, "Selecione ao menos um exame").max(80),
  professionalName: z.string().trim().max(120).optional().nullable(),
  professionalCrn: z.string().trim().max(60).optional().nullable(),
});

export function parseCollectedDate(raw: string | null | undefined): Date | null {
  if (!raw || !raw.trim()) return null;
  const trimmed = raw.trim();
  // Support YYYY-MM-DD cleanly without timezone off-by-one shift
  if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) {
    const parsed = new Date(`${trimmed}T12:00:00.000Z`);
    return Number.isNaN(parsed.getTime()) ? null : parsed;
  }
  const parsed = new Date(trimmed);
  return Number.isNaN(parsed.getTime()) ? null : parsed;
}

export function normalizeOrderItems(raw: unknown): LabExamOrderItem[] {
  if (!Array.isArray(raw)) return [];
  const items: LabExamOrderItem[] = [];
  for (const entry of raw) {
    if (!entry || typeof entry !== "object") continue;
    const obj = entry as Record<string, unknown>;
    const name = typeof obj.name === "string" ? obj.name.trim() : "";
    if (!name) continue;
    items.push({
      slug: typeof obj.slug === "string" && obj.slug.trim() ? obj.slug.trim() : undefined,
      name,
      acronym: typeof obj.acronym === "string" && obj.acronym.trim() ? obj.acronym.trim() : undefined,
      category: typeof obj.category === "string" && obj.category.trim() ? obj.category.trim() : undefined,
      note: typeof obj.note === "string" && obj.note.trim() ? obj.note.trim() : undefined,
    });
  }
  return items;
}

export interface LabAuthActor {
  id: string;
  role: AppRole | string;
}

export function canAccessPatientLabData(actor: LabAuthActor, patientId: string): boolean {
  if (isStaffRole(actor.role)) return true;
  if (isSecretaryRole(actor.role)) return false;
  return actor.id === patientId;
}

export function canAccessLabExamRecord(
  actor: LabAuthActor,
  record: { patientId: string; releasedToPatient: boolean; uploadedByPatient: boolean },
): boolean {
  if (isStaffRole(actor.role)) return true;
  if (isSecretaryRole(actor.role)) return false;
  if (actor.id !== record.patientId) return false;
  return Boolean(record.releasedToPatient || record.uploadedByPatient);
}

export function canAccessLabExamOrder(
  actor: LabAuthActor,
  order: { patientId: string },
): boolean {
  if (isStaffRole(actor.role)) return true;
  if (isSecretaryRole(actor.role)) return false;
  return actor.id === order.patientId;
}

let catalogReadyPromise: Promise<void> | null = null;

/**
 * Ensures the default nutritional LabBiomarker catalog exists in the database
 * without requiring a manual re-seed after running migrations.
 */
export async function ensureLabBiomarkersSeeded(): Promise<void> {
  if (catalogReadyPromise) return catalogReadyPromise;
  catalogReadyPromise = (async () => {
    const count = await prisma.labBiomarker.count();
    if (count === 0) {
      await seedLabBiomarkers(prisma);
    }
  })().catch((err) => {
    catalogReadyPromise = null;
    throw err;
  });
  return catalogReadyPromise;
}

export async function recordLabAuditLog(input: {
  userId: string;
  actorRole: string;
  ip?: string | null;
  userAgent?: string | null;
  action: string;
  entity: "LabExamRecord" | "LabExamOrder";
  entityId: string;
  meta?: Record<string, unknown>;
}): Promise<void> {
  await prisma.auditLog
    .create({
      data: {
        userId: input.userId,
        actorRole: input.actorRole,
        ipHash: input.ip ? hashIp(input.ip) : null,
        userAgent: input.userAgent?.slice(0, 200) || null,
        action: input.action,
        entity: input.entity,
        entityId: input.entityId,
        meta: input.meta ? (input.meta as object) : undefined,
      },
    })
    .catch((err) => {
      console.error("[lab-exams] falha ao registrar AuditLog:", err);
    });
}
