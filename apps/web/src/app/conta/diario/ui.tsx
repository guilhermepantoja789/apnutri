"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  ChevronLeft,
  ChevronRight,
  Camera,
  ScanBarcode,
  Search,
  Droplets,
  Plus,
  Trash2,
  Flame,
  X,
  ClipboardCheck,
} from "lucide-react";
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

const MEAL_OPTIONS = [
  { value: "Café da manhã", short: "Café" },
  { value: "Lanche da manhã", short: "Lanche" },
  { value: "Almoço", short: "Almoço" },
  { value: "Lanche da tarde", short: "Tarde" },
  { value: "Jantar", short: "Jantar" },
  { value: "Ceia", short: "Ceia" },
];

function shiftDate(iso: string, deltaDays: number): string {
  const [y, m, d] = iso.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + deltaDays));
  return dt.toISOString().slice(0, 10);
}

function formatFriendlyDate(iso: string): string {
  const today = new Date().toISOString().slice(0, 10);
  if (iso === today) return "Hoje";
  if (iso === shiftDate(today, -1)) return "Ontem";
  if (iso === shiftDate(today, 1)) return "Amanhã";
  const [y, m, d] = iso.split("-").map(Number);
  return new Date(y, m - 1, d).toLocaleDateString("pt-BR", {
    weekday: "short",
    day: "2-digit",
    month: "short",
  });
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
  const [showEanInput, setShowEanInput] = useState(false);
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
    if (!msg) return;
    const t = setTimeout(() => setMsg(""), 4000);
    return () => clearTimeout(t);
  }, [msg]);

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
    vibrateLight(14);
    setWaterMl((w) => w + amountMl);
    await fetch("/api/diary", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ type: "hydration", amountMl, loggedAt: `${date}T12:00:00` }),
    });
    loadDay();
  }

  async function logFood(
    food: SearchFood,
    source: "SEARCH" | "BARCODE" | "RECALL_24H" = isRecall24h ? "RECALL_24H" : "SEARCH",
  ) {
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
    setMsg(`Adicionado em ${mealName}: ${food.name}`);
    loadDay();
  }

  async function lookupBarcode(code: string) {
    const clean = code.replace(/\D/g, "");
    if (clean.length < 8) return;
    setBusy(true);
    setMsg(`Buscando código ${clean}…`);
    try {
      const res = await fetch(`/api/foods/barcode/${clean}`);
      const data = await res.json();
      if (!res.ok || !data.food) setMsg("Produto não encontrado no Open Food Facts.");
      else {
        await logFood(data.food, "BARCODE");
        setEanInput("");
        setShowEanInput(false);
      }
    } finally {
      setBusy(false);
    }
  }

  async function toggleScanner() {
    vibrateLight(10);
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
        setMsg("Não foi possível abrir a câmera. Digite o código EAN manualmente.");
        setScannerOpen(false);
        setShowEanInput(true);
      }
    }, 100);
  }

  async function handlePlatePhoto(e: React.ChangeEvent<HTMLInputElement>) {
    const raw = e.target.files?.[0];
    if (!raw) return;
    setBusy(true);
    setMsg("Analisando foto do prato com IA…");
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
    vibrateLight(10);
    setEntries((prev) => prev.filter((e) => e.id !== id));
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

  const kcalPct = Math.min(100, Math.round((totals.kcal / Math.max(1, targets.kcal)) * 100));
  const waterPct = Math.min(100, Math.round((waterMl / Math.max(500, targets.waterMl)) * 100));

  // Group entries by meal
  const groupedEntries = entries.reduce<Record<string, DiaryEntry[]>>((acc, entry) => {
    const key = entry.mealName || "Outros";
    if (!acc[key]) acc[key] = [];
    acc[key].push(entry);
    return acc;
  }, {});

  return (
    <div className="space-y-4">
      {/* Native Date Stepper + Recall 24h toggle */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="card flex flex-1 items-center justify-between gap-1 p-1 sm:flex-initial">
          <button
            type="button"
            onClick={() => {
              vibrateLight(8);
              setDate((d) => shiftDate(d, -1));
            }}
            className="btn-icon h-9 w-9 text-[var(--ink)] hover:bg-[var(--paper)]"
            aria-label="Dia anterior"
          >
            <ChevronLeft className="h-5 w-5" />
          </button>
          <label className="relative flex cursor-pointer items-center justify-center px-3 py-1.5 text-sm font-semibold text-[var(--ink)]">
            <span className="capitalize">{formatFriendlyDate(date)}</span>
            <input
              type="date"
              className="absolute inset-0 cursor-pointer opacity-0"
              value={date}
              onChange={(e) => e.target.value && setDate(e.target.value)}
              aria-label="Escolher data"
            />
          </label>
          <button
            type="button"
            onClick={() => {
              vibrateLight(8);
              setDate((d) => shiftDate(d, 1));
            }}
            className="btn-icon h-9 w-9 text-[var(--ink)] hover:bg-[var(--paper)]"
            aria-label="Próximo dia"
          >
            <ChevronRight className="h-5 w-5" />
          </button>
        </div>

        <button
          type="button"
          onClick={() => {
            vibrateLight(8);
            setIsRecall24h((v) => !v);
          }}
          className={`btn btn-sm ${isRecall24h ? "btn-primary" : "btn-outline"}`}
        >
          <ClipboardCheck className="h-3.5 w-3.5" />
          <span>Recordatório 24h</span>
        </button>
      </div>

      {/* Macros & Hydration Bento */}
      <div className="grid gap-3.5 md:grid-cols-2">
        <div className="card p-4 sm:p-5 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Flame className="h-4 w-4 text-[var(--brand)]" />
              <span className="text-xs font-semibold uppercase tracking-wider text-[var(--muted)]">Energia</span>
            </div>
            <span className="text-sm font-bold text-[var(--ink)]">
              {Math.round(totals.kcal)}{" "}
              <span className="font-normal text-[var(--muted)]">/ {Math.round(targets.kcal)} kcal</span>
            </span>
          </div>
          <div className="h-2.5 overflow-hidden rounded-full bg-[var(--paper)]">
            <div className="h-full rounded-full bg-[var(--brand)] transition-all duration-300" style={{ width: `${kcalPct}%` }} />
          </div>
          <div className="grid grid-cols-3 gap-2 pt-0.5">
            {[
              { label: "Proteína", val: totals.proteinG, goal: targets.proteinG, color: "bg-emerald-500" },
              { label: "Carbo", val: totals.carbsG, goal: targets.carbsG, color: "bg-amber-500" },
              { label: "Gordura", val: totals.fatG, goal: targets.fatG, color: "bg-rose-400" },
            ].map((m) => {
              const p = Math.min(100, Math.round((m.val / Math.max(1, m.goal)) * 100));
              return (
                <div key={m.label} className="space-y-1">
                  <div className="flex justify-between text-[11px]">
                    <span className="text-[var(--muted)]">{m.label}</span>
                    <span className="font-semibold text-[var(--ink)]">{Math.round(m.val)}g</span>
                  </div>
                  <div className="h-1.5 overflow-hidden rounded-full bg-[var(--paper)]">
                    <div className={`h-full rounded-full ${m.color}`} style={{ width: `${p}%` }} />
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        <div className="card p-4 sm:p-5 flex flex-col justify-between gap-3">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Droplets className="h-4 w-4 text-sky-600" />
              <span className="text-xs font-semibold uppercase tracking-wider text-[var(--muted)]">Hidratação</span>
            </div>
            <span className="text-sm font-bold text-[var(--ink)]">
              {(waterMl / 1000).toFixed(2)} L{" "}
              <span className="font-normal text-[var(--muted)]">/ {(targets.waterMl / 1000).toFixed(1)} L</span>
            </span>
          </div>
          <div className="h-2.5 overflow-hidden rounded-full bg-[var(--paper)]">
            <div
              className="h-full rounded-full bg-gradient-to-r from-sky-500 to-cyan-400 transition-all duration-300"
              style={{ width: `${waterPct}%` }}
            />
          </div>
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              className="btn btn-sm border border-sky-200/80 bg-sky-50/75 text-sky-800 hover:bg-sky-100/80"
              onClick={() => addWater(250)}
            >
              <Plus className="h-3.5 w-3.5" />
              250 ml
            </button>
            <button
              type="button"
              className="btn btn-sm border border-sky-200/80 bg-sky-50/75 text-sky-800 hover:bg-sky-100/80"
              onClick={() => addWater(500)}
            >
              <Plus className="h-3.5 w-3.5" />
              500 ml
            </button>
          </div>
        </div>
      </div>

      {msg && (
        <div
          role="status"
          className="animate-fade-in flex items-center justify-between gap-2 rounded-2xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs font-semibold text-emerald-900"
        >
          <span>{msg}</span>
          <button type="button" onClick={() => setMsg("")} aria-label="Fechar aviso">
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      {/* Quick Add Card */}
      <div className="card p-4 sm:p-5 space-y-3.5">
        {/* Tactile 6-meal chip grid (no dropdown needed!) */}
        <div>
          <p className="mb-2 text-[11px] font-bold uppercase tracking-wider text-[var(--muted)]">
            Adicionar em
          </p>
          <div className="grid grid-cols-3 gap-1.5 sm:grid-cols-6">
            {MEAL_OPTIONS.map((m) => {
              const active = mealName === m.value;
              return (
                <button
                  key={m.value}
                  type="button"
                  onClick={() => {
                    vibrateLight(8);
                    setMealName(m.value);
                  }}
                  className={`min-h-[38px] rounded-xl px-2 py-1.5 text-xs font-semibold transition active:scale-95 ${
                    active
                      ? "bg-[var(--brand)] text-white shadow-xs"
                      : "bg-[var(--paper)] text-[var(--ink)] hover:bg-[color-mix(in_oklab,var(--brand)_10%,var(--paper))]"
                  }`}
                >
                  {m.short}
                </button>
              );
            })}
          </div>
        </div>

        {/* Camera & Barcode primary capture actions */}
        <div className="grid grid-cols-2 gap-2">
          <label className="btn btn-primary btn-sm cursor-pointer">
            <Camera className="h-4 w-4" />
            <span>{busy ? "Analisando…" : "Foto do prato (IA)"}</span>
            <input
              type="file"
              accept="image/*"
              capture="environment"
              className="hidden"
              disabled={busy}
              onChange={handlePlatePhoto}
            />
          </label>
          <button type="button" className="btn btn-ghost btn-sm" onClick={toggleScanner}>
            <ScanBarcode className="h-4 w-4" />
            <span>{scannerOpen ? "Fechar câmera" : "Código de barras"}</span>
          </button>
        </div>

        {scannerOpen && <div id="apnutri-barcode-reader" className="overflow-hidden rounded-2xl border bg-black" />}

        {/* Food search input */}
        <div className="relative">
          <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--muted)]" />
          <input
            className="input !pl-10"
            placeholder="Buscar alimento (arroz, ovo, banana, tapioca…)"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
          {query && (
            <button
              type="button"
              onClick={() => {
                setQuery("");
                setResults([]);
              }}
              className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded-full p-1 text-[var(--muted)]"
              aria-label="Limpar busca"
            >
              <X className="h-4 w-4" />
            </button>
          )}
        </div>

        {results.length > 0 && (
          <div className="divide-y divide-[color-mix(in_oklab,var(--ink)_7%,transparent)] overflow-hidden rounded-2xl border border-[color-mix(in_oklab,var(--ink)_10%,transparent)] bg-white">
            {results.map((f) => (
              <button
                key={f.id}
                type="button"
                onClick={() => logFood(f)}
                className="flex min-h-[52px] w-full items-center justify-between gap-3 px-3.5 py-2.5 text-left transition active:bg-[var(--paper)] hover:bg-[var(--paper)]/60"
              >
                <div className="min-w-0">
                  <p className="truncate text-sm font-medium text-[var(--ink)]">{f.name}</p>
                  <p className="text-xs text-[var(--muted)]">
                    {f.measures[0] ? `${f.measures[0].label} (${f.measures[0].grams}g)` : "100g"} ·{" "}
                    {Math.round(f.energyKcal)} kcal/100g
                  </p>
                </div>
                <span className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[color-mix(in_oklab,var(--brand)_12%,transparent)] text-[var(--brand)]">
                  <Plus className="h-4 w-4" />
                </span>
              </button>
            ))}
          </div>
        )}

        {/* Optional manual EAN toggle */}
        <div className="flex items-center justify-between">
          <button
            type="button"
            onClick={() => setShowEanInput((v) => !v)}
            className="text-xs font-medium text-[var(--muted)] underline hover:text-[var(--ink)]"
          >
            {showEanInput ? "Ocultar código EAN manual" : "Digitar código de barras (EAN) manualmente"}
          </button>
        </div>

        {showEanInput && (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              lookupBarcode(eanInput);
            }}
            className="flex gap-2"
          >
            <input
              className="input flex-1"
              inputMode="numeric"
              placeholder="Digite o código EAN (ex.: 7891000100103)"
              value={eanInput}
              onChange={(e) => setEanInput(e.target.value)}
            />
            <button type="submit" className="btn btn-primary btn-sm shrink-0" disabled={busy}>
              Buscar
            </button>
          </form>
        )}
      </div>

      {/* Logged Items Grouped by Meal */}
      <div className="space-y-3">
        <div className="flex items-center justify-between px-1">
          <h2 className="font-heading text-xl text-[var(--ink)]">Registros do dia</h2>
          <span className="text-xs font-medium text-[var(--muted)]">{entries.length} item(ns)</span>
        </div>

        {entries.length === 0 ? (
          <div className="card p-6 text-center text-sm text-[var(--muted)]">
            Nenhum alimento registrado nesta data. Use a busca, a foto do prato ou o código de barras acima.
          </div>
        ) : (
          Object.entries(groupedEntries).map(([meal, list]) => {
            const mealKcal = Math.round(list.reduce((s, e) => s + e.energyKcal, 0));
            return (
              <div key={meal} className="card overflow-hidden">
                <div className="flex items-center justify-between bg-[var(--paper)]/55 px-4 py-2.5 border-b border-[color-mix(in_oklab,var(--ink)_6%,transparent)]">
                  <span className="text-xs font-bold uppercase tracking-wider text-[var(--ink)]">{meal}</span>
                  <span className="text-xs font-semibold text-[var(--brand)]">{mealKcal} kcal</span>
                </div>
                <div className="divide-y divide-[color-mix(in_oklab,var(--ink)_6%,transparent)] px-4">
                  {list.map((e) => (
                    <div key={e.id} className="flex items-center justify-between gap-3 py-3">
                      <div className="flex min-w-0 items-center gap-3">
                        {e.photoPath && (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img src={e.photoPath} alt="" className="h-11 w-11 shrink-0 rounded-xl object-cover" />
                        )}
                        <div className="min-w-0">
                          <p className="truncate text-sm font-medium text-[var(--ink)]">
                            {e.food?.name || e.customLabel || "Alimento"}
                          </p>
                          <p className="text-xs text-[var(--muted)]">
                            {e.measure ? `${e.quantity}× ${e.measure.label}` : `${Math.round(e.grams)}g`} ·{" "}
                            <strong className="font-semibold text-[var(--ink)]">{Math.round(e.energyKcal)} kcal</strong>
                          </p>
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => removeEntry(e.id)}
                        className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-[var(--muted)] transition hover:bg-rose-50 hover:text-rose-700 active:scale-95"
                        aria-label="Remover registro"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            );
          })
        )}
      </div>
    </div>
  );
}
