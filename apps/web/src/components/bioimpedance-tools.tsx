"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import {
  Activity,
  AlertTriangle,
  Bluetooth,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Copy,
  FileSpreadsheet,
  ScanLine,
  Square,
  Wrench,
} from "lucide-react";
import { calculateBiaComposition, type BiologicalSex, type BiaScaleCompositionResult } from "@apnutri/nutrition";
import {
  CHROME_BLE_ADV_FLAG_URL,
  inspectBleScaleDevice,
  isBleWatchAdvertisementsSupported,
  isWebBluetoothSupported,
  readBleBodyScale,
  type BleDiagnosticReport,
  type BleReadProgress,
  type BleScaleReading,
} from "@/lib/device";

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
  resistanceOhm?: number | null;
  reactanceOhm?: number | null;
  reportFilePath?: string | null;
  segmentalData?: unknown;
}

export interface BiaPatientContext {
  heightCm?: number | null;
  ageYears?: number | null;
  biologicalSex?: string | null;
}

const ESTIMATION_METHOD_LABELS: Record<BiaScaleCompositionResult["estimationMethod"], string> = {
  DEVICE_DIRECT: "Bioimpedância direta da balança",
  BIA_IMPEDANCE: "BIA 50 kHz (Sun et al. / Janssen)",
  BMI_FALLBACK: "Estimativa por IMC (Deurenberg)",
  WEIGHT_ONLY: "Somente peso (sem impedância)",
};

