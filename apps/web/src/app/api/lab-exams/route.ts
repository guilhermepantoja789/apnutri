import { NextRequest, NextResponse } from "next/server";
import { prisma, type LabResultStatus } from "@apnutri/db";
import { classifyBiomarkerValue } from "@apnutri/nutrition";
import { getAuthenticatedApiUser } from "@/lib/session";
import { isSecretaryRole, isStaffRole } from "@/lib/admin-labels";
import { getClientIp, rateLimit } from "@/lib/rate-limit";
import { deleteUploadFile, saveUpload } from "@/lib/uploads";
import {
  createLabExamRecordSchema,
  ensureLabBiomarkersSeeded,
  LAB_EXAM_ALLOWED_EXTS,
  LAB_EXAM_MAX_BYTES,
  LAB_EXAM_UPLOAD_FOLDER,
  normalizeOrderItems,
  parseCollectedDate,
  recordLabAuditLog,
} from "@/lib/lab-exams";

export async function GET(req: NextRequest) {
  const auth = await getAuthenticatedApiUser();
  if (!auth) {
    return NextResponse.json({ error: "Não autenticado" }, { status: 401 });
  }
  if (isSecretaryRole(auth.user.role)) {
    return NextResponse.json({ error: "Acesso restrito à equipe clínica" }, { status: 403 });
  }

  const isStaff = isStaffRole(auth.user.role);
  const requestedPatientId = req.nextUrl.searchParams.get("patientId")?.trim() || null;

  if (!isStaff && requestedPatientId && requestedPatientId !== auth.user.id) {
    return NextResponse.json({ error: "Sem permissão" }, { status: 403 });
  }

  const targetPatientId = isStaff ? requestedPatientId : auth.user.id;
  if (!targetPatientId) {
    return NextResponse.json({ error: "Parâmetro patientId obrigatório" }, { status: 400 });
  }

  await ensureLabBiomarkersSeeded();

  const patient = await prisma.user.findUnique({
    where: { id: targetPatientId },
    select: {
      id: true,
      name: true,
      profile: { select: { biologicalSex: true } },
    },
  });
  if (!patient) {
    return NextResponse.json({ error: "Paciente não encontrado" }, { status: 404 });
  }

  const [biomarkers, records, orders] = await Promise.all([
    prisma.labBiomarker.findMany({
      where: { active: true },
      orderBy: [{ sortOrder: "asc" }, { name: "asc" }],
    }),
    prisma.labExamRecord.findMany({
      where: isStaff
        ? { patientId: targetPatientId }
        : {
            patientId: targetPatientId,
            OR: [{ releasedToPatient: true }, { uploadedByPatient: true }],
          },
      include: {
        results: {
          include: { biomarker: true },
          orderBy: { biomarker: { sortOrder: "asc" } },
        },
      },
      orderBy: [{ collectedAt: "desc" }, { createdAt: "desc" }],
      take: 60,
    }),
    prisma.labExamOrder.findMany({
      where: { patientId: targetPatientId },
      orderBy: [{ issuedAt: "desc" }, { createdAt: "desc" }],
      take: 40,
    }),
  ]);

  const sanitizedRecords = records.map((record) => ({
    ...record,
    results: isStaff || record.releasedToPatient ? record.results : [],
    notes: isStaff || record.releasedToPatient || record.uploadedByPatient ? record.notes : null,
  }));

  const normalizedOrders = orders.map((order) => ({
    ...order,
    items: normalizeOrderItems(order.itemsJson),
  }));

  return NextResponse.json({
    patientSex: patient.profile?.biologicalSex || null,
    biomarkers,
    records: sanitizedRecords,
    orders: normalizedOrders,
  });
}

