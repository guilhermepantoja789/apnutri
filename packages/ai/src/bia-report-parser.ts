import { z } from "zod";
import type { ParsedBiaRecord } from "@apnutri/nutrition";
import { generateStructuredJson, type AiConfig, type MultimodalPart } from "./client";

export const BiaReportSchema = z.object({
  recordedAt: z.string().optional().nullable(),
  deviceModel: z.string().optional().nullable(),
  weightKg: z.number().positive().optional().nullable(),
  heightCm: z.number().positive().optional().nullable(),
  bodyFatPct: z.number().min(2).max(75).optional().nullable(),
  fatMassKg: z.number().nonnegative().optional().nullable(),
  leanMassKg: z.number().positive().optional().nullable(),
  skeletalMuscleKg: z.number().positive().optional().nullable(),
  totalBodyWaterL: z.number().positive().optional().nullable(),
  visceralFatLevel: z.number().nonnegative().optional().nullable(),
  boneMassKg: z.number().nonnegative().optional().nullable(),
  bmrDeviceKcal: z.number().positive().optional().nullable(),
  phaseAngleDeg: z.number().positive().optional().nullable(),
  bmi: z.number().positive().optional().nullable(),
  whr: z.number().positive().optional().nullable(),
  segmentalData: z
    .object({
      rightArmKg: z.number().nonnegative().optional().nullable(),
      leftArmKg: z.number().nonnegative().optional().nullable(),
      trunkKg: z.number().nonnegative().optional().nullable(),
      rightLegKg: z.number().nonnegative().optional().nullable(),
      leftLegKg: z.number().nonnegative().optional().nullable(),
    })
    .optional()
    .nullable(),
});

export async function parseBiaReport(config: AiConfig, media: MultimodalPart): Promise<ParsedBiaRecord> {
  const systemPrompt = `Você é um extrator clínico de laudos de bioimpedância (InBody, TeraScience/b.IA, Biodynamics, Omron, Tanita, Withings).
Extraia APENAS os valores numéricos realmente presentes no laudo (omita ou retorne null nos campos ausentes).
NÃO inclua nome, CPF, telefone ou qualquer dado pessoal do paciente.
Retorne JSON válido com as chaves:
recordedAt (YYYY-MM-DD), deviceModel, weightKg, heightCm, bodyFatPct, fatMassKg, leanMassKg, skeletalMuscleKg, totalBodyWaterL, visceralFatLevel, boneMassKg, bmrDeviceKcal, phaseAngleDeg, bmi, whr, segmentalData ({ rightArmKg, leftArmKg, trunkKg, rightLegKg, leftLegKg }).`;

  const parsed = await generateStructuredJson({
    config,
    systemPrompt,
    userPrompt: "Extraia as métricas corporais deste laudo de bioimpedância.",
    media,
    schema: BiaReportSchema,
    temperature: 0,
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
  if (parsed.totalBodyWaterL != null) clean.totalBodyWaterL = parsed.totalBodyWaterL;
  if (parsed.visceralFatLevel != null) clean.visceralFatLevel = parsed.visceralFatLevel;
  if (parsed.boneMassKg != null) clean.boneMassKg = parsed.boneMassKg;
  if (parsed.bmrDeviceKcal != null) clean.bmrDeviceKcal = parsed.bmrDeviceKcal;
  if (parsed.phaseAngleDeg != null) clean.phaseAngleDeg = parsed.phaseAngleDeg;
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
