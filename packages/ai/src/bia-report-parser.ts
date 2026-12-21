import { z } from "zod";
import type { ParsedBiaRecord } from "@apnutri/nutrition";
import { generateStructuredJson, type AiConfig, type MultimodalPart } from "./client";

const ALLOWED_BIA_MIMES = new Set(["application/pdf", "image/jpeg", "image/png", "image/webp"]);
const MAX_BIA_BASE64_LEN = 12 * 1024 * 1024; // ~9 MB raw binary

export const BiaReportSchema = z.object({
  recordedAt: z.string().max(32).optional().nullable(),
  deviceModel: z.string().max(80).optional().nullable(),
  weightKg: z.number().min(20).max(350).optional().nullable(),
  heightCm: z.number().min(100).max(250).optional().nullable(),
  bodyFatPct: z.number().min(2).max(75).optional().nullable(),
  fatMassKg: z.number().min(0).max(250).optional().nullable(),
  leanMassKg: z.number().min(10).max(200).optional().nullable(),
  skeletalMuscleKg: z.number().min(5).max(120).optional().nullable(),
  totalBodyWaterL: z.number().min(10).max(120).optional().nullable(),
  bodyWaterPct: z.number().min(20).max(85).optional().nullable(),
  visceralFatLevel: z.number().min(0).max(60).optional().nullable(),
  boneMassKg: z.number().min(0.5).max(15).optional().nullable(),
  bmrDeviceKcal: z.number().min(500).max(6000).optional().nullable(),
  phaseAngleDeg: z.number().min(1).max(15).optional().nullable(),
  resistanceOhm: z.number().min(100).max(1500).optional().nullable(),
  bmi: z.number().min(10).max(90).optional().nullable(),
  whr: z.number().min(0.4).max(2.0).optional().nullable(),
  segmentalData: z
    .object({
      rightArmKg: z.number().min(0).max(30).optional().nullable(),
      leftArmKg: z.number().min(0).max(30).optional().nullable(),
      trunkKg: z.number().min(0).max(100).optional().nullable(),
      rightLegKg: z.number().min(0).max(40).optional().nullable(),
      leftLegKg: z.number().min(0).max(40).optional().nullable(),
    })
    .optional()
    .nullable(),
});

export interface ParseBiaOptions {
  /**
   * LGPD Art. 11 / Art. 33 guard: external cloud LLMs (Gemini/OpenAI) are blocked
   * by default for raw BIA reports because PDFs/images often include unredacted patient headers.
   * Set true only after local header redaction or explicit institutional DPA authorization.
   */
  allowExternalUnredacted?: boolean;
}

