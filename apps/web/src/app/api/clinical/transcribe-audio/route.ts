import { mkdir, unlink, writeFile } from "fs/promises";
import path from "path";
import { randomBytes } from "crypto";
import { NextRequest, NextResponse } from "next/server";
import { Channel, hashIp, prisma, sanitizeLogError } from "@apnutri/db";
import {
  formatStructuredClinicalNote,
  getAiConfigFromEnv,
  transcribeAndSummarizeConsultation,
} from "@apnutri/ai";
import { getAuthenticatedApiUser } from "@/lib/session";
import { isStaffRole } from "@/lib/admin-labels";
import { getClientIp, rateLimit } from "@/lib/rate-limit";
import {
  getConsultationAudioMaxBytes,
  getConsultationAudioMaxMb,
  getConsultationAudioTempDir,
  validateConsultationAudioFile,
} from "@/lib/consultation-audio";

export const runtime = "nodejs";

export async function POST(req: NextRequest) {
  const auth = await getAuthenticatedApiUser();
  if (!auth) {
    return NextResponse.json({ error: "Não autenticado." }, { status: 401 });
  }
  if (!isStaffRole(auth.user.role)) {
    return NextResponse.json({ error: "Acesso restrito à equipe clínica." }, { status: 403 });
  }

  if (!(await rateLimit(`clinical:audio:${auth.user.id}`, 15, 600))) {
    return NextResponse.json(
      { error: "Limite de transcrições atingido. Aguarde alguns minutos." },
      { status: 429 },
    );
  }

  let formData: FormData;
  try {
    formData = await req.formData();
  } catch {
    return NextResponse.json({ error: "Payload multipart inválido." }, { status: 400 });
  }

  const patientId = String(formData.get("patientId") || "").trim();
  const consentConfirmed = String(formData.get("consentConfirmed") || "").trim();
  const appointmentId = String(formData.get("appointmentId") || "").trim() || null;
  const durationRaw = Number(formData.get("durationSec") || "");
  const durationSec =
    Number.isFinite(durationRaw) && durationRaw >= 0 ? Math.min(86_400, Math.round(durationRaw)) : null;
  const audio = formData.get("audio");

  if (!patientId) {
    return NextResponse.json({ error: "Identificador do paciente (patientId) é obrigatório." }, { status: 400 });
  }
  if (consentConfirmed !== "true") {
    return NextResponse.json(
      {
        error:
          "É obrigatório confirmar o consentimento verbal/registrado do paciente antes de processar o áudio por IA.",
      },
      { status: 400 },
    );
  }
  if (!(audio instanceof File)) {
    return NextResponse.json({ error: "Envie um arquivo de áudio da consulta no campo 'audio'." }, { status: 400 });
  }

  const maxBytes = getConsultationAudioMaxBytes();
  const maxMb = getConsultationAudioMaxMb();
  if (typeof audio.size === "number" && audio.size > maxBytes) {
    return NextResponse.json(
      { error: `Arquivo de áudio excede o limite máximo de ${maxMb} MB.` },
      { status: 400 },
    );
  }

  const patient = await prisma.user.findUnique({
    where: { id: patientId },
    select: { id: true, deletedAt: true },
  });
  if (!patient || patient.deletedAt) {
    return NextResponse.json({ error: "Paciente não encontrado." }, { status: 404 });
  }

  if (appointmentId) {
    const appt = await prisma.appointment.findFirst({
      where: { id: appointmentId, patientId },
      select: { id: true },
    });
    if (!appt) {
      return NextResponse.json({ error: "Consulta informada não pertence a este paciente." }, { status: 400 });
    }
  }

  const buf = Buffer.from(await audio.arrayBuffer());
  let validated;
  try {
    validated = validateConsultationAudioFile(audio, buf, maxBytes);
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Arquivo de áudio inválido." },
      { status: 400 },
    );
  }

  const config = getAiConfigFromEnv();
  if (!config) {
    return NextResponse.json(
      {
        error:
          "IA não configurada. Configure Gemini (GEMINI_API_KEY), OpenAI (OPENAI_API_KEY) ou Ollama + LOCAL_WHISPER_URL no ambiente.",
      },
      { status: 503 },
    );
  }

  const tempDir = getConsultationAudioTempDir();
  const tempFilePath = path.join(tempDir, `${randomBytes(12).toString("hex")}.${validated.ext}`);
  await mkdir(tempDir, { recursive: true, mode: 0o700 });
  await writeFile(tempFilePath, buf, { mode: 0o600 });

  const ipHash = hashIp(getClientIp(req));
  const userAgent = req.headers.get("user-agent")?.slice(0, 200) || null;

  try {
    const result = await transcribeAndSummarizeConsultation({
      config,
      audioBuffer: buf,
      mimeType: validated.mimeType,
      filename: `consultation.${validated.ext}`,
      language: "pt",
    });

    await Promise.all([
      prisma.consentRecord.create({
        data: {
          userId: patientId,
          purpose: "ai_consultation_audio",
          granted: true,
          ipHash,
          userAgent,
        },
      }),
      prisma.aiUsageLog.create({
        data: {
          userId: auth.user.id,
          feature: "consultation_audio",
          channel: Channel.WEB,
          model: result.model,
        },
      }),
      prisma.auditLog.create({
        data: {
          userId: auth.user.id,
          actorRole: auth.user.role,
          ipHash,
          userAgent,
          action: "clinical.audio_transcribe",
          entity: "User",
          entityId: patientId,
          meta: {
            provider: result.provider,
            model: result.model,
            durationSec,
            mimeType: validated.mimeType,
            sizeBytes: buf.length,
            appointmentId,
          },
        },
      }),
    ]);

    return NextResponse.json({
      result,
      formattedNote: formatStructuredClinicalNote(result),
    });
  } catch (err) {
    const safeMsg = sanitizeLogError(err);
    const status = safeMsg.includes("LOCAL_WHISPER_URL") || safeMsg.includes("não suportado") ? 400 : 502;
    return NextResponse.json(
      { error: `Não foi possível processar o áudio da consulta: ${safeMsg}` },
      { status },
    );
  } finally {
    await unlink(tempFilePath).catch(() => null);
  }
}
