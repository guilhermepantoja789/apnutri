"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { readBleBodyScale } from "@/lib/device";

export interface ExtractedBiaData {
  source?: string;
  deviceModel?: string;
  weightKg?: number | null;
  heightCm?: number | null;
  bodyFatPct?: number | null;
  fatMassKg?: number | null;
  leanMassKg?: number | null;
  skeletalMuscleKg?: number | null;
  totalBodyWaterL?: number | null;
  visceralFatLevel?: number | null;
  boneMassKg?: number | null;
  bmrDeviceKcal?: number | null;
  phaseAngleDeg?: number | null;
  reportFilePath?: string | null;
  segmentalData?: unknown;
}

export function BioimpedanceTools({
  patientId,
  onExtracted,
}: {
  patientId: string;
  onExtracted?: (data: ExtractedBiaData) => void;
}) {
  const router = useRouter();
  const [msg, setMsg] = useState("");
  const [busy, setBusy] = useState(false);

  async function handleCsvUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setBusy(true);
    setMsg("Importando CSV de bioimpedância…");
    try {
      const fd = new FormData();
      fd.append("file", file);
      fd.append("patientId", patientId);
      fd.append("save", "true");
      const res = await fetch("/api/bioimpedance/parse-csv", { method: "POST", body: fd });
      const data = await res.json();
      if (!res.ok) setMsg(data.error || "Erro ao importar CSV.");
      else {
        setMsg(`${data.createdIds?.length || 0} medição(ões) importada(s) do CSV!`);
        router.refresh();
      }
    } finally {
      setBusy(false);
      e.target.value = "";
    }
  }

  async function handleAiReport(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setBusy(true);
    setMsg("Extraindo dados do laudo PDF/foto com IA…");
    try {
      const fd = new FormData();
      fd.append("file", file);
      const res = await fetch("/api/bioimpedance/parse-report", { method: "POST", body: fd });
      const data = await res.json();
      if (!res.ok) {
        setMsg(data.error || "Erro ao ler laudo.");
        return;
      }
      const r = data.record || {};
      const extracted: ExtractedBiaData = {
        source: "BIA_REPORT_AI",
        deviceModel: r.deviceModel || "Laudo Bioimpedância (IA)",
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
        reportFilePath: data.reportFilePath ?? null,
        segmentalData: r.segmentalData,
      };
      if (onExtracted) {
        onExtracted(extracted);
      }
      setMsg("Laudo extraído! Confira os campos preenchidos abaixo e clique em Registrar avaliação.");
    } finally {
      setBusy(false);
      e.target.value = "";
    }
  }

  async function handleBleRead() {
    setBusy(true);
    setMsg("Aguardando balança Bluetooth…");
    try {
      const reading = await readBleBodyScale();
      if (onExtracted) {
        onExtracted({
          source: "WEB_BLUETOOTH",
          deviceModel: reading.deviceName || "Balança BLE",
          weightKg: reading.weightKg,
        });
      }
      setMsg(`Peso lido via Bluetooth (${reading.deviceName}): ${reading.weightKg} kg!`);
    } catch (err) {
      setMsg(err instanceof Error ? err.message : "Erro na leitura Bluetooth.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-2.5 rounded-2xl border border-[color-mix(in_oklab,var(--ink)_8%,transparent)] bg-[var(--paper)]/65 p-3.5">
      <p className="text-[11px] font-bold uppercase tracking-wider text-[var(--muted)]">
        Importação rápida de Bioimpedância (InBody, Omron, BLE)
      </p>
      <div className="flex flex-wrap gap-2">
        <label className="btn btn-outline btn-sm cursor-pointer">
          Importar CSV
          <input type="file" accept=".csv,text/csv" className="hidden" disabled={busy} onChange={handleCsvUpload} />
        </label>
        <label className="btn btn-outline btn-sm cursor-pointer">
          Ler Laudo PDF / Foto (IA)
          <input type="file" accept="application/pdf,image/*" className="hidden" disabled={busy} onChange={handleAiReport} />
        </label>
        <button type="button" className="btn btn-outline btn-sm" disabled={busy} onClick={handleBleRead}>
          Balança Bluetooth (BLE)
        </button>
      </div>
      {msg && <p className="text-xs font-medium text-[var(--brand)]">{msg}</p>}
    </div>
  );
}
