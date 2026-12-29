import { NextRequest, NextResponse } from "next/server";
import { prisma, type LabResultStatus } from "@apnutri/db";
import { classifyBiomarkerValue } from "@apnutri/nutrition";
import { getAuthenticatedApiUser } from "@/lib/session";
import { isSecretaryRole, isStaffRole } from "@/lib/admin-labels";
import { getClientIp } from "@/lib/rate-limit";
import { deleteUploadFile, saveUpload } from "@/lib/uploads";
import {
  canAccessLabExamRecord,
  LAB_EXAM_ALLOWED_EXTS,
  LAB_EXAM_MAX_BYTES,
  LAB_EXAM_UPLOAD_FOLDER,
  parseCollectedDate,
  recordLabAuditLog,
  updateLabExamRecordSchema,
} from "@/lib/lab-exams";

export async function GET(
  _req: NextRequest,
  context: { params: Promise<{ id: string }> },
) {
  const auth = await getAuthenticatedApiUser();
  if (!auth) {
    return NextResponse.json({ error: "Não autenticado" }, { status: 401 });
  }
  if (isSecretaryRole(auth.user.role)) {
    return NextResponse.json({ error: "Acesso restrito à equipe clínica" }, { status: 403 });
  }

  const { id } = await context.params;
  const record = await prisma.labExamRecord.findUnique({
    where: { id },
    include: {
      results: {
        include: { biomarker: true },
        orderBy: { biomarker: { sortOrder: "asc" } },
      },
    },
  });
  if (!record) {
    return NextResponse.json({ error: "Exame não encontrado" }, { status: 404 });
  }

  if (!canAccessLabExamRecord(auth.user, record)) {
    return NextResponse.json({ error: "Sem permissão" }, { status: 403 });
  }

  const isStaff = isStaffRole(auth.user.role);
  return NextResponse.json({
    record: {
      ...record,
      results: isStaff || record.releasedToPatient ? record.results : [],
      notes: isStaff || record.releasedToPatient || record.uploadedByPatient ? record.notes : null,
    },
  });
}

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ id: string }> },
) {
  const auth = await getAuthenticatedApiUser();
  if (!auth) {
    return NextResponse.json({ error: "Não autenticado" }, { status: 401 });
  }
  if (!isStaffRole(auth.user.role)) {
    return NextResponse.json({ error: "Acesso restrito à equipe clínica" }, { status: 403 });
  }

  const { id } = await context.params;
  const existing = await prisma.labExamRecord.findUnique({
    where: { id },
    include: {
      patient: {
        select: {
          id: true,
          profile: { select: { biologicalSex: true } },
        },
      },
    },
  });
  if (!existing) {
    return NextResponse.json({ error: "Exame não encontrado" }, { status: 404 });
  }

  const contentType = req.headers.get("content-type") || "";
  const isMultipart = contentType.includes("multipart/form-data");
  let newUploadedPath: string | null = null;

  try {
    let rawPayload: Record<string, unknown>;
    let fileToSave: File | null = null;

    if (isMultipart) {
      const formData = await req.formData();
      const maybeFile = formData.get("file");
      if (maybeFile instanceof File && maybeFile.size > 0) {
        fileToSave = maybeFile;
      }
      rawPayload = {};
      if (formData.has("collectedAt")) rawPayload.collectedAt = String(formData.get("collectedAt") || "");
      if (formData.has("labName")) rawPayload.labName = String(formData.get("labName") || "").trim() || null;
      if (formData.has("notes")) rawPayload.notes = String(formData.get("notes") || "").trim() || null;
      if (formData.has("releasedToPatient")) {
        const val = String(formData.get("releasedToPatient") || "").toLowerCase();
        rawPayload.releasedToPatient = val === "true" || val === "1";
      }
      if (formData.has("markReviewed")) {
        const val = String(formData.get("markReviewed") || "").toLowerCase();
        rawPayload.markReviewed = val === "true" || val === "1";
      }
      if (formData.has("results")) {
        const rawResults = String(formData.get("results") || "").trim();
        if (rawResults) {
          try {
            rawPayload.results = JSON.parse(rawResults);
          } catch {
            return NextResponse.json({ error: "Lista de biomarcadores em formato JSON inválido" }, { status: 400 });
          }
        }
      }
    } else {
      rawPayload = (await req.json().catch(() => ({}))) as Record<string, unknown>;
    }

    const parsed = updateLabExamRecordSchema.safeParse(rawPayload);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || "Dados inválidos" },
        { status: 400 },
      );
    }

    let collectedAt: Date | undefined;
    if (parsed.data.collectedAt !== undefined) {
      const dt = parseCollectedDate(parsed.data.collectedAt);
      if (!dt) {
        return NextResponse.json({ error: "Data da coleta inválida" }, { status: 400 });
      }
      collectedAt = dt;
    }

    if (fileToSave) {
      newUploadedPath = await saveUpload(fileToSave, LAB_EXAM_UPLOAD_FOLDER, {
        allowedExts: LAB_EXAM_ALLOWED_EXTS,
        maxBytes: LAB_EXAM_MAX_BYTES,
      });
    }

    let classifiedResults:
      | Array<{
          biomarkerId: string;
          value: number;
          unit: string;
          status: LabResultStatus;
          note: string | null;
        }>
      | undefined;

    if (parsed.data.results !== undefined) {
      const dedupMap = new Map<string, (typeof parsed.data.results)[number]>();
      for (const item of parsed.data.results) {
        dedupMap.set(item.biomarkerId, item);
      }
      const uniqueInputs = Array.from(dedupMap.values());
      const biomarkerIds = uniqueInputs.map((r) => r.biomarkerId);

      const biomarkers =
        biomarkerIds.length > 0
          ? await prisma.labBiomarker.findMany({ where: { id: { in: biomarkerIds } } })
          : [];
      const biomarkerById = new Map(biomarkers.map((b) => [b.id, b]));
      const missingId = biomarkerIds.find((bid) => !biomarkerById.has(bid));
      if (missingId) {
        if (newUploadedPath) await deleteUploadFile(newUploadedPath, LAB_EXAM_UPLOAD_FOLDER);
        return NextResponse.json({ error: "Biomarcador não encontrado no catálogo" }, { status: 400 });
      }

      const patientSex = existing.patient.profile?.biologicalSex || null;
      classifiedResults = uniqueInputs.map((input) => {
        const biomarker = biomarkerById.get(input.biomarkerId)!;
        const status = classifyBiomarkerValue(input.value, biomarker, patientSex) as LabResultStatus;
        return {
          biomarkerId: biomarker.id,
          value: input.value,
          unit: input.unit?.trim() || biomarker.unit,
          status,
          note: input.note?.trim() || null,
        };
      });
    }

    const shouldMarkReviewed =
      parsed.data.markReviewed === true ||
      parsed.data.releasedToPatient === true ||
      (classifiedResults && classifiedResults.length > 0);

    const updated = await prisma.$transaction(async (tx) => {
      if (classifiedResults !== undefined) {
        await tx.labExamResult.deleteMany({ where: { recordId: id } });
      }
      return tx.labExamRecord.update({
        where: { id },
        data: {
          ...(collectedAt !== undefined ? { collectedAt } : {}),
          ...(parsed.data.labName !== undefined ? { labName: parsed.data.labName } : {}),
          ...(parsed.data.notes !== undefined ? { notes: parsed.data.notes } : {}),
          ...(parsed.data.releasedToPatient !== undefined
            ? { releasedToPatient: parsed.data.releasedToPatient }
            : {}),
          ...(shouldMarkReviewed ? { reviewedAt: new Date() } : {}),
          ...(newUploadedPath ? { attachmentPath: newUploadedPath } : {}),
          ...(classifiedResults && classifiedResults.length > 0
            ? { results: { create: classifiedResults } }
            : {}),
        },
        include: {
          results: {
            include: { biomarker: true },
            orderBy: { biomarker: { sortOrder: "asc" } },
          },
        },
      });
    });

    if (newUploadedPath && existing.attachmentPath && existing.attachmentPath !== newUploadedPath) {
      await deleteUploadFile(existing.attachmentPath, LAB_EXAM_UPLOAD_FOLDER).catch(() => null);
    }

    const releaseChanged =
      parsed.data.releasedToPatient !== undefined &&
      parsed.data.releasedToPatient !== existing.releasedToPatient;

    await recordLabAuditLog({
      userId: auth.user.id,
      actorRole: auth.user.role,
      ip: getClientIp(req),
      userAgent: req.headers.get("user-agent"),
      action: releaseChanged
        ? updated.releasedToPatient
          ? "lab_exam.release"
          : "lab_exam.unrelease"
        : "lab_exam.update",
      entity: "LabExamRecord",
      entityId: updated.id,
      meta: {
        patientId: existing.patientId,
        releasedToPatient: updated.releasedToPatient,
        resultsCount: updated.results.length,
        replacedAttachment: Boolean(newUploadedPath),
      },
    });

    return NextResponse.json({ record: updated });
  } catch (err) {
    if (newUploadedPath) {
      await deleteUploadFile(newUploadedPath, LAB_EXAM_UPLOAD_FOLDER).catch(() => null);
    }
    const message = err instanceof Error ? err.message : "Erro ao atualizar exame";
    return NextResponse.json({ error: message }, { status: 400 });
  }
}