export async function parseBiaReport(
  config: AiConfig,
  media: MultimodalPart,
  opts: ParseBiaOptions = {},
): Promise<ParsedBiaRecord> {
  if (!ALLOWED_BIA_MIMES.has(media.mimeType)) {
    throw new Error("Formato de laudo BIA não suportado. Use PDF, JPEG, PNG ou WebP.");
  }
  if (media.base64Data.length > MAX_BIA_BASE64_LEN) {
    throw new Error("Arquivo de laudo BIA excede o tamanho máximo suportado.");
  }

  const allowExternal = opts.allowExternalUnredacted ?? process.env.AI_ALLOW_EXTERNAL_BIA_FILES === "true";
  if (config.provider !== "ollama" && !allowExternal) {
    throw new Error(
      "Bloqueado pela política LGPD (Art. 11/33): laudos de bioimpedância contêm dados pessoais identificáveis no cabeçalho. Configure Ollama local (AI_PROVIDER=ollama) ou habilite AI_ALLOW_EXTERNAL_BIA_FILES=true após anonimização prévia e assinatura de DPA.",
    );
  }

  const systemPrompt = `Você é um extrator clínico de laudos e prints de bioimpedância (InBody, TeraScience/b.IA, Biodynamics, Omron, Tanita, Withings, B-Max BM-A15, app OKOK International e Fitdays).
Extraia APENAS os valores numéricos realmente presentes no laudo ou captura de tela (omita ou retorne null nos campos ausentes).
Se o app mostrar água corporal em % (ex.: "Umidade 54,2%" no OKOK), preencha bodyWaterPct em vez de totalBodyWaterL.
NÃO inclua nome, CPF, telefone ou qualquer dado pessoal do paciente.
Retorne JSON válido com as chaves:
recordedAt (YYYY-MM-DD), deviceModel, weightKg, heightCm, bodyFatPct, fatMassKg, leanMassKg, skeletalMuscleKg, totalBodyWaterL, bodyWaterPct, visceralFatLevel, boneMassKg, bmrDeviceKcal, phaseAngleDeg, resistanceOhm, bmi, whr, segmentalData ({ rightArmKg, leftArmKg, trunkKg, rightLegKg, leftLegKg }).`;

  const parsed = await generateStructuredJson({
    config,
    systemPrompt,
    userPrompt: "Extraia as métricas corporais deste laudo de bioimpedância.",
    media,
    schema: BiaReportSchema,
    temperature: 0,
    maxOutputTokens: 1024,
  });

  const clean: ParsedBiaRecord = {};
  if (parsed.recordedAt) clean.recordedAt = parsed.recordedAt;
  if (parsed.deviceModel) clean.deviceModel = parsed.deviceModel;
  if (parsed.weightKg != null) clean.weightKg = parsed.weightKg;
  if (parsed.heightCm != null) clean.heightCm = parsed.heightCm;
  if (parsed.bodyFatPct != null) clean.bodyFatPct = parsed.bodyFatPct;
  if (parsed.fatMassKg != null) clean.fatMassKg = parsed.fatMassKg;
  if (parsed.leanMassKg != null) clean.leanMassKg = parsed.leanMassKg;
  if (parsed.skeletalMuscleKg != null) clean.skeletalMuscleKg = parsed.skeletalMuscleKg;
  if (parsed.totalBodyWaterL != null) {
    clean.totalBodyWaterL = parsed.totalBodyWaterL;
  } else if (parsed.bodyWaterPct != null && parsed.weightKg != null) {
    clean.totalBodyWaterL = Math.round(parsed.weightKg * (parsed.bodyWaterPct / 100) * 10) / 10;
  }
  if (parsed.visceralFatLevel != null) clean.visceralFatLevel = parsed.visceralFatLevel;
  if (parsed.boneMassKg != null) clean.boneMassKg = parsed.boneMassKg;
  if (parsed.bmrDeviceKcal != null) clean.bmrDeviceKcal = parsed.bmrDeviceKcal;
  if (parsed.phaseAngleDeg != null) clean.phaseAngleDeg = parsed.phaseAngleDeg;
  if (parsed.resistanceOhm != null) clean.resistanceOhm = parsed.resistanceOhm;
  if (parsed.bmi != null) clean.bmi = parsed.bmi;
  if (parsed.whr != null) clean.whr = parsed.whr;
  if (parsed.segmentalData) {
    const seg: NonNullable<ParsedBiaRecord["segmentalData"]> = {};
    if (parsed.segmentalData.rightArmKg != null) seg.rightArmKg = parsed.segmentalData.rightArmKg;
    if (parsed.segmentalData.leftArmKg != null) seg.leftArmKg = parsed.segmentalData.leftArmKg;
    if (parsed.segmentalData.trunkKg != null) seg.trunkKg = parsed.segmentalData.trunkKg;
    if (parsed.segmentalData.rightLegKg != null) seg.rightLegKg = parsed.segmentalData.rightLegKg;
    if (parsed.segmentalData.leftLegKg != null) seg.leftLegKg = parsed.segmentalData.leftLegKg;
    if (Object.keys(seg).length > 0) clean.segmentalData = seg;
  }
  return clean;
}
