"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { readBleBodyScale } from "@/lib/device";

export function BioimpedanceTools({ patientId }: { patientId: string }) {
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
    }
  }

  async function handleAiReport(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setBusy(true);
    setMsg("Extraindo dados do laudo PDF/foto com Gemini 3.8 Flash…");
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
      // Fill the measurement form inputs on the page automatically for 1-click review
      const fill = (name: string, val: unknown) => {
        if (val == null) return;
        const el = document.querySelector<HTMLInputElement>(`input[name="${name}"]`);
        if (el) el.value = String(val);
      };
      fill("source", "BIA_REPORT_AI");
      fill("deviceModel", r.deviceModel || "Laudo Bioimpedância (IA)");
      fill("weightKg", r.weightKg);
      fill("heightCm", r.heightCm);
      fill("bodyFatPct", r.bodyFatPct);
      fill("fatMassKg", r.fatMassKg);
      fill("leanMassKg", r.leanMassKg);
      fill("skeletalMuscleKg", r.skeletalMuscleKg);
      fill("totalBodyWaterL", r.totalBodyWaterL);
      fill("visceralFatLevel", r.visceralFatLevel);
      fill("boneMassKg", r.boneMassKg);
      fill("bmrDeviceKcal", r.bmrDeviceKcal);
      fill("phaseAngleDeg", r.phaseAngleDeg);
      fill("reportFilePath", data.reportFilePath);
      if (r.segmentalData) fill("segmentalData", JSON.stringify(r.segmentalData));
      setMsg("Laudo extraído! Os campos abaixo foram preenchidos para sua conferência — clique em Registrar avaliação.");
    } finally {
      setBusy(false);
    }
  }

  async function handleBleRead() {
    setBusy(true);
    setMsg("Aguardando balança Bluetooth…");
    try {
      const reading = await readBleBodyScale();
      const el = document.querySelector<HTMLInputElement>('input[name="weightKg"]');
      if (el) el.value = String(reading.weightKg);
      const src = document.querySelector<HTMLInputElement>('input[name="source"]');
      if (src) src.value = "WEB_BLUETOOTH";
      const dev = document.querySelector<HTMLInputElement>('input[name="deviceModel"]');
      if (dev) dev.value = reading.deviceName || "Balança BLE";
      setMsg(`Peso lido via Bluetooth (${reading.deviceName}): ${reading.weightKg} kg!`);
    } catch (err) {
      setMsg(err instanceof Error ? err.message : "Erro na leitura Bluetooth.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="rounded-xl border bg-[var(--paper)] p-4 space-y-3">
      <p className="text-xs font-semibold uppercase tracking-wider text-[var(--muted)]">
        Importação rápida de Bioimpedância (InBody, TeraScience, Biodynamics, Omron, BLE)
      </p>
      <div className="flex flex-wrap gap-2">
        <label className="btn btn-ghost cursor-pointer text-xs">
          Importar CSV (InBody / Genérico)
          <input type="file" accept=".csv,text/csv" className="hidden" disabled={busy} onChange={handleCsvUpload} />
        </label>
        <label className="btn btn-ghost cursor-pointer text-xs">
          Ler Laudo PDF / Foto (IA)
          <input type="file" accept="application/pdf,image/*" className="hidden" disabled={busy} onChange={handleAiReport} />
        </label>
        <button type="button" className="btn btn-ghost text-xs" disabled={busy} onClick={handleBleRead}>
          Ler Balança Bluetooth (BLE)
        </button>
      </div>
      {msg && <p className="text-xs font-medium text-[var(--brand)]">{msg}</p>}
    </div>
  );
}