export async function DELETE(
  req: NextRequest,
  context: { params: Promise<{ id: string }> },
) {
  const auth = await getAuthenticatedApiUser();
  if (!auth) {
    return NextResponse.json({ error: "Não autenticado" }, { status: 401 });
  }
  if (!isStaffRole(auth.user.role)) {
    return NextResponse.json({ error: "Acesso restrito à equipe clínica" }, { status: 403 });
  }

  const { id } = await context.params;
  const existing = await prisma.labExamRecord.findUnique({
    where: { id },
    select: { id: true, patientId: true, attachmentPath: true },
  });
  if (!existing) {
    return NextResponse.json({ error: "Exame não encontrado" }, { status: 404 });
  }

  await prisma.labExamRecord.delete({ where: { id } });
  if (existing.attachmentPath) {
    await deleteUploadFile(existing.attachmentPath, LAB_EXAM_UPLOAD_FOLDER).catch(() => null);
  }

  await recordLabAuditLog({
    userId: auth.user.id,
    actorRole: auth.user.role,
    ip: getClientIp(req),
    userAgent: req.headers.get("user-agent"),
    action: "lab_exam.delete",
    entity: "LabExamRecord",
    entityId: id,
    meta: { patientId: existing.patientId },
  });

  return NextResponse.json({ ok: true });
}