export async function POST(req: NextRequest) {
  const auth = await getAuthenticatedApiUser();
  if (!auth) {
    return NextResponse.json({ error: "Não autenticado" }, { status: 401 });
  }
  if (isSecretaryRole(auth.user.role)) {
    return NextResponse.json({ error: "Acesso restrito à equipe clínica" }, { status: 403 });
  }

  if (!(await rateLimit(`lab-exams:${auth.user.id}`, 30, 60))) {
    return NextResponse.json({ error: "Muitas requisições. Aguarde alguns instantes." }, { status: 429 });
  }

  const isStaff = isStaffRole(auth.user.role);
  const contentType = req.headers.get("content-type") || "";
  const isMultipart = contentType.includes("multipart/form-data");

  let uploadedPath: string | null = null;
  try {
    if (!isStaff) {
      // Patient flow: upload own lab exam attachment for nutritionist review
      if (!isMultipart) {
        return NextResponse.json(
          { error: "Envie o arquivo do exame em formato multipart/form-data" },
          { status: 400 },
        );
      }

      const formData = await req.formData();
      const bodyPatientId = String(formData.get("patientId") || "").trim();
      if (bodyPatientId && bodyPatientId !== auth.user.id) {
        return NextResponse.json({ error: "Sem permissão" }, { status: 403 });
      }

      const file = formData.get("file");
      if (!(file instanceof File) || file.size === 0) {
        return NextResponse.json({ error: "Selecione um PDF ou imagem do laudo para enviar" }, { status: 400 });
      }

      const collectedRaw = String(formData.get("collectedAt") || "").trim();
      const collectedAt = collectedRaw ? parseCollectedDate(collectedRaw) : new Date();
      if (!collectedAt) {
        return NextResponse.json({ error: "Data da coleta inválida" }, { status: 400 });
      }

      const labName = String(formData.get("labName") || "").trim().slice(0, 120) || null;
      const notes = String(formData.get("notes") || "").trim().slice(0, 2000) || null;

      uploadedPath = await saveUpload(file, LAB_EXAM_UPLOAD_FOLDER, {
        allowedExts: LAB_EXAM_ALLOWED_EXTS,
        maxBytes: LAB_EXAM_MAX_BYTES,
      });

      const created = await prisma.labExamRecord.create({
        data: {
          patientId: auth.user.id,
          collectedAt,
          labName,
          notes,
          attachmentPath: uploadedPath,
          releasedToPatient: false,
          uploadedByPatient: true,
        },
        include: {
          results: { include: { biomarker: true } },
        },
      });

      await recordLabAuditLog({
        userId: auth.user.id,
        actorRole: auth.user.role,
        ip: getClientIp(req),
        userAgent: req.headers.get("user-agent"),
        action: "lab_exam.patient_upload",
        entity: "LabExamRecord",
        entityId: created.id,
        meta: {
          patientId: auth.user.id,
          attachmentPath: uploadedPath,
          labName,
        },
      });

      return NextResponse.json({ record: created }, { status: 201 });
    }

    // Staff flow: create structured lab exam record with optional attachment and classified results
    let rawPayload: Record<string, unknown>;
    let fileToSave: File | null = null;

    if (isMultipart) {
      const formData = await req.formData();
      const rawResults = String(formData.get("results") || "").trim();
      let parsedResults: unknown = [];
      if (rawResults) {
        try {
          parsedResults = JSON.parse(rawResults);
        } catch {
          return NextResponse.json({ error: "Lista de biomarcadores em formato JSON inválido" }, { status: 400 });
        }
      }
      const maybeFile = formData.get("file");
      if (maybeFile instanceof File && maybeFile.size > 0) {
        fileToSave = maybeFile;
      }
      rawPayload = {
        patientId: String(formData.get("patientId") || ""),
        collectedAt: String(formData.get("collectedAt") || ""),
        labName: String(formData.get("labName") || "").trim() || null,
        notes: String(formData.get("notes") || "").trim() || null,
        releasedToPatient:
          String(formData.get("releasedToPatient") || "").toLowerCase() === "true" ||
          String(formData.get("releasedToPatient") || "") === "1",
        results: parsedResults,
      };
    } else {
      rawPayload = (await req.json().catch(() => ({}))) as Record<string, unknown>;
    }

    const parsed = createLabExamRecordSchema.safeParse(rawPayload);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || "Dados inválidos" },
        { status: 400 },
      );
    }

    const collectedAt = parseCollectedDate(parsed.data.collectedAt);
    if (!collectedAt) {
      return NextResponse.json({ error: "Data da coleta inválida" }, { status: 400 });
    }

    if (parsed.data.results.length === 0 && !fileToSave) {
      return NextResponse.json(
        { error: "Informe ao menos um biomarcador ou anexe o laudo do exame" },
        { status: 400 },
      );
    }

    const patient = await prisma.user.findUnique({
      where: { id: parsed.data.patientId },
      select: {
        id: true,
        profile: { select: { biologicalSex: true } },
      },
    });
    if (!patient) {
      return NextResponse.json({ error: "Paciente não encontrado" }, { status: 404 });
    }

    if (fileToSave) {
      uploadedPath = await saveUpload(fileToSave, LAB_EXAM_UPLOAD_FOLDER, {
        allowedExts: LAB_EXAM_ALLOWED_EXTS,
        maxBytes: LAB_EXAM_MAX_BYTES,
      });
    }

    // Deduplicate biomarker inputs (last entry wins) and classify deterministically
    const dedupMap = new Map<string, (typeof parsed.data.results)[number]>();
    for (const item of parsed.data.results) {
      dedupMap.set(item.biomarkerId, item);
    }
    const uniqueInputs = Array.from(dedupMap.values());
    const biomarkerIds = uniqueInputs.map((r) => r.biomarkerId);

    const biomarkers =
      biomarkerIds.length > 0
        ? await prisma.labBiomarker.findMany({
            where: { id: { in: biomarkerIds } },
          })
        : [];
    const biomarkerById = new Map(biomarkers.map((b) => [b.id, b]));

    const missingId = biomarkerIds.find((id) => !biomarkerById.has(id));
    if (missingId) {
      if (uploadedPath) await deleteUploadFile(uploadedPath, LAB_EXAM_UPLOAD_FOLDER);
      return NextResponse.json({ error: "Biomarcador não encontrado no catálogo" }, { status: 400 });
    }

    const patientSex = patient.profile?.biologicalSex || null;
    const classifiedResults = uniqueInputs.map((input) => {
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

    const created = await prisma.labExamRecord.create({
      data: {
        patientId: patient.id,
        collectedAt,
        labName: parsed.data.labName || null,
        notes: parsed.data.notes || null,
        attachmentPath: uploadedPath,
        releasedToPatient: parsed.data.releasedToPatient,
        uploadedByPatient: false,
        reviewedAt: new Date(),
        results:
          classifiedResults.length > 0
            ? {
                create: classifiedResults,
              }
            : undefined,
      },
      include: {
        results: {
          include: { biomarker: true },
          orderBy: { biomarker: { sortOrder: "asc" } },
        },
      },
    });

    await recordLabAuditLog({
      userId: auth.user.id,
      actorRole: auth.user.role,
      ip: getClientIp(req),
      userAgent: req.headers.get("user-agent"),
      action: uploadedPath ? "lab_exam.create_with_upload" : "lab_exam.create",
      entity: "LabExamRecord",
      entityId: created.id,
      meta: {
        patientId: patient.id,
        resultsCount: classifiedResults.length,
        releasedToPatient: created.releasedToPatient,
        attachmentPath: uploadedPath,
      },
    });

    return NextResponse.json({ record: created }, { status: 201 });
  } catch (err) {
    if (uploadedPath) {
      await deleteUploadFile(uploadedPath, LAB_EXAM_UPLOAD_FOLDER).catch(() => null);
    }
    const message = err instanceof Error ? err.message : "Erro ao salvar exame laboratorial";
    return NextResponse.json({ error: message }, { status: 400 });
  }
}
