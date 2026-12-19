"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { compressImageFile, vibrateLight } from "@/lib/device";

interface DiaryEntry {
  id: string;
  mealName: string;
  grams: number;
  quantity: number;
  energyKcal: number;
  proteinG: number;
  carbsG: number;
  fatG: number;
  source: string;
  customLabel?: string | null;
  photoPath?: string | null;
  notes?: string | null;
  food?: { name: string } | null;
  measure?: { label: string } | null;
}

interface SearchFood {
  id: string;
  name: string;
  source: string;
  energyKcal: number;
  measures: Array<{ id: string; label: string; grams: number }>;
}

export function PatientDiaryClient({
  targets,
}: {
  targets: { kcal: number; proteinG: number; carbsG: number; fatG: number; waterMl: number };
}) {
  const [date, setDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [entries, setEntries] = useState<DiaryEntry[]>([]);
  const [waterMl, setWaterMl] = useState(0);
  const [mealName, setMealName] = useState("Almoço");
  const [isRecall24h, setIsRecall24h] = useState(false);

  const [query, setQuery] = useState("");
  const [results, setResults] = useState<SearchFood[]>([]);
  const [eanInput, setEanInput] = useState("");
  const [scannerOpen, setScannerOpen] = useState(false);
  const [msg, setMsg] = useState("");
  const [busy, setBusy] = useState(false);
  const scannerRef = useRef<{ stop: () => Promise<void> } | null>(null);

  const loadDay = useCallback(async () => {
    const res = await fetch(`/api/diary?date=${encodeURIComponent(date)}`);
    if (!res.ok) return;
    const data = await res.json();
    setEntries(data.entries || []);
    setWaterMl(data.waterMl || 0);
  }, [date]);

  useEffect(() => {
    loadDay();
  }, [loadDay]);

  useEffect(() => {
    if (query.trim().length < 2) {
      setResults([]);
      return;
    }
    const t = setTimeout(async () => {
      const res = await fetch(`/api/foods/search?q=${encodeURIComponent(query)}&limit=10`);
      if (res.ok) {
        const d = await res.json();
        setResults(d.items || []);
      }
    }, 180);
    return () => clearTimeout(t);
  }, [query]);

  async function addWater(amountMl: number) {
    vibrateLight(16);
    setWaterMl((w) => w + amountMl);
    await fetch("/api/diary", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ type: "hydration", amountMl, loggedAt: `${date}T12:00:00` }),
    });
    loadDay();
  }

  async function logFood(food: SearchFood, source: "SEARCH" | "BARCODE" | "RECALL_24H" = isRecall24h ? "RECALL_24H" : "SEARCH") {
    const defaultM = food.measures[0];
    vibrateLight();
    await fetch("/api/diary", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        type: "food",
        mealName,
        foodId: food.id,
        measureId: defaultM?.id || null,
        quantity: 1,
        grams: defaultM ? defaultM.grams : 100,
        source,
        loggedAt: `${date}T12:00:00`,
      }),
    });
    setQuery("");
    setResults([]);
    setMsg(`Adicionado: ${food.name}`);
    loadDay();
  }

  async function lookupBarcode(code: string) {
    const clean = code.replace(/\D/g, "");
    if (clean.length < 8) return;
    setBusy(true);
    setMsg(`Buscando código ${clean} no Open Food Facts…`);
    try {
      const res = await fetch(`/api/foods/barcode/${clean}`);
      const data = await res.json();
      if (!res.ok || !data.food) setMsg("Produto não encontrado no Open Food Facts.");
      else {
        await logFood(data.food, "BARCODE");
        setEanInput("");
      }
    } finally {
      setBusy(false);
    }
  }

  async function toggleScanner() {
    if (scannerOpen) {
      await scannerRef.current?.stop().catch(() => null);
      scannerRef.current = null;
      setScannerOpen(false);
      return;
    }
    setScannerOpen(true);
    setTimeout(async () => {
      try {
        const { Html5Qrcode } = await import("html5-qrcode");
        const qr = new Html5Qrcode("apnutri-barcode-reader");
        scannerRef.current = qr;
        await qr.start(
          { facingMode: "environment" },
          { fps: 10, qrbox: { width: 250, height: 140 } },
          async (decodedText) => {
            await qr.stop().catch(() => null);
            scannerRef.current = null;
            setScannerOpen(false);
            await lookupBarcode(decodedText);
          },
          () => {},
        );
      } catch {
        setMsg("Não foi possível abrir a câmera. Você pode digitar o código de barras abaixo.");
        setScannerOpen(false);
      }
    }, 100);
  }

  async function handlePlatePhoto(e: React.ChangeEvent<HTMLInputElement>) {
    const raw = e.target.files?.[0];
    if (!raw) return;
    setBusy(true);
    setMsg("Analisando foto do prato com IA (TACO/IBGE)…");
    try {
      const file = await compressImageFile(raw);
      const fd = new FormData();
      fd.append("file", file);
      fd.append("mealName", mealName);
      const res = await fetch("/api/diary/analyze-photo", { method: "POST", body: fd });
      const data = await res.json();
      if (!res.ok) setMsg(data.error || "Erro ao analisar foto.");
      else {
        vibrateLight([15, 30, 15]);
        setMsg(data.summaryNote || data.message || `${data.entries?.length || 0} item(ns) estimado(s) no diário!`);
        loadDay();
      }
    } finally {
      setBusy(false);
      e.target.value = "";
    }
  }

  async function removeEntry(id: string) {
    await fetch(`/api/diary?id=${encodeURIComponent(id)}`, { method: "DELETE" });
    loadDay();
  }

  const totals = entries.reduce(
    (acc, e) => ({
      kcal: acc.kcal + e.energyKcal,
      proteinG: acc.proteinG + e.proteinG,
      carbsG: acc.carbsG + e.carbsG,
      fatG: acc.fatG + e.fatG,
    }),
    { kcal: 0, proteinG: 0, carbsG: 0, fatG: 0 },
  );

  const waterPct = Math.min(100, Math.round((waterMl / Math.max(500, targets.waterMl)) * 100));

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <input type="date" className="input !w-44" value={date} onChange={(e) => setDate(e.target.value)} />
        <label className="flex items-center gap-2 text-xs font-medium">
          <input type="checkbox" checked={isRecall24h} onChange={(e) => setIsRecall24h(e.target.checked)} />
          Modo Recordatório 24h (pré-consulta)
        </label>
      </div>

      {/* Macros & Water summary */}
      <div className="grid gap-4 md:grid-cols-2">
        <div className="card p-5 space-y-2.5">
          <div className="flex justify-between text-sm font-semibold">
            <span>Energia hoje</span>
            <span>
              {Math.round(totals.kcal)} / {Math.round(targets.kcal)} kcal
            </span>
          </div>
          <div className="h-2.5 overflow-hidden rounded-full bg-[var(--paper)]">
            <div
              className="h-full rounded-full bg-[var(--brand)]"
              style={{ width: `${Math.min(100, Math.round((totals.kcal / Math.max(1, targets.kcal)) * 100))}%` }}
            />
          </div>
          <p className="text-xs text-[var(--muted)]">
            P: {Math.round(totals.proteinG)}/{Math.round(targets.proteinG)}g · C: {Math.round(totals.carbsG)}/{Math.round(targets.carbsG)}g · G:{" "}
            {Math.round(totals.fatG)}/{Math.round(targets.fatG)}g
          </p>
        </div>

        <div className="card p-5 space-y-2.5">
          <div className="flex justify-between text-sm font-semibold">
            <span>Hidratação</span>
            <span>
              {(waterMl / 1000).toFixed(2)} L / {(targets.waterMl / 1000).toFixed(1)} L ({waterPct}%)
            </span>
          </div>
          <div className="h-2.5 overflow-hidden rounded-full bg-[var(--paper)]">
            <div className="h-full rounded-full bg-sky-600 transition-all" style={{ width: `${waterPct}%` }} />
          </div>
          <div className="flex gap-2">
            <button type="button" className="btn btn-ghost !px-3 !py-1 text-xs" onClick={() => addWater(250)}>
              + 250 ml
            </button>
            <button type="button" className="btn btn-ghost !px-3 !py-1 text-xs" onClick={() => addWater(500)}>
              + 500 ml
            </button>
          </div>
        </div>
      </div>

      {msg && <div className="card bg-emerald-50 p-3 text-xs font-medium text-emerald-900">{msg}</div>}

      {/* Quick add bar */}
      <div className="card p-5 space-y-3">
        <div className="flex flex-wrap items-center gap-2">
          <select className="input !w-44 !py-2 text-sm" value={mealName} onChange={(e) => setMealName(e.target.value)}>
            <option>Café da manhã</option>
            <option>Lanche da manhã</option>
            <option>Almoço</option>
            <option>Lanche da tarde</option>
            <option>Jantar</option>
            <option>Ceia</option>
          </select>
          <button type="button" className="btn btn-ghost !py-2 text-xs" onClick={toggleScanner}>
            {scannerOpen ? "Fechar scanner" : "Ler código de barras"}
          </button>
          <label className="btn btn-primary cursor-pointer !py-2 text-xs">
            {busy ? "Analisando…" : "Foto do prato (IA)"}
            <input type="file" accept="image/*" capture="environment" className="hidden" disabled={busy} onChange={handlePlatePhoto} />
          </label>
        </div>

        {scannerOpen && <div id="apnutri-barcode-reader" className="overflow-hidden rounded-xl border" />}

        <div className="grid gap-2 md:grid-cols-3">
          <input
            className="input md:col-span-2"
            placeholder="Buscar alimento (ex.: arroz, ovo, banana, tapioca, aipim…)"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
          <form
            onSubmit={(e) => {
              e.preventDefault();
              lookupBarcode(eanInput);
            }}
            className="flex gap-1"
          >
            <input
              className="input flex-1 text-xs"
              placeholder="Ou digite o EAN"
              value={eanInput}
              onChange={(e) => setEanInput(e.target.value)}
            />
            <button className="btn btn-ghost !px-3 text-xs">OK</button>
          </form>
        </div>

        {results.length > 0 && (
          <div className="divide-y rounded-xl border bg-white">
            {results.map((f) => (
              <button
                key={f.id}
                type="button"
                onClick={() => logFood(f)}
                className="flex w-full items-center justify-between px-3 py-2 text-left text-sm hover:bg-[var(--paper)]"
              >
                <span>
                  {f.name}
                  {f.measures[0] && (
                    <span className="ml-2 text-xs text-[var(--muted)]">
                      ({f.measures[0].label} · {f.measures[0].grams}g)
                    </span>
                  )}
                </span>
                <span className="text-xs font-semibold text-[var(--brand)]">+ Registrar</span>
              </button>
            ))}
          </div>
        )}
      </div>

      {/* Logged items */}
      <div className="card p-5 space-y-3">
        <h2 className="font-heading text-xl">Registros do dia ({entries.length})</h2>
        {entries.length === 0 && <p className="text-sm text-[var(--muted)]">Nenhum alimento registrado nesta data.</p>}
        <div className="divide-y">
          {entries.map((e) => (
            <div key={e.id} className="flex items-center justify-between gap-3 py-2.5 text-sm">
              <div className="flex items-center gap-3">
                {e.photoPath && <img src={e.photoPath} alt="" className="h-11 w-11 rounded-lg object-cover" />}
                <div>
                  <p className="font-medium">{e.food?.name || e.customLabel || "Alimento"}</p>
                  <p className="text-xs text-[var(--muted)]">
                    {e.mealName} · {e.measure ? `${e.quantity}× ${e.measure.label}` : `${Math.round(e.grams)}g`} · {Math.round(e.energyKcal)}{" "}
                    kcal · [{e.source}]
                  </p>
                </div>
              </div>
              <button type="button" className="text-xs text-red-700" onClick={() => removeEntry(e.id)}>
                Remover
              </button>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