export function BioimpedanceTools({
  patientId,
  patientContext,
  onExtracted,
}: {
  patientId: string;
  patientContext?: BiaPatientContext;
  onExtracted?: (data: ExtractedBiaData) => void;
}) {
  const router = useRouter();
  const [msg, setMsg] = useState("");
  const [msgTone, setMsgTone] = useState<"info" | "ok" | "warn" | "err">("info");
  const [busy, setBusy] = useState(false);
  const [bleSupported, setBleSupported] = useState<boolean | null>(null);
  const [watchAdvSupported, setWatchAdvSupported] = useState<boolean | null>(null);
  const [flagCopied, setFlagCopied] = useState(false);
  const [bleProgress, setBleProgress] = useState<BleReadProgress | null>(null);
  const [lastBleReading, setLastBleReading] = useState<BleScaleReading | null>(null);
  const [lastComposition, setLastComposition] = useState<BiaScaleCompositionResult | null>(null);

  // Diagnostic mode state
  const [diagOpen, setDiagOpen] = useState(false);
  const [diagBusy, setDiagBusy] = useState(false);
  const [diagReport, setDiagReport] = useState<BleDiagnosticReport | null>(null);
  const [diagCopied, setDiagCopied] = useState(false);

  const bleAbortRef = useRef<AbortController | null>(null);
  const diagAbortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    setBleSupported(isWebBluetoothSupported());
    setWatchAdvSupported(isBleWatchAdvertisementsSupported());
    return () => {
      bleAbortRef.current?.abort();
      diagAbortRef.current?.abort();
    };
  }, []);

  async function handleCopyChromeFlag() {
    if (typeof navigator === "undefined" || !navigator.clipboard) return;
    try {
      await navigator.clipboard.writeText(CHROME_BLE_ADV_FLAG_URL);
      setFlagCopied(true);
      setTimeout(() => setFlagCopied(false), 2500);
    } catch {
      /* ignore clipboard denial */
    }
  }

  function resolveSex(): BiologicalSex {
    return patientContext?.biologicalSex === "MALE" ? "MALE" : "FEMALE";
  }

  function applyReadingToForm(reading: BleScaleReading, allowBmiFallback = false) {
    const comp = calculateBiaComposition({
      weightKg: reading.weightKg,
      heightCm: reading.heightCm ?? patientContext?.heightCm ?? undefined,
      ageYears: patientContext?.ageYears ?? 30,
      sex: resolveSex(),
      impedanceOhm: reading.impedanceOhm ?? undefined,
      deviceMetrics: {
        bodyFatPct: reading.bodyFatPct,
        skeletalMuscleKg: reading.skeletalMuscleKg,
        leanMassKg: reading.leanMassKg,
        totalBodyWaterL: reading.totalBodyWaterL,
        bmrDeviceKcal: reading.bmrDeviceKcal,
      },
      allowBmiFallback,
    });

    setLastComposition(comp);

    const extracted: ExtractedBiaData = {
      source: "WEB_BLUETOOTH",
      deviceModel: reading.deviceName || "B-Max BM-A15 (BLE)",
      weightKg: comp.weightKg,
      heightCm: comp.heightCm ?? undefined,
      resistanceOhm: comp.resistanceOhm ?? undefined,
      bodyFatPct: comp.bodyFatPct ?? undefined,
      fatMassKg: comp.fatMassKg ?? undefined,
      leanMassKg: comp.leanMassKg ?? undefined,
      skeletalMuscleKg: comp.skeletalMuscleKg ?? undefined,
      totalBodyWaterL: comp.totalBodyWaterL ?? undefined,
      visceralFatLevel: comp.visceralFatLevel ?? undefined,
      boneMassKg: comp.boneMassKg ?? undefined,
      bmrDeviceKcal: comp.bmrDeviceKcal ?? undefined,
    };

    onExtracted?.(extracted);

    if (comp.warnings.length > 0 && comp.estimationMethod === "WEIGHT_ONLY") {
      setMsgTone("warn");
      setMsg(
        `Peso capturado (${comp.weightKg} kg${comp.resistanceOhm ? ` · ${comp.resistanceOhm} Ω` : ""}). Confira o aviso clínico abaixo.`,
      );
    } else {
      setMsgTone("ok");
      setMsg(
        `B-Max BM-A15 sincronizada: ${comp.weightKg} kg` +
          (comp.bodyFatPct != null ? ` · ${comp.bodyFatPct}% gordura` : "") +
          (comp.skeletalMuscleKg != null ? ` · MME ${comp.skeletalMuscleKg} kg` : "") +
          ". Confira abaixo e clique em Registrar avaliação.",
      );
    }
  }

  async function handleBleRead(acceptAllDevices = false) {
    bleAbortRef.current?.abort();
    const controller = new AbortController();
    bleAbortRef.current = controller;

    setBusy(true);
    setMsgTone("info");
    setMsg("Conectando à balança B-Max BM-A15…");
    setBleProgress({
      stage: "selecting",
      message: "Selecione a balança B-Max BM-A15 na janela do Bluetooth…",
    });

    try {
      const reading = await readBleBodyScale({
        acceptAllDevices,
        signal: controller.signal,
        onProgress: (p) => setBleProgress(p),
      });
      setLastBleReading(reading);
      applyReadingToForm(reading, false);
    } catch (err) {
      const message = err instanceof Error ? err.message : "Erro na leitura Bluetooth.";
      const isCancelled = /cancel|notfounderror|user cancelled/i.test(message);
      setMsgTone(isCancelled ? "info" : "err");
      setMsg(isCancelled ? "Leitura Bluetooth cancelada." : message);
      setBleProgress(null);
    } finally {
      setBusy(false);
      bleAbortRef.current = null;
    }
  }

  function handleCancelBle() {
    bleAbortRef.current?.abort();
    setBusy(false);
    setBleProgress(null);
    setMsgTone("info");
    setMsg("Leitura Bluetooth cancelada.");
  }

  async function handleRunDiagnostics() {
    diagAbortRef.current?.abort();
    const controller = new AbortController();
    diagAbortRef.current = controller;
    setDiagBusy(true);
    setDiagCopied(false);
    try {
      const report = await inspectBleScaleDevice({
        durationMs: 15_000,
        signal: controller.signal,
        onUpdate: (live) => setDiagReport({ ...live }),
      });
      setDiagReport(report);
    } catch (err) {
      setMsgTone("err");
      setMsg(err instanceof Error ? err.message : "Falha ao executar diagnóstico BLE.");
    } finally {
      setDiagBusy(false);
      diagAbortRef.current = null;
    }
  }

  function handleStopDiagnostics() {
    diagAbortRef.current?.abort();
  }

  async function handleCopyDiagnostics() {
    if (!diagReport || typeof navigator === "undefined" || !navigator.clipboard) return;
    try {
      await navigator.clipboard.writeText(JSON.stringify(diagReport, null, 2));
      setDiagCopied(true);
      setTimeout(() => setDiagCopied(false), 2500);
    } catch {
      /* ignore clipboard denial */
    }
  }

  async function handleCsvUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setBusy(true);
    setMsgTone("info");
    setMsg("Importando CSV de bioimpedância (OKOK / Fitdays / InBody)…");
    try {
      const fd = new FormData();
      fd.append("file", file);
      fd.append("patientId", patientId);
      fd.append("save", "true");
      const res = await fetch("/api/bioimpedance/parse-csv", { method: "POST", body: fd });
      const data = await res.json();
      if (!res.ok) {
        setMsgTone("err");
        setMsg(data.error || "Erro ao importar CSV.");
      } else {
        setMsgTone("ok");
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
    setMsgTone("info");
    setMsg("Extraindo dados do print OKOK / laudo PDF com IA…");
    try {
      const fd = new FormData();
      fd.append("file", file);
      const res = await fetch("/api/bioimpedance/parse-report", { method: "POST", body: fd });
      const data = await res.json();
      if (!res.ok) {
        setMsgTone("err");
        setMsg(data.error || "Erro ao ler laudo.");
        return;
      }
      const r = data.record || {};
      const extracted: ExtractedBiaData = {
        source: "BIA_REPORT_AI",
        deviceModel: r.deviceModel || "B-Max BM-A15 / OKOK (IA)",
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
        resistanceOhm: r.resistanceOhm ?? null,
        reportFilePath: data.reportFilePath ?? null,
        segmentalData: r.segmentalData,
      };
      onExtracted?.(extracted);
      setMsgTone("ok");
      setMsg("Print/laudo extraído! Confira os campos preenchidos abaixo e clique em Registrar avaliação.");
    } finally {
      setBusy(false);
      e.target.value = "";
    }
  }

  const msgToneClass =
    msgTone === "err"
      ? "text-rose-700"
      : msgTone === "warn"
        ? "text-amber-700"
        : msgTone === "ok"
          ? "text-emerald-700"
          : "text-[var(--brand)]";

  return (
    <div className="space-y-3 rounded-2xl border border-[color-mix(in_oklab,var(--ink)_10%,transparent)] bg-[var(--paper)]/70 p-4">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="space-y-0.5">
          <p className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-[var(--brand)]">
            <Bluetooth className="h-3.5 w-3.5" />
            Balança B-Max BM-A15 & Importação de Bioimpedância
          </p>
          <p className="text-xs text-[var(--muted)]">
            Conexão direta Web Bluetooth (OKOK/Chipsea, QN/Fitdays e GATT padrão) ou fallback por CSV/print do app OKOK.
          </p>
        </div>
        {bleSupported !== null && (
          <span
            className={`rounded-full px-2.5 py-0.5 text-[10px] font-semibold ${
              bleSupported
                ? "bg-emerald-50 text-emerald-700 border border-emerald-200"
                : "bg-amber-50 text-amber-800 border border-amber-200"
            }`}
          >
            {bleSupported ? "Web Bluetooth ativo" : "Use CSV / Print OKOK (navegador sem BLE)"}
          </span>
        )}
      </div>

      {/* Primary actions */}
      <div className="flex flex-wrap items-center gap-2">
        {!busy ? (
          <>
            <button
              type="button"
              className="btn btn-primary btn-sm"
              disabled={bleSupported === false}
              onClick={() => handleBleRead(false)}
              title="Conectar diretamente à B-Max BM-A15 via Bluetooth"
            >
              <Bluetooth className="h-3.5 w-3.5" />
              Conectar B-Max BM-A15 (BLE)
            </button>
            {bleSupported !== false && (
              <button
                type="button"
                className="btn btn-outline btn-sm"
                onClick={() => handleBleRead(true)}
                title="Exibe todos os dispositivos BLE próximos (útil para lotes sem nome anunciado)"
              >
                Todos os BLE
              </button>
            )}
          </>
        ) : (
          <button type="button" className="btn btn-outline btn-sm !text-rose-700" onClick={handleCancelBle}>
            <Square className="h-3 w-3" />
            Cancelar leitura
          </button>
        )}

        <label className="btn btn-outline btn-sm cursor-pointer">
          <FileSpreadsheet className="h-3.5 w-3.5" />
          CSV (OKOK / InBody)
          <input type="file" accept=".csv,text/csv" className="hidden" disabled={busy} onChange={handleCsvUpload} />
        </label>

        <label className="btn btn-outline btn-sm cursor-pointer">
          <ScanLine className="h-3.5 w-3.5" />
          Print OKOK / Laudo (IA)
          <input
            type="file"
            accept="application/pdf,image/*"
            className="hidden"
            disabled={busy}
            onChange={handleAiReport}
          />
        </label>
      </div>

      {bleSupported === false && (
        <div className="flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50/70 p-2.5 text-xs text-amber-900">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
          <span>
            Este navegador (ex.: Safari/iOS ou Firefox) não suporta Web Bluetooth. Para leitura direta da B-Max BM-A15
            use <strong>Chrome ou Edge</strong> no computador/Android, ou importe o <strong>CSV / Print do app OKOK</strong> acima.
          </span>
        </div>
      )}

      {bleSupported === true && watchAdvSupported === false && (
        <div className="flex flex-wrap items-start justify-between gap-2 rounded-xl border border-amber-200 bg-amber-50/70 p-2.5 text-xs text-amber-900">
          <div className="flex items-start gap-2 flex-1 min-w-[220px]">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
            <span>
              <strong>Balanças broadcast (ex.: Yoda1 / OKOK):</strong> este Chrome está sem suporte a{" "}
              <code>watchAdvertisements</code>. Para ler a B-Max BM-A15 <code>Yoda1</code> diretamente no navegador,
              ative <code className="break-all">{CHROME_BLE_ADV_FLAG_URL}</code> e reinicie o Chrome.
            </span>
          </div>
          <button
            type="button"
            className="btn btn-outline btn-sm !h-7 !text-[11px] shrink-0"
            onClick={handleCopyChromeFlag}
          >
            <Copy className="h-3 w-3" />
            {flagCopied ? "Flag copiada!" : "Copiar flag"}
          </button>
        </div>
      )}

      {/* Live BLE reading progress */}
      {bleProgress && bleProgress.stage !== "done" && (
        <div className="rounded-xl border border-[color-mix(in_oklab,var(--brand)_25%,transparent)] bg-white p-3 space-y-1.5">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
            <span className="font-semibold text-[var(--brand)] flex items-center gap-1.5">
              <Activity className="h-3.5 w-3.5 animate-pulse" />
              {bleProgress.message}
            </span>
            {bleProgress.liveWeightKg != null && (
              <span className="font-heading text-lg font-bold tabular-nums text-[var(--ink)]">
                {bleProgress.liveWeightKg} kg
                {bleProgress.liveImpedanceOhm != null ? ` · ${bleProgress.liveImpedanceOhm} Ω` : ""}
              </span>
            )}
          </div>
          <p className="text-[11px] text-[var(--muted)]">
            Dica: peça ao paciente para subir <strong>descalço</strong> sobre as placas metálicas e permanecer imóvel por 3–5 segundos.
          </p>
        </div>
      )}

      {/* Captured reading & clinical BIA summary */}
      {lastComposition && lastBleReading && (
        <div className="rounded-xl border border-emerald-200 bg-white p-3 space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-1.5 text-xs font-semibold text-emerald-800">
              <CheckCircle2 className="h-4 w-4 text-emerald-600" />
              <span>{lastBleReading.deviceName || "B-Max BM-A15"}</span>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {lastBleReading.protocolLabel && (
                <span className="rounded-full bg-[var(--paper)] px-2 py-0.5 text-[10px] font-medium text-[var(--muted)]">
                  {lastBleReading.protocolLabel}
                </span>
              )}
              <span className="rounded-full bg-emerald-50 px-2 py-0.5 text-[10px] font-semibold text-emerald-700">
                {ESTIMATION_METHOD_LABELS[lastComposition.estimationMethod]}
              </span>
            </div>
          </div>

          <div className="grid grid-cols-3 gap-2 sm:grid-cols-5 text-xs">
            <div className="rounded-lg bg-[var(--paper)]/70 p-2">
              <p className="text-[10px] text-[var(--muted)]">Peso</p>
              <p className="font-semibold tabular-nums">{lastComposition.weightKg} kg</p>
            </div>
            <div className="rounded-lg bg-[var(--paper)]/70 p-2">
              <p className="text-[10px] text-[var(--muted)]">Impedância</p>
              <p className="font-semibold tabular-nums">
                {lastComposition.resistanceOhm != null ? `${lastComposition.resistanceOhm} Ω` : "—"}
              </p>
            </div>
            <div className="rounded-lg bg-[var(--paper)]/70 p-2">
              <p className="text-[10px] text-[var(--muted)]">% Gordura</p>
              <p className="font-semibold tabular-nums">
                {lastComposition.bodyFatPct != null ? `${lastComposition.bodyFatPct}%` : "—"}
              </p>
            </div>
            <div className="rounded-lg bg-[var(--paper)]/70 p-2">
              <p className="text-[10px] text-[var(--muted)]">MLG / MME</p>
              <p className="font-semibold tabular-nums">
                {lastComposition.leanMassKg != null ? `${lastComposition.leanMassKg}` : "—"} /{" "}
                {lastComposition.skeletalMuscleKg != null ? `${lastComposition.skeletalMuscleKg} kg` : "—"}
              </p>
            </div>
            <div className="rounded-lg bg-[var(--paper)]/70 p-2">
              <p className="text-[10px] text-[var(--muted)]">Água / Visceral</p>
              <p className="font-semibold tabular-nums">
                {lastComposition.totalBodyWaterL != null ? `${lastComposition.totalBodyWaterL} L` : "—"} ·{" "}
                {lastComposition.visceralFatLevel ?? "—"}
              </p>
            </div>
          </div>

          {lastComposition.warnings.length > 0 && (
            <div className="space-y-1.5 rounded-lg border border-amber-200 bg-amber-50/70 p-2.5 text-[11px] text-amber-900">
              {lastComposition.warnings.map((w, idx) => (
                <p key={idx}>{w}</p>
              ))}
              {lastComposition.estimationMethod === "WEIGHT_ONLY" && (
                <div className="flex flex-wrap gap-2 pt-1">
                  {lastBleReading.impedanceOhm != null && patientContext?.heightCm && (
                    <button
                      type="button"
                      className="btn btn-outline btn-sm !h-7 !text-[11px]"
                      onClick={() => applyReadingToForm(lastBleReading, false)}
                    >
                      Recalcular BIA com altura atual ({patientContext.heightCm} cm)
                    </button>
                  )}
                  {lastBleReading.impedanceOhm == null && patientContext?.heightCm && (
                    <button
                      type="button"
                      className="btn btn-outline btn-sm !h-7 !text-[11px]"
                      onClick={() => applyReadingToForm(lastBleReading, true)}
                    >
                      Usar estimativa por IMC (Deurenberg)
                    </button>
                  )}
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {msg && <p className={`text-xs font-medium ${msgToneClass}`}>{msg}</p>}

      {/* Collapsible BLE Hardware Diagnostics */}
      <div className="border-t border-[color-mix(in_oklab,var(--ink)_8%,transparent)] pt-2">
        <button
          type="button"
          onClick={() => setDiagOpen((o) => !o)}
          className="flex w-full items-center justify-between text-[11px] font-semibold text-[var(--muted)] hover:text-[var(--ink)]"
        >
          <span className="inline-flex items-center gap-1.5">
            <Wrench className="h-3.5 w-3.5" />
            Diagnóstico BLE (validação de hardware real / lotes B-Max BM-A15)
          </span>
          {diagOpen ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
        </button>

        {diagOpen && (
          <div className="mt-2.5 space-y-2.5 rounded-xl border border-[color-mix(in_oklab,var(--ink)_10%,transparent)] bg-white p-3 text-xs">
            <p className="text-[11px] text-[var(--muted)]">
              Conecta em qualquer dispositivo BLE próximo, lista os serviços GATT expostos e registra os pacotes
              hexadecimais ao vivo por 15s (suba na balança durante a captura).
            </p>
            <div className="flex flex-wrap gap-2">
              {!diagBusy ? (
                <button
                  type="button"
                  className="btn btn-outline btn-sm"
                  disabled={bleSupported === false}
                  onClick={handleRunDiagnostics}
                >
                  Inspecionar balança (15s)
                </button>
              ) : (
                <button
                  type="button"
                  className="btn btn-outline btn-sm !text-rose-700"
                  onClick={handleStopDiagnostics}
                >
                  Parar captura
                </button>
              )}
              {diagReport && (
                <button type="button" className="btn btn-ghost btn-sm" onClick={handleCopyDiagnostics}>
                  <Copy className="h-3.5 w-3.5" />
                  {diagCopied ? "JSON copiado!" : "Copiar diagnóstico JSON"}
                </button>
              )}
            </div>

            {diagReport && (
              <div className="space-y-2 rounded-lg bg-[var(--paper)]/70 p-2.5 font-mono text-[11px]">
                <p>
                  <strong>Dispositivo:</strong> {diagReport.deviceName} · GATT:{" "}
                  {diagReport.connected ? "conectado" : "não conectado"} · Adv:{" "}
                  {diagReport.watchAdvertisementsSupported ? "suportado" : "indisponível"}
                </p>
                {diagReport.services.length > 0 && (
                  <div className="space-y-1">
                    <p className="font-semibold">Serviços ({diagReport.services.length}):</p>
                    {diagReport.services.map((s) => (
                      <div key={s.uuid} className="pl-2">
                        <p>{s.uuid}</p>
                        {s.characteristics.map((c) => (
                          <p key={c.uuid} className="pl-3 text-[var(--muted)]">
                            └ {c.uuid} [{c.properties.join(", ")}]
                          </p>
                        ))}
                      </div>
                    ))}
                  </div>
                )}
                {diagReport.notes.length > 0 && (
                  <div className="text-amber-800">
                    {diagReport.notes.map((n, i) => (
                      <p key={i}>• {n}</p>
                    ))}
                  </div>
                )}
                <div>
                  <p className="font-semibold">Pacotes recebidos ({diagReport.packets.length}):</p>
                  {diagReport.packets.length === 0 ? (
                    <p className="text-[var(--muted)]">
                      {diagBusy ? "Aguardando pacotes… suba na balança agora." : "Nenhum pacote capturado."}
                    </p>
                  ) : (
                    <div className="max-h-40 overflow-y-auto space-y-1 pt-1">
                      {diagReport.packets.map((p, idx) => (
                        <div key={idx} className="rounded bg-white px-2 py-1 text-[10px]">
                          <span className="text-[var(--muted)]">
                            [{p.at}] {p.source} {p.uuidOrCompany}:
                          </span>{" "}
                          <span>{p.hex}</span>
                          {p.parsed && (
                            <span className="ml-1 font-semibold text-emerald-700">
                              → {p.parsed.protocol}
                              {p.parsed.weightKg != null ? ` ${p.parsed.weightKg}kg` : ""}
                              {p.parsed.impedanceOhm != null ? ` ${p.parsed.impedanceOhm}Ω` : ""}
                              {p.parsed.isStabilized ? " [OK]" : ""}
                            </span>
                          )}
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
