import { NextRequest, NextResponse } from "next/server";
import { getAuthenticatedApiUser } from "@/lib/session";
import { isStaffRole } from "@/lib/admin-labels";
import { parseBiaCsv } from "@apnutri/nutrition";
import { MeasurementSource, prisma } from "@apnutri/db";
import { emitWebhookEvent } from "@/lib/webhooks";

export async function POST(req: NextRequest) {
  const auth = await getAuthenticatedApiUser();
  if (!auth || !isStaffRole(auth.user.role)) {
    return NextResponse.json({ error: "Acesso restrito" }, { status: 403 });
  }

  const formData = await req.formData();
  const file = formData.get("file");
  const patientId = String(formData.get("patientId") || "");
  const save = formData.get("save") === "true";

  if (!(file instanceof File)) {
    return NextResponse.json({ error: "Envie um arquivo CSV de bioimpedância." }, { status: 400 });
  }
  const text = await file.text();
  const records = parseBiaCsv(text);
  if (records.length === 0) {
    return NextResponse.json({ error: "Nenhuma medição válida encontrada no CSV." }, { status: 400 });
  }

  const createdIds: string[] = [];
  if (save && patientId) {
    for (const r of records) {
      const m = await prisma.measurement.create({
        data: {
          patientId,
          recordedAt: r.recordedAt && !Number.isNaN(Date.parse(r.recordedAt)) ? new Date(r.recordedAt) : new Date(),
          source: MeasurementSource.INBODY_CSV,
          deviceModel: r.deviceModel || "Bioimpedância (CSV)",
          weightKg: r.weightKg ?? null,
          heightCm: r.heightCm ?? null,
          bodyFatPct: r.bodyFatPct ?? null,
          fatMassKg: r.fatMassKg ?? null,
          leanMassKg: r.leanMassKg ?? null,
          skeletalMuscleKg: r.skeletalMuscleKg ?? null,
          totalBodyWaterL: r.totalBodyWaterL ?? null,
          visceralFatLevel: r.visceralFatLevel ?? null,
          boneMassKg: r.boneMassKg ?? null,
          bmrDeviceKcal: r.bmrDeviceKcal ?? null,
          phaseAngleDeg: r.phaseAngleDeg ?? null,
          waistCm: r.waistCm ?? null,
          hipCm: r.hipCm ?? null,
          bmi: r.bmi ?? null,
          whr: r.whr ?? null,
          segmentalData: r.segmentalData ? (r.segmentalData as object) : undefined,
        },
      });
      createdIds.push(m.id);
    }
    await emitWebhookEvent("measurement.recorded", { patientId, source: "INBODY_CSV", count: createdIds.length });
  }

  return NextResponse.json({ records, createdIds });
}
