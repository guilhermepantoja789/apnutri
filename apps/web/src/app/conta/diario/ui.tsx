"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import {
  Bell,
  Camera,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  ClipboardCheck,
  Droplets,
  Flame,
  HeartPulse,
  ImagePlus,
  Images,
  Layers,
  Lock,
  Pencil,
  Plus,
  ScanBarcode,
  Search,
  Sparkles,
  Trash2,
  X,
} from "lucide-react";
import { compressImageFile, vibrateLight } from "@/lib/device";
import { FoodThumbnail } from "@/components/food-thumbnail";
import { OptimizedImage } from "@/components/optimized-image";
import { ProgressRing } from "@/components/visual-rings";
import { ResponsiveDialog } from "@/components/ui/responsive-dialog";
import { getWeekdayFromIsoDate, selectActiveMealPlanForWeekday } from "@/lib/meal-plan-utils";
import {
  COMMON_DIARY_SYMPTOMS,
  FOOD_LOG_ADHERENCE_META,
  FOOD_LOG_ADHERENCE_VALUES,
  FOOD_LOG_MOOD_META,
  FOOD_LOG_MOOD_VALUES,
  HUNGER_LEVEL_LABELS,
  SATIETY_LEVEL_LABELS,
  type FoodLogAdherenceKey,
  type FoodLogMoodKey,
} from "@/lib/behavioral-diary";

interface DiaryEntry {
  id: string;
  mealName: string;
  foodId?: string | null;
  grams: number;
  quantity: number;
  energyKcal: number;
  proteinG: number;
  carbsG: number;
  fatG: number;
  fiberG?: number;
  source: string;
  confirmed?: boolean;
  customLabel?: string | null;
  photoPath?: string | null;
  notes?: string | null;
  hungerBefore?: number | null;
  satietyAfter?: number | null;
  mood?: FoodLogMoodKey | null;
  symptoms?: string[];
  adherence?: FoodLogAdherenceKey | null;
  food?: {
    id?: string;
    name: string;
    imagePath?: string | null;
    category?: string | null;
    source?: string;
    verified?: boolean;
  } | null;
  measure?: { label: string } | null;
}

interface SearchFood {
  id: string;
  name: string;
  source: string;
  category?: string | null;
  imagePath?: string | null;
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

const AI_DESCRIPTION_MAX_LEN = 500;

const AI_DESCRIPTION_HELPER_CHIPS = [
  { label: "+ Preparo", snippet: "Preparo: grelhado/assado na airfryer sem óleo" },
  { label: "+ Azeite / molho", snippet: "1 col. de chá de azeite / molho caseiro" },
  { label: "+ Recheio / receita", snippet: "Ingredientes da receita: " },
  { label: "+ Quantidades", snippet: "Porções aprox.: " },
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

interface AiQuotaInfo {
  limit: number;
  used: number;
  remaining: number;
  resetsAt: string;
  timezone?: string;
}

export interface DiaryPlanVariantTarget {
  id: string;
  label: string;
  weekdays: number[];
  displayOrder: number;
  kcal: number;
  proteinG: number;
  carbsG: number;
  fatG: number;
  waterMl: number;
}

export function PatientDiaryClient({
  targets,
  planVariants = [],
  defaultPlanId = null,
  hasAssignedMealPlan = false,
  initialAiQuota = null,
}: {
  targets: { kcal: number; proteinG: number; carbsG: number; fatG: number; waterMl: number };
  planVariants?: DiaryPlanVariantTarget[];
  defaultPlanId?: string | null;
  hasAssignedMealPlan?: boolean;
  initialAiQuota?: AiQuotaInfo | null;
}) {
  const [date, setDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [manualVariantByDate, setManualVariantByDate] = useState<Record<string, string>>({});
  const [entries, setEntries] = useState<DiaryEntry[]>([]);
  const [waterMl, setWaterMl] = useState(0);
  const [aiQuota, setAiQuota] = useState<AiQuotaInfo | null>(initialAiQuota);
  const [mealName, setMealName] = useState("Almoço");
  const [isRecall24h, setIsRecall24h] = useState(false);

  const [addSheetOpen, setAddSheetOpen] = useState(false);
  const [photoSheetOpen, setPhotoSheetOpen] = useState(false);
  const [selectedPhoto, setSelectedPhoto] = useState<File | null>(null);
  const [photoPreviewUrl, setPhotoPreviewUrl] = useState<string | null>(null);
  const [photoDescription, setPhotoDescription] = useState("");
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<SearchFood[]>([]);
  const [eanInput, setEanInput] = useState("");
  const [showEanInput, setShowEanInput] = useState(false);
  const [scannerOpen, setScannerOpen] = useState(false);
  const [msg, setMsg] = useState("");
  const [busy, setBusy] = useState(false);
  const [editingEntry, setEditingEntry] = useState<DiaryEntry | null>(null);
  const [editGrams, setEditGrams] = useState("100");
  const [editKcal, setEditKcal] = useState("0");
  const [editProtein, setEditProtein] = useState("0");
  const [editCarbs, setEditCarbs] = useState("0");
  const [editFat, setEditFat] = useState("0");
  const [editSwapQuery, setEditSwapQuery] = useState("");
  const [editSwapResults, setEditSwapResults] = useState<SearchFood[]>([]);
  const [editSaving, setEditSaving] = useState(false);

  // Optional behavioral signals for Add Food modal
  const [showBehavioralAdd, setShowBehavioralAdd] = useState(false);
  const [hungerBefore, setHungerBefore] = useState<number | null>(null);
  const [satietyAfter, setSatietyAfter] = useState<number | null>(null);
  const [mood, setMood] = useState<FoodLogMoodKey | null>(null);
  const [symptoms, setSymptoms] = useState<string[]>([]);
  const [adherence, setAdherence] = useState<FoodLogAdherenceKey | null>(null);

  // Optional behavioral signals for Edit Entry modal
  const [editHungerBefore, setEditHungerBefore] = useState<number | null>(null);
  const [editSatietyAfter, setEditSatietyAfter] = useState<number | null>(null);
  const [editMood, setEditMood] = useState<FoodLogMoodKey | null>(null);
  const [editSymptoms, setEditSymptoms] = useState<string[]>([]);
  const [editAdherence, setEditAdherence] = useState<FoodLogAdherenceKey | null>(null);
  const [deleteConfirm, setDeleteConfirm] = useState<{
    title: string;
    description: string;
    params: URLSearchParams;
    successMessage: string;
  } | null>(null);
  const [deletingGroup, setDeletingGroup] = useState(false);
  const scannerRef = useRef<{ stop: () => Promise<void> } | null>(null);
  const searchInputRef = useRef<HTMLInputElement>(null);
  const photoDescriptionRef = useRef<HTMLTextAreaElement>(null);

  const loadDay = useCallback(async () => {
    const res = await fetch(`/api/diary?date=${encodeURIComponent(date)}`);
    if (!res.ok) return;
    const data = await res.json();
    setEntries(data.entries || []);
    setWaterMl(data.waterMl || 0);
    if (data.aiQuota) setAiQuota(data.aiQuota);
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
    if (!addSheetOpen) return;
    setTimeout(() => searchInputRef.current?.focus(), 100);
  }, [addSheetOpen]);

  useEffect(() => {
    if (!selectedPhoto) {
      setPhotoPreviewUrl(null);
      return;
    }
    const url = URL.createObjectURL(selectedPhoto);
    setPhotoPreviewUrl(url);
    return () => {
      URL.revokeObjectURL(url);
    };
  }, [selectedPhoto]);

  useEffect(() => {
    if (query.trim().length < 2) {
      setResults([]);
      return;
    }
    const t = setTimeout(async () => {
      const res = await fetch(`/api/foods/search?q=${encodeURIComponent(query)}&limit=12`);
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

  function toggleSymptomInList(list: string[], symptom: string): string[] {
    return list.includes(symptom) ? list.filter((s) => s !== symptom) : [...list, symptom];
  }

  function resetAddBehavioral() {
    setHungerBefore(null);
    setSatietyAfter(null);
    setMood(null);
    setSymptoms([]);
    setAdherence(null);
    setShowBehavioralAdd(false);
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
        ...(hungerBefore != null ? { hungerBefore } : {}),
        ...(satietyAfter != null ? { satietyAfter } : {}),
        ...(mood ? { mood } : {}),
        ...(symptoms.length > 0 ? { symptoms } : {}),
        ...(adherence ? { adherence } : {}),
      }),
    });
    setQuery("");
    setResults([]);
    resetAddBehavioral();
    setAddSheetOpen(false);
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
        setAddSheetOpen(true);
      }
    }, 100);
  }

  function handleSelectPlateFile(e: React.ChangeEvent<HTMLInputElement>) {
    const raw = e.target.files?.[0];
    if (!raw) return;
    setSelectedPhoto(raw);
    e.target.value = "";
  }

  function appendDescriptionHelper(snippet: string) {
    vibrateLight(8);
    setPhotoDescription((prev) => {
      const trimmed = prev.trim();
      const next = trimmed ? `${trimmed}${trimmed.endsWith(".") || trimmed.endsWith(",") ? " " : "; "}${snippet}` : snippet;
      return next.slice(0, AI_DESCRIPTION_MAX_LEN);
    });
    setTimeout(() => photoDescriptionRef.current?.focus(), 20);
  }

  function closePhotoSheet() {
    if (busy) return;
    setPhotoSheetOpen(false);
  }

  async function handleAnalyzePlateSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!selectedPhoto) return;
    if (!hasAssignedMealPlan) {
      setMsg("A análise de fotos por IA está disponível apenas para pacientes com plano alimentar atribuído.");
      setPhotoSheetOpen(false);
      return;
    }
    setBusy(true);
    setMsg("Analisando foto do prato com IA…");
    try {
      const file = await compressImageFile(selectedPhoto);
      const fd = new FormData();
      fd.append("file", file);
      fd.append("mealName", mealName);
      fd.append("loggedAt", `${date}T12:00:00`);
      const trimmedDesc = photoDescription.trim();
      if (trimmedDesc) {
        fd.append("description", trimmedDesc);
      }
      const res = await fetch("/api/diary/analyze-photo", { method: "POST", body: fd });
      const data = await res.json();
      if (data.quota) {
        setAiQuota(data.quota);
      }
      if (!res.ok) {
        setMsg(data.error || "Erro ao analisar foto.");
      } else {
        vibrateLight([15, 30, 15]);
        setSelectedPhoto(null);
        setPhotoDescription("");
        setPhotoSheetOpen(false);
        setMsg(data.summaryNote || data.message || `${data.entries?.length || 0} item(ns) estimado(s) no diário!`);
        loadDay();
      }
    } finally {
      setBusy(false);
    }
  }

  useEffect(() => {
    if (editSwapQuery.trim().length < 2) {
      setEditSwapResults([]);
      return;
    }
    const t = setTimeout(async () => {
      const res = await fetch(`/api/foods/search?q=${encodeURIComponent(editSwapQuery)}&limit=6`);
      if (res.ok) {
        const d = await res.json();
        setEditSwapResults(d.items || []);
      }
    }, 180);
    return () => clearTimeout(t);
  }, [editSwapQuery]);

  function openEditEntry(entry: DiaryEntry) {
    vibrateLight(8);
    setEditingEntry(entry);
    setEditGrams(String(Math.round(entry.grams || 100)));
    setEditKcal(String(Math.round(entry.energyKcal || 0)));
    setEditProtein(String(Math.round((entry.proteinG || 0) * 10) / 10));
    setEditCarbs(String(Math.round((entry.carbsG || 0) * 10) / 10));
    setEditFat(String(Math.round((entry.fatG || 0) * 10) / 10));
    setEditHungerBefore(entry.hungerBefore ?? null);
    setEditSatietyAfter(entry.satietyAfter ?? null);
    setEditMood(entry.mood ?? null);
    setEditSymptoms(Array.isArray(entry.symptoms) ? entry.symptoms : []);
    setEditAdherence(entry.adherence ?? null);
    setEditSwapQuery("");
    setEditSwapResults([]);
  }

  async function saveEntryFeedback(e: React.FormEvent) {
    e.preventDefault();
    if (!editingEntry) return;
    setEditSaving(true);
    try {
      const nextGrams = Math.max(1, Number(editGrams) || editingEntry.grams || 100);
      const nextKcal = Math.max(0, Number(editKcal) || 0);
      const nextProt = Math.max(0, Number(editProtein) || 0);
      const nextCarb = Math.max(0, Number(editCarbs) || 0);
      const nextFat = Math.max(0, Number(editFat) || 0);
      const manualChanged =
        Math.round(nextKcal) !== Math.round(editingEntry.energyKcal) ||
        Math.round(nextProt * 10) !== Math.round(editingEntry.proteinG * 10) ||
        Math.round(nextCarb * 10) !== Math.round(editingEntry.carbsG * 10) ||
        Math.round(nextFat * 10) !== Math.round(editingEntry.fatG * 10);

      const res = await fetch("/api/diary", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          id: editingEntry.id,
          grams: nextGrams,
          ...(manualChanged
            ? { energyKcal: nextKcal, proteinG: nextProt, carbsG: nextCarb, fatG: nextFat }
            : {}),
          hungerBefore: editHungerBefore,
          satietyAfter: editSatietyAfter,
          mood: editMood,
          symptoms: editSymptoms,
          adherence: editAdherence,
          confirmed: true,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setMsg(data.error || "Não foi possível atualizar o registro.");
        return;
      }
      setEditingEntry(null);
      setMsg(
        data.feedback?.catalogRefined
          ? "Registro corrigido e aprendizado salvo para futuras análises!"
          : "Registro atualizado no diário.",
      );
      loadDay();
    } finally {
      setEditSaving(false);
    }
  }

  async function remapEntryFood(food: SearchFood) {
    if (!editingEntry) return;
    setEditSaving(true);
    try {
      const nextGrams = Math.max(1, Number(editGrams) || editingEntry.grams || 100);
      const res = await fetch("/api/diary", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          id: editingEntry.id,
          foodId: food.id,
          grams: nextGrams,
          confirmed: true,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setMsg(data.error || "Não foi possível vincular o alimento.");
        return;
      }
      setEditingEntry(null);
      setMsg(
        data.feedback?.aliasLearned
          ? `Vinculado a "${food.name}" — sinônimo aprendido automaticamente na base!`
          : `Registro atualizado para "${food.name}".`,
      );
      loadDay();
    } finally {
      setEditSaving(false);
    }
  }

  async function removeEntry(id: string) {
    vibrateLight(10);
    const snapshot = entries;
    setEntries((prev) => prev.filter((e) => e.id !== id));
    try {
      const res = await fetch(`/api/diary?id=${encodeURIComponent(id)}`, { method: "DELETE" });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        setEntries(snapshot);
        setMsg(data.error || "Não foi possível excluir o registro.");
        return;
      }
      setMsg("Registro excluído do diário.");
      loadDay();
    } catch {
      setEntries(snapshot);
      setMsg("Erro de conexão ao excluir o registro.");
    }
  }

  function requestDeletePlate(plate: { photoPath: string; mealName: string; labels: string[] }) {
    vibrateLight(10);
    const params = new URLSearchParams({ photoPath: plate.photoPath });
    setDeleteConfirm({
      title: "Excluir registro do prato?",
      description: `Todos os itens vinculados a esta foto em "${plate.mealName}" (${plate.labels.join(", ")}) serão removidos do seu diário.`,
      params,
      successMessage: `Prato de ${plate.mealName} excluído do diário.`,
    });
  }

  function requestDeleteMealGroup(meal: string, count: number) {
    vibrateLight(10);
    const params = new URLSearchParams({ mealName: meal, date });
    setDeleteConfirm({
      title: `Excluir toda a refeição "${meal}"?`,
      description: `Os ${count} item(ns) registrados em "${meal}" nesta data serão removidos do seu diário.`,
      params,
      successMessage: `Refeição "${meal}" removida do diário.`,
    });
  }

  async function confirmGroupDelete() {
    if (!deleteConfirm || deletingGroup) return;
    setDeletingGroup(true);
    try {
      const res = await fetch(`/api/diary?${deleteConfirm.params.toString()}`, { method: "DELETE" });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setMsg(data.error || "Não foi possível excluir o registro.");
        return;
      }
      setMsg(deleteConfirm.successMessage);
      setDeleteConfirm(null);
      loadDay();
    } finally {
      setDeletingGroup(false);
    }
  }

  const activeVariant = useMemo(() => {
    if (planVariants.length === 0) return null;
    const manualId = manualVariantByDate[date];
    if (manualId) {
      const found = planVariants.find((v) => v.id === manualId);
      if (found) return found;
    }
    const weekday = getWeekdayFromIsoDate(date);
    return (
      selectActiveMealPlanForWeekday(planVariants, weekday) ||
      planVariants.find((v) => v.id === defaultPlanId) ||
      planVariants[0]
    );
  }, [planVariants, manualVariantByDate, date, defaultPlanId]);

  const effectiveTargets = activeVariant
    ? {
        kcal: activeVariant.kcal,
        proteinG: activeVariant.proteinG,
        carbsG: activeVariant.carbsG,
        fatG: activeVariant.fatG,
        waterMl: activeVariant.waterMl,
      }
    : targets;

  const totals = entries.reduce(
    (acc, e) => ({
      kcal: acc.kcal + e.energyKcal,
      proteinG: acc.proteinG + e.proteinG,
      carbsG: acc.carbsG + e.carbsG,
      fatG: acc.fatG + e.fatG,
    }),
    { kcal: 0, proteinG: 0, carbsG: 0, fatG: 0 },
  );

  const kcalPct = Math.min(100, Math.round((totals.kcal / Math.max(1, effectiveTargets.kcal)) * 100));
  const waterPct = Math.min(100, Math.round((waterMl / Math.max(500, effectiveTargets.waterMl)) * 100));

  // Deduplicated real plate photos logged on this date for the visual gallery
  const dayPlateGallery = useMemo(() => {
    const byPhoto = new Map<
      string,
      { photoPath: string; mealName: string; totalKcal: number; labels: string[] }
    >();
    for (const e of entries) {
      if (!e.photoPath) continue;
      const existing = byPhoto.get(e.photoPath);
      const label = e.food?.name || e.customLabel || "Prato";
      if (existing) {
        existing.totalKcal += e.energyKcal;
        if (!existing.labels.includes(label)) existing.labels.push(label);
      } else {
        byPhoto.set(e.photoPath, {
          photoPath: e.photoPath,
          mealName: e.mealName || "Refeição",
          totalKcal: e.energyKcal,
          labels: [label],
        });
      }
    }
    return Array.from(byPhoto.values());
  }, [entries]);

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

        <div className="flex items-center gap-1.5">
          <Link href="/conta/dados#lembretes" className="btn btn-outline btn-sm" title="Configurar lembretes de água e suplementos">
            <Bell className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">Lembretes</span>
          </Link>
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
      </div>

      {/* Active Routine Variant Target Switcher (when patient has >1 active plan) */}
      {planVariants.length > 1 && (
        <div className="flex flex-wrap items-center gap-1.5 rounded-2xl border border-[color-mix(in_oklab,var(--ink)_8%,transparent)] bg-[var(--surface)] px-3 py-2">
          <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-[var(--muted)] mr-1">
            <Layers className="h-3.5 w-3.5 text-[var(--brand)]" />
            Meta do dia:
          </span>
          {planVariants.map((v) => {
            const selected = activeVariant?.id === v.id;
            return (
              <button
                key={v.id}
                type="button"
                onClick={() => {
                  vibrateLight(8);
                  setManualVariantByDate((prev) => ({ ...prev, [date]: v.id }));
                }}
                className={`rounded-full px-3 py-1 text-xs font-semibold transition ${
                  selected
                    ? "bg-[var(--brand)] text-white shadow-2xs"
                    : "bg-[var(--paper)] text-[var(--muted)] hover:text-[var(--ink)]"
                }`}
              >
                {v.label} ({v.kcal} kcal)
              </button>
            );
          })}
        </div>
      )}

      {/* Visual Energy Ring & Hydration Ring Bento */}
      <div className="grid gap-3 md:grid-cols-2">
        <div className="card space-y-3 p-4">
          <div className="flex items-center justify-between gap-3">
            <div className="min-w-0 space-y-0.5">
              <div className="flex items-center gap-1.5">
                <Flame className="h-4 w-4 text-[var(--brand)]" />
                <span className="text-xs font-semibold uppercase tracking-wider text-[var(--muted)]">Energia</span>
              </div>
              <p className="font-heading text-2xl leading-tight text-[var(--ink)] tabular-nums">
                {Math.round(totals.kcal)}{" "}
                <span className="font-body text-xs font-normal text-[var(--muted)]">
                  / {Math.round(effectiveTargets.kcal)} kcal
                </span>
              </p>
            </div>
            <ProgressRing
              valuePct={kcalPct}
              size={60}
              strokeWidth={6}
              color="var(--brand)"
              ariaLabel={`Energia em ${kcalPct}%`}
            >
              <span className="text-[11px] font-bold tabular-nums text-[var(--ink)]">{kcalPct}%</span>
            </ProgressRing>
          </div>

          <div className="grid grid-cols-3 gap-2.5">
            {[
              { label: "Prot.", val: totals.proteinG, goal: effectiveTargets.proteinG, color: "bg-emerald-500" },
              { label: "Carbo", val: totals.carbsG, goal: effectiveTargets.carbsG, color: "bg-amber-400" },
              { label: "Gord.", val: totals.fatG, goal: effectiveTargets.fatG, color: "bg-rose-400" },
            ].map((m) => {
              const p = Math.min(100, Math.round((m.val / Math.max(1, m.goal)) * 100));
              return (
                <div key={m.label} className="space-y-1">
                  <div className="flex justify-between text-[11px] tabular-nums">
                    <span className="text-[var(--muted)]">{m.label}</span>
                    <span className="font-semibold text-[var(--ink)]">{Math.round(m.val)}g</span>
                  </div>
                  <div className="h-1.5 overflow-hidden rounded-full bg-[var(--paper)]">
                    <div className={`h-full rounded-full transition-all duration-300 ${m.color}`} style={{ width: `${p}%` }} />
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        <div className="card flex flex-col justify-between gap-3 p-4">
          <div className="flex items-center justify-between gap-3">
            <div className="min-w-0 space-y-0.5">
              <div className="flex items-center gap-1.5">
                <Droplets className="h-4 w-4 text-sky-600" />
                <span className="text-xs font-semibold uppercase tracking-wider text-sky-800/80">Hidratação</span>
              </div>
              <p className="font-heading text-2xl leading-tight text-[var(--ink)] tabular-nums">
                {(waterMl / 1000).toFixed(2)} L{" "}
                <span className="font-body text-xs font-normal text-[var(--muted)]">
                  / {(effectiveTargets.waterMl / 1000).toFixed(1)} L
                </span>
              </p>
            </div>
            <ProgressRing
              valuePct={waterPct}
              size={60}
              strokeWidth={6}
              color={waterPct >= 100 ? "#059669" : "#0284c7"}
              trackColor="rgba(2, 132, 199, 0.14)"
              ariaLabel={`Hidratação em ${waterPct}%`}
            >
              <span className="text-[11px] font-bold tabular-nums text-[var(--ink)]">{waterPct}%</span>
            </ProgressRing>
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

      {/* Compact Quick-Action Bar */}
      <div className="grid grid-cols-3 gap-2">
        <button
          type="button"
          onClick={() => {
            vibrateLight(10);
            setAddSheetOpen(true);
          }}
          className="btn btn-primary btn-sm min-w-0 !px-2 sm:!px-3.5"
        >
          <Plus className="h-4 w-4 shrink-0" />
          <span className="truncate">Adicionar</span>
        </button>
        {hasAssignedMealPlan ? (
          <button
            type="button"
            disabled={busy}
            onClick={() => {
              vibrateLight(10);
              setPhotoSheetOpen(true);
            }}
            className={`btn btn-ghost btn-sm min-w-0 !px-2 sm:!px-3.5 ${
              aiQuota && aiQuota.remaining <= 0 ? "opacity-75" : ""
            }`}
            title={
              aiQuota
                ? `${aiQuota.remaining} de ${aiQuota.limit} análises de IA disponíveis hoje`
                : "Registrar refeição por Foto IA"
            }
          >
            <Camera className="h-4 w-4 shrink-0" />
            <span className="truncate">
              {busy
                ? "Lendo…"
                : aiQuota
                  ? `Foto IA (${aiQuota.remaining}/${aiQuota.limit})`
                  : "Foto IA"}
            </span>
          </button>
        ) : (
          <button
            type="button"
            className="btn btn-ghost btn-sm min-w-0 !px-2 opacity-65 sm:!px-3.5"
            aria-disabled="true"
            title="Disponível para pacientes com plano alimentar atribuído"
            onClick={() => {
              vibrateLight(8);
              setMsg("A análise de fotos por IA está disponível apenas para pacientes com plano alimentar atribuído.");
            }}
          >
            <Lock className="h-3.5 w-3.5 shrink-0" />
            <span className="truncate">Foto IA</span>
          </button>
        )}
        <button type="button" className="btn btn-outline btn-sm min-w-0 !px-2 sm:!px-3.5" onClick={toggleScanner}>
          <ScanBarcode className="h-4 w-4 shrink-0" />
          <span className="truncate">{scannerOpen ? "Fechar" : "Código"}</span>
        </button>
      </div>

      {scannerOpen && <div id="apnutri-barcode-reader" className="overflow-hidden rounded-2xl border bg-black" />}

      {msg && (
        <div
          role="status"
          className="animate-fade-in flex items-center justify-between gap-2 rounded-2xl border border-emerald-200 bg-emerald-50 px-3.5 py-3 text-xs font-semibold text-emerald-900 sm:px-4"
        >
          <span className="min-w-0 flex-1 break-words [overflow-wrap:anywhere] leading-relaxed">{msg}</span>
          <button type="button" onClick={() => setMsg("")} className="shrink-0" aria-label="Fechar aviso">
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      {/* Photographic Plate Gallery for the Selected Day */}
      {dayPlateGallery.length > 0 && (
        <section className="space-y-2.5">
          <div className="flex items-center justify-between px-1">
            <div className="flex items-center gap-1.5">
              <Images className="h-4 w-4 text-[var(--brand)]" />
              <h2 className="font-heading text-lg text-[var(--ink)]">Fotos dos pratos</h2>
            </div>
            <span className="text-xs font-medium text-[var(--muted)]">{dayPlateGallery.length} foto(s)</span>
          </div>

          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
            {dayPlateGallery.map((plate, idx) => (
              <div key={plate.photoPath} className="card overflow-hidden">
                <div className="relative aspect-[4/3] w-full">
                  <OptimizedImage
                    src={plate.photoPath}
                    alt={`${plate.mealName}: ${plate.labels.join(", ")}`}
                    width={400}
                    fit="cover"
                    priority={idx < 2}
                    zoomable
                    caption={`${plate.mealName} · ${plate.labels.join(", ")}${
                      plate.totalKcal > 0 ? ` (${Math.round(plate.totalKcal)} kcal)` : ""
                    }`}
                    className="h-full w-full"
                  />
                  <span className="glass-badge pointer-events-none absolute left-2 top-2 max-w-[75%] truncate rounded-full px-2.5 py-0.5 text-[10px] font-semibold">
                    {plate.mealName}
                  </span>
                  <button
                    type="button"
                    onClick={() => requestDeletePlate(plate)}
                    className="absolute right-2 top-2 inline-flex h-7 w-7 items-center justify-center rounded-full bg-black/60 text-white transition hover:bg-rose-600 active:scale-95"
                    aria-label={`Excluir prato de ${plate.mealName}`}
                    title="Excluir registro deste prato"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
                <div className="px-3 py-2">
                  <p className="truncate text-xs font-semibold text-[var(--ink)]">{plate.labels.join(", ")}</p>
                  {plate.totalKcal > 0 && (
                    <p className="text-[11px] font-medium tabular-nums text-[var(--brand)]">
                      {Math.round(plate.totalKcal)} kcal
                    </p>
                  )}
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Logged Items Immediately Visible Above the Fold */}
      <div className="space-y-3">
        <div className="flex items-center justify-between px-1">
          <h2 className="font-heading text-xl text-[var(--ink)]">Registros do dia</h2>
          <span className="text-xs font-medium text-[var(--muted)]">{entries.length} item(ns)</span>
        </div>

        {entries.length === 0 ? (
          <div className="card flex flex-col items-center justify-center gap-3 p-8 text-center">
            <p className="text-sm text-[var(--muted)]">
              {hasAssignedMealPlan ? (
                <>
                  Nenhum alimento registrado nesta data. Use <strong>Adicionar</strong>, <strong>Foto IA</strong> ou o{" "}
                  <strong>código de barras</strong> acima.
                </>
              ) : (
                <>
                  Nenhum alimento registrado nesta data. Use <strong>Adicionar</strong> ou o{" "}
                  <strong>código de barras</strong> acima.
                </>
              )}
            </p>
            <button type="button" className="btn btn-primary btn-sm" onClick={() => setAddSheetOpen(true)}>
              <Search className="h-3.5 w-3.5" />
              Buscar alimento
            </button>
          </div>
        ) : (
          Object.entries(groupedEntries).map(([meal, list]) => {
            const mealKcal = Math.round(list.reduce((s, e) => s + e.energyKcal, 0));
            const mealProt = Math.round(list.reduce((s, e) => s + e.proteinG, 0));
            const mealCarb = Math.round(list.reduce((s, e) => s + e.carbsG, 0));
            const mealFat = Math.round(list.reduce((s, e) => s + e.fatG, 0));
            return (
              <div key={meal} className="card overflow-hidden">
                <div className="flex items-center justify-between gap-2 border-b border-[color-mix(in_oklab,var(--ink)_6%,transparent)] bg-[var(--paper)]/55 px-3.5 py-2.5 sm:px-4">
                  <div className="min-w-0 flex-1">
                    <span className="break-words text-xs font-bold uppercase tracking-wider text-[var(--ink)]">{meal}</span>
                    <p className="text-[10px] tabular-nums text-[var(--muted)]">
                      P {mealProt}g · C {mealCarb}g · G {mealFat}g
                    </p>
                  </div>
                  <div className="flex shrink-0 items-center gap-1.5">
                    <span className="text-xs font-semibold tabular-nums text-[var(--brand)]">{mealKcal} kcal</span>
                    <button
                      type="button"
                      onClick={() => {
                        setMealName(meal);
                        setAddSheetOpen(true);
                      }}
                      className="inline-flex h-7 w-7 items-center justify-center rounded-full bg-white text-[var(--brand)] shadow-xs transition active:scale-95"
                      aria-label={`Adicionar em ${meal}`}
                      title={`Adicionar alimento em ${meal}`}
                    >
                      <Plus className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => requestDeleteMealGroup(meal, list.length)}
                      className="inline-flex h-7 w-7 items-center justify-center rounded-full bg-white text-[var(--muted)] shadow-xs transition hover:bg-rose-50 hover:text-rose-700 active:scale-95"
                      aria-label={`Excluir refeição ${meal}`}
                      title={`Excluir todos os itens de ${meal}`}
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
                <div className="divide-y divide-[color-mix(in_oklab,var(--ink)_6%,transparent)] px-3.5 sm:px-4">
                  {list.map((e) => (
                    <div key={e.id} className="flex items-center justify-between gap-3 py-3">
                      <div className="flex min-w-0 flex-1 items-center gap-3">
                        <FoodThumbnail
                          src={e.photoPath || e.food?.imagePath}
                          alt={e.food?.name || e.customLabel || "Alimento"}
                          category={e.food?.category}
                          size="md"
                          zoomable
                          caption={`${meal} · ${e.food?.name || e.customLabel || "Alimento"} (${Math.round(e.energyKcal)} kcal)`}
                        />
                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <p className="line-clamp-2 break-words text-sm font-semibold leading-snug text-[var(--ink)]">
                              {e.food?.name || e.customLabel || "Alimento"}
                            </p>
                            {(e.source === "AI_PHOTO" && !e.confirmed) ||
                            (e.food?.source === "AI_ESTIMATED" && e.food?.verified === false) ? (
                              <span className="inline-flex shrink-0 items-center rounded-full bg-amber-50 px-2 py-0.5 text-[10px] font-semibold text-amber-800 border border-amber-200/80">
                                Estimativa IA
                              </span>
                            ) : null}
                          </div>
                          <p className="mt-0.5 break-words text-xs text-[var(--muted)]">
                            {e.measure ? `${e.quantity}× ${e.measure.label}` : `${Math.round(e.grams)}g`} ·{" "}
                            <strong className="font-semibold text-[var(--ink)]">{Math.round(e.energyKcal)} kcal</strong>
                          </p>
                          {e.notes && (
                            <p className="mt-0.5 break-words [overflow-wrap:anywhere] text-[11px] leading-snug text-[var(--muted)]">
                              {e.notes}
                            </p>
                          )}
                          {(e.hungerBefore != null ||
                            e.satietyAfter != null ||
                            e.mood ||
                            e.adherence ||
                            (e.symptoms && e.symptoms.length > 0)) && (
                            <div className="mt-1.5 flex flex-wrap gap-1">
                              {e.adherence && FOOD_LOG_ADHERENCE_META[e.adherence] && (
                                <span
                                  className={`inline-flex items-center rounded-full border px-2 py-0.5 text-[10px] font-semibold ${FOOD_LOG_ADHERENCE_META[e.adherence].badgeClass}`}
                                >
                                  {FOOD_LOG_ADHERENCE_META[e.adherence].short}
                                </span>
                              )}
                              {e.mood && FOOD_LOG_MOOD_META[e.mood] && (
                                <span
                                  className={`inline-flex items-center gap-0.5 rounded-full border px-2 py-0.5 text-[10px] font-semibold ${FOOD_LOG_MOOD_META[e.mood].badgeClass}`}
                                >
                                  <span>{FOOD_LOG_MOOD_META[e.mood].emoji}</span>
                                  <span>{FOOD_LOG_MOOD_META[e.mood].label}</span>
                                </span>
                              )}
                              {e.hungerBefore != null && (
                                <span className="inline-flex items-center rounded-full bg-[var(--paper)] px-2 py-0.5 text-[10px] font-medium text-[var(--muted)]">
                                  Fome {e.hungerBefore}/5
                                </span>
                              )}
                              {e.satietyAfter != null && (
                                <span className="inline-flex items-center rounded-full bg-[var(--paper)] px-2 py-0.5 text-[10px] font-medium text-[var(--muted)]">
                                  Saciedade {e.satietyAfter}/5
                                </span>
                              )}
                              {e.symptoms?.map((sym) => (
                                <span
                                  key={sym}
                                  className="inline-flex items-center rounded-full border border-amber-200/80 bg-amber-50/70 px-2 py-0.5 text-[10px] font-medium text-amber-900"
                                >
                                  {sym}
                                </span>
                              ))}
                            </div>
                          )}
                        </div>
                      </div>
                      <div className="flex shrink-0 items-center gap-0.5">
                        <button
                          type="button"
                          onClick={() => openEditEntry(e)}
                          className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-[var(--muted)] transition hover:bg-[var(--paper)] hover:text-[var(--brand)] active:scale-95"
                          aria-label="Corrigir registro"
                          title="Ajustar porção, calorias ou trocar alimento"
                        >
                          <Pencil className="h-4 w-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => removeEntry(e.id)}
                          className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-[var(--muted)] transition hover:bg-rose-50 hover:text-rose-700 active:scale-95"
                          aria-label="Remover registro"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            );
          })
        )}
      </div>

      {/* Bottom Sheet / Modal: Quick Add Food */}
      <ResponsiveDialog
        open={addSheetOpen}
        onClose={() => setAddSheetOpen(false)}
        size="md"
        title="Registrar alimento"
        description={
          isRecall24h ? "Modo Recordatório 24h ativo." : "Escolha a refeição e pesquise na base nutricional."
        }
      >
        <div className="space-y-4">
          <div>
            <p className="mb-2 text-[11px] font-bold uppercase tracking-wider text-[var(--muted)]">Refeição</p>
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

          <div className="relative">
            <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--muted)]" />
            <input
              ref={searchInputRef}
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
                  className="flex min-h-[60px] w-full items-center justify-between gap-3 px-3.5 py-2.5 text-left transition active:bg-[var(--paper)] hover:bg-[var(--paper)]/60"
                >
                  <div className="flex min-w-0 flex-1 items-center gap-3">
                    <FoodThumbnail src={f.imagePath} alt={f.name} category={f.category} size="md" />
                    <div className="min-w-0 flex-1">
                      <p className="line-clamp-2 break-words text-sm font-semibold leading-snug text-[var(--ink)]">{f.name}</p>
                      <p className="mt-0.5 break-words text-xs text-[var(--muted)]">
                        {f.measures[0] ? `${f.measures[0].label} (${f.measures[0].grams}g)` : "100g"} ·{" "}
                        {Math.round(f.energyKcal)} kcal/100g
                      </p>
                    </div>
                  </div>
                  <span className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[color-mix(in_oklab,var(--brand)_12%,transparent)] text-[var(--brand)]">
                    <Plus className="h-4 w-4" />
                  </span>
                </button>
              ))}
            </div>
          )}

          {query.trim().length >= 2 && results.length === 0 && (
            <p className="py-3 text-center text-xs text-[var(--muted)]">Nenhum alimento encontrado para "{query}".</p>
          )}

          {/* Optional Behavioral Signals (Non-intrusive Collapsible Chips) */}
          <div className="rounded-2xl border border-[color-mix(in_oklab,var(--ink)_9%,transparent)] bg-[var(--paper)]/45 p-3">
            <button
              type="button"
              onClick={() => setShowBehavioralAdd((v) => !v)}
              className="flex w-full items-center justify-between gap-2 text-left text-xs font-semibold text-[var(--ink)]"
            >
              <span className="inline-flex items-center gap-1.5">
                <HeartPulse className="h-3.5 w-3.5 text-[var(--brand)]" />
                Como você se sentiu? (opcional)
                {(hungerBefore != null || satietyAfter != null || mood || adherence || symptoms.length > 0) && (
                  <span className="rounded-full bg-[var(--brand)] px-2 py-0.5 text-[10px] text-white">
                    Marcado
                  </span>
                )}
              </span>
              {showBehavioralAdd ? <ChevronUp className="h-4 w-4 text-[var(--muted)]" /> : <ChevronDown className="h-4 w-4 text-[var(--muted)]" />}
            </button>

            {showBehavioralAdd && (
              <div className="mt-3 space-y-3 border-t border-[color-mix(in_oklab,var(--ink)_7%,transparent)] pt-3">
                <div className="grid gap-3 sm:grid-cols-2">
                  <div>
                    <p className="mb-1.5 text-[10px] font-bold uppercase tracking-wider text-[var(--muted)]">
                      Fome antes {hungerBefore ? `· ${HUNGER_LEVEL_LABELS[hungerBefore]}` : ""}
                    </p>
                    <div className="flex gap-1">
                      {[1, 2, 3, 4, 5].map((n) => (
                        <button
                          key={n}
                          type="button"
                          onClick={() => setHungerBefore((prev) => (prev === n ? null : n))}
                          className={`flex-1 rounded-lg py-1.5 text-xs font-bold transition ${
                            hungerBefore === n
                              ? "bg-[var(--brand)] text-white"
                              : "bg-white text-[var(--ink)] border border-[color-mix(in_oklab,var(--ink)_10%,transparent)]"
                          }`}
                        >
                          {n}
                        </button>
                      ))}
                    </div>
                  </div>
                  <div>
                    <p className="mb-1.5 text-[10px] font-bold uppercase tracking-wider text-[var(--muted)]">
                      Saciedade depois {satietyAfter ? `· ${SATIETY_LEVEL_LABELS[satietyAfter]}` : ""}
                    </p>
                    <div className="flex gap-1">
                      {[1, 2, 3, 4, 5].map((n) => (
                        <button
                          key={n}
                          type="button"
                          onClick={() => setSatietyAfter((prev) => (prev === n ? null : n))}
                          className={`flex-1 rounded-lg py-1.5 text-xs font-bold transition ${
                            satietyAfter === n
                              ? "bg-[var(--brand)] text-white"
                              : "bg-white text-[var(--ink)] border border-[color-mix(in_oklab,var(--ink)_10%,transparent)]"
                          }`}
                        >
                          {n}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>

                <div>
                  <p className="mb-1.5 text-[10px] font-bold uppercase tracking-wider text-[var(--muted)]">Aderência</p>
                  <div className="flex flex-wrap gap-1.5">
                    {FOOD_LOG_ADHERENCE_VALUES.map((key) => {
                      const active = adherence === key;
                      return (
                        <button
                          key={key}
                          type="button"
                          onClick={() => setAdherence((prev) => (prev === key ? null : key))}
                          className={`rounded-full border px-2.5 py-1 text-[11px] font-semibold transition ${
                            active
                              ? "border-[var(--brand)] bg-[var(--brand)] text-white"
                              : "border-[color-mix(in_oklab,var(--ink)_10%,transparent)] bg-white text-[var(--ink)]"
                          }`}
                        >
                          {FOOD_LOG_ADHERENCE_META[key].label}
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div>
                  <p className="mb-1.5 text-[10px] font-bold uppercase tracking-wider text-[var(--muted)]">Humor / Estado</p>
                  <div className="flex flex-wrap gap-1.5">
                    {FOOD_LOG_MOOD_VALUES.map((key) => {
                      const active = mood === key;
                      const meta = FOOD_LOG_MOOD_META[key];
                      return (
                        <button
                          key={key}
                          type="button"
                          onClick={() => setMood((prev) => (prev === key ? null : key))}
                          className={`rounded-full border px-2.5 py-1 text-[11px] font-semibold transition ${
                            active
                              ? "border-[var(--brand)] bg-[var(--brand)] text-white"
                              : "border-[color-mix(in_oklab,var(--ink)_10%,transparent)] bg-white text-[var(--ink)]"
                          }`}
                        >
                          {meta.emoji} {meta.label}
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div>
                  <p className="mb-1.5 text-[10px] font-bold uppercase tracking-wider text-[var(--muted)]">Sintomas após comer</p>
                  <div className="flex flex-wrap gap-1.5">
                    {COMMON_DIARY_SYMPTOMS.map((sym) => {
                      const active = symptoms.includes(sym);
                      return (
                        <button
                          key={sym}
                          type="button"
                          onClick={() => setSymptoms((prev) => toggleSymptomInList(prev, sym))}
                          className={`rounded-full border px-2.5 py-1 text-[11px] font-medium transition ${
                            active
                              ? "border-amber-500 bg-amber-100 text-amber-950 font-semibold"
                              : "border-[color-mix(in_oklab,var(--ink)_10%,transparent)] bg-white text-[var(--ink)]"
                          }`}
                        >
                          {sym}
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>
            )}
          </div>

          <div className="border-t border-[color-mix(in_oklab,var(--ink)_7%,transparent)] pt-3">
            <button
              type="button"
              onClick={() => setShowEanInput((v) => !v)}
              className="text-xs font-medium text-[var(--muted)] underline hover:text-[var(--ink)]"
            >
              {showEanInput ? "Ocultar código EAN manual" : "Digitar código de barras (EAN) manualmente"}
            </button>

            {showEanInput && (
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  lookupBarcode(eanInput);
                }}
                className="mt-2.5 flex gap-2"
              >
                <input
                  className="input min-w-0 flex-1"
                  inputMode="numeric"
                  placeholder="Ex.: 7891000100103"
                  value={eanInput}
                  onChange={(e) => setEanInput(e.target.value)}
                />
                <button type="submit" className="btn btn-primary btn-sm shrink-0" disabled={busy}>
                  Buscar
                </button>
              </form>
            )}
          </div>
        </div>
      </ResponsiveDialog>

      {/* Bottom Sheet / Modal: AI Plate Photo with Meal/Recipe Description Helper */}
      <ResponsiveDialog
        open={photoSheetOpen}
        onClose={closePhotoSheet}
        size="md"
        title="Registrar refeição por Foto IA"
        description="Envie a foto do prato e, se quiser, descreva a receita ou quantidades para aumentar a precisão da IA."
      >
        <form onSubmit={handleAnalyzePlateSubmit} className="space-y-4">
          {aiQuota && (
            <div
              className={`rounded-xl border px-3 py-2.5 text-xs ${
                aiQuota.remaining > 0
                  ? "border-[color-mix(in_oklab,var(--brand)_22%,transparent)] bg-[color-mix(in_oklab,var(--brand)_6%,var(--surface))] text-[var(--ink)]"
                  : "border-amber-200 bg-amber-50 text-amber-950"
              }`}
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-semibold">
                  {aiQuota.remaining > 0
                    ? `Uso diário de IA: ${aiQuota.remaining} de ${aiQuota.limit} análise(s) restante(s) hoje`
                    : aiQuota.limit <= 0
                      ? "Análise de fotos por IA temporariamente desativada pela clínica"
                      : `Limite diário atingido (${aiQuota.used}/${aiQuota.limit} hoje)`}
                </span>
                <span className="text-[11px] tabular-nums opacity-80">Renova amanhã</span>
              </div>
              {aiQuota.remaining <= 0 && (
                <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
                  <p className="text-[11px] leading-relaxed">
                    Você ainda pode registrar sua refeição normalmente buscando o alimento ou lendo o código de barras.
                  </p>
                  <button
                    type="button"
                    className="btn btn-outline btn-sm shrink-0 bg-white"
                    onClick={() => {
                      setPhotoSheetOpen(false);
                      setAddSheetOpen(true);
                    }}
                  >
                    <Search className="h-3.5 w-3.5" />
                    Buscar alimento
                  </button>
                </div>
              )}
            </div>
          )}
          <div>
            <p className="mb-2 text-[11px] font-bold uppercase tracking-wider text-[var(--muted)]">Refeição</p>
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

          <div className="space-y-2">
            <p className="text-[11px] font-bold uppercase tracking-wider text-[var(--muted)]">Foto do prato</p>
            {photoPreviewUrl ? (
              <div className="overflow-hidden rounded-2xl border border-[color-mix(in_oklab,var(--ink)_10%,transparent)] bg-[var(--paper)]">
                <div className="relative aspect-[4/3] w-full">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={photoPreviewUrl}
                    alt="Pré-visualização da refeição selecionada"
                    className="h-full w-full object-cover"
                  />
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => setSelectedPhoto(null)}
                    className="absolute right-2.5 top-2.5 inline-flex h-8 w-8 items-center justify-center rounded-full bg-black/65 text-white transition hover:bg-black/80"
                    aria-label="Remover foto selecionada"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>
                <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 text-xs">
                  <span className="min-w-0 flex-1 truncate text-[var(--muted)]">
                    {selectedPhoto?.name || "Foto selecionada"}
                  </span>
                  <label className="cursor-pointer font-semibold text-[var(--brand)] hover:underline">
                    Trocar foto
                    <input
                      type="file"
                      accept="image/*"
                      className="hidden"
                      disabled={busy}
                      onChange={handleSelectPlateFile}
                    />
                  </label>
                </div>
              </div>
            ) : (
              <div className="grid grid-cols-2 gap-2">
                <label className="flex min-h-[84px] cursor-pointer flex-col items-center justify-center gap-1.5 rounded-2xl border border-dashed border-[color-mix(in_oklab,var(--brand)_35%,transparent)] bg-[color-mix(in_oklab,var(--brand)_5%,var(--paper))] p-3 text-center transition hover:bg-[color-mix(in_oklab,var(--brand)_9%,var(--paper))]">
                  <Camera className="h-5 w-5 text-[var(--brand)]" />
                  <span className="text-xs font-semibold text-[var(--ink)]">Tirar foto</span>
                  <input
                    type="file"
                    accept="image/*"
                    capture="environment"
                    className="hidden"
                    disabled={busy}
                    onChange={handleSelectPlateFile}
                  />
                </label>
                <label className="flex min-h-[84px] cursor-pointer flex-col items-center justify-center gap-1.5 rounded-2xl border border-dashed border-[color-mix(in_oklab,var(--ink)_18%,transparent)] bg-[var(--paper)]/70 p-3 text-center transition hover:bg-[var(--paper)]">
                  <ImagePlus className="h-5 w-5 text-[var(--brand)]" />
                  <span className="text-xs font-semibold text-[var(--ink)]">Galeria</span>
                  <input
                    type="file"
                    accept="image/*"
                    className="hidden"
                    disabled={busy}
                    onChange={handleSelectPlateFile}
                  />
                </label>
              </div>
            )}
          </div>

          {/* Meal / Recipe Description Helper */}
          <div className="space-y-2">
            <div className="flex items-center justify-between gap-2">
              <label
                htmlFor="ai-plate-description"
                className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-[var(--ink)]"
              >
                <Sparkles className="h-3.5 w-3.5 text-[var(--brand)]" />
                Descrição da refeição ou receita (opcional)
              </label>
              <span className="text-[11px] tabular-nums text-[var(--muted)]">
                {photoDescription.length}/{AI_DESCRIPTION_MAX_LEN}
              </span>
            </div>

            <textarea
              id="ai-plate-description"
              ref={photoDescriptionRef}
              rows={3}
              maxLength={AI_DESCRIPTION_MAX_LEN}
              disabled={busy}
              value={photoDescription}
              onChange={(e) => setPhotoDescription(e.target.value.slice(0, AI_DESCRIPTION_MAX_LEN))}
              className="input min-h-[84px] resize-y leading-relaxed"
              placeholder="Ex.: 2 ovos mexidos no azeite (1 col. chá), 120g de frango desfiado com molho de tomate caseiro, 1 scoop de whey com banana…"
            />

            <div className="rounded-xl border border-[color-mix(in_oklab,var(--brand)_18%,transparent)] bg-[color-mix(in_oklab,var(--brand)_5%,var(--surface))] p-2.5 space-y-2">
              <p className="text-[11px] leading-relaxed text-[var(--muted)] break-words">
                <strong className="text-[var(--ink)]">Dica para maior precisão:</strong> informe ingredientes escondidos
                (azeite, molhos, recheios, whey, leite), modo de preparo ou quantidades aproximadas que a foto não mostra
                bem.
              </p>
              <div className="flex flex-wrap gap-1.5">
                {AI_DESCRIPTION_HELPER_CHIPS.map((chip) => (
                  <button
                    key={chip.label}
                    type="button"
                    disabled={busy}
                    onClick={() => appendDescriptionHelper(chip.snippet)}
                    className="rounded-full border border-[color-mix(in_oklab,var(--brand)_25%,transparent)] bg-white px-2.5 py-1 text-[11px] font-medium text-[var(--brand)] transition hover:bg-[color-mix(in_oklab,var(--brand)_8%,white)] active:scale-95"
                  >
                    {chip.label}
                  </button>
                ))}
              </div>
            </div>
          </div>

          <div className="flex items-center justify-end gap-2 border-t border-[color-mix(in_oklab,var(--ink)_7%,transparent)] pt-3">
            <button type="button" className="btn btn-ghost btn-sm" disabled={busy} onClick={closePhotoSheet}>
              Cancelar
            </button>
            <button
              type="submit"
              className="btn btn-primary btn-sm"
              disabled={!selectedPhoto || busy || Boolean(aiQuota && aiQuota.remaining <= 0)}
            >
              <Sparkles className="h-3.5 w-3.5" />
              {busy ? "Analisando prato…" : "Analisar com IA"}
            </button>
          </div>
        </form>
      </ResponsiveDialog>

      {/* Modal: Correct / Confirm Entry (User Feedback Loop for Evolutionary DB) */}
      <ResponsiveDialog
        open={Boolean(editingEntry)}
        onClose={() => !editSaving && setEditingEntry(null)}
        size="md"
        title="Ajustar registro"
        description={
          editingEntry
            ? `Revise a porção, calorias ou vincule "${editingEntry.food?.name || editingEntry.customLabel || "Alimento"}" a um item da base TACO/IBGE.`
            : undefined
        }
      >
        {editingEntry && (
          <form onSubmit={saveEntryFeedback} className="space-y-4">
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
              <div>
                <label className="mb-1 block text-[11px] font-bold uppercase tracking-wider text-[var(--muted)]">
                  Porção (g)
                </label>
                <input
                  type="number"
                  min={1}
                  max={3000}
                  step="1"
                  className="input"
                  value={editGrams}
                  onChange={(e) => setEditGrams(e.target.value)}
                />
              </div>
              <div>
                <label className="mb-1 block text-[11px] font-bold uppercase tracking-wider text-[var(--muted)]">
                  Calorias (kcal)
                </label>
                <input
                  type="number"
                  min={0}
                  max={5000}
                  step="1"
                  className="input"
                  value={editKcal}
                  onChange={(e) => setEditKcal(e.target.value)}
                />
              </div>
              <div>
                <label className="mb-1 block text-[11px] font-bold uppercase tracking-wider text-[var(--muted)]">
                  Proteína (g)
                </label>
                <input
                  type="number"
                  min={0}
                  max={500}
                  step="0.5"
                  className="input"
                  value={editProtein}
                  onChange={(e) => setEditProtein(e.target.value)}
                />
              </div>
              <div>
                <label className="mb-1 block text-[11px] font-bold uppercase tracking-wider text-[var(--muted)]">
                  Carbo (g)
                </label>
                <input
                  type="number"
                  min={0}
                  max={500}
                  step="0.5"
                  className="input"
                  value={editCarbs}
                  onChange={(e) => setEditCarbs(e.target.value)}
                />
              </div>
              <div>
                <label className="mb-1 block text-[11px] font-bold uppercase tracking-wider text-[var(--muted)]">
                  Gordura (g)
                </label>
                <input
                  type="number"
                  min={0}
                  max={500}
                  step="0.5"
                  className="input"
                  value={editFat}
                  onChange={(e) => setEditFat(e.target.value)}
                />
              </div>
            </div>

            {/* Behavioral fields on edit */}
            <div className="space-y-3 border-t border-[color-mix(in_oklab,var(--ink)_7%,transparent)] pt-3">
              <p className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-[var(--muted)]">
                <HeartPulse className="h-3.5 w-3.5 text-[var(--brand)]" />
                Sinais comportamentais (opcional)
              </p>
              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <p className="mb-1 text-[10px] font-semibold text-[var(--muted)]">Fome antes (1–5)</p>
                  <div className="flex gap-1">
                    {[1, 2, 3, 4, 5].map((n) => (
                      <button
                        key={n}
                        type="button"
                        onClick={() => setEditHungerBefore((prev) => (prev === n ? null : n))}
                        className={`flex-1 rounded-lg py-1 text-xs font-bold transition ${
                          editHungerBefore === n
                            ? "bg-[var(--brand)] text-white"
                            : "bg-[var(--paper)] text-[var(--ink)]"
                        }`}
                      >
                        {n}
                      </button>
                    ))}
                  </div>
                </div>
                <div>
                  <p className="mb-1 text-[10px] font-semibold text-[var(--muted)]">Saciedade depois (1–5)</p>
                  <div className="flex gap-1">
                    {[1, 2, 3, 4, 5].map((n) => (
                      <button
                        key={n}
                        type="button"
                        onClick={() => setEditSatietyAfter((prev) => (prev === n ? null : n))}
                        className={`flex-1 rounded-lg py-1 text-xs font-bold transition ${
                          editSatietyAfter === n
                            ? "bg-[var(--brand)] text-white"
                            : "bg-[var(--paper)] text-[var(--ink)]"
                        }`}
                      >
                        {n}
                      </button>
                    ))}
                  </div>
                </div>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {FOOD_LOG_ADHERENCE_VALUES.map((key) => (
                  <button
                    key={key}
                    type="button"
                    onClick={() => setEditAdherence((prev) => (prev === key ? null : key))}
                    className={`rounded-full border px-2.5 py-1 text-[11px] font-semibold transition ${
                      editAdherence === key
                        ? "border-[var(--brand)] bg-[var(--brand)] text-white"
                        : "border-[color-mix(in_oklab,var(--ink)_10%,transparent)] bg-white text-[var(--ink)]"
                    }`}
                  >
                    {FOOD_LOG_ADHERENCE_META[key].label}
                  </button>
                ))}
              </div>
              <div className="flex flex-wrap gap-1.5">
                {FOOD_LOG_MOOD_VALUES.map((key) => (
                  <button
                    key={key}
                    type="button"
                    onClick={() => setEditMood((prev) => (prev === key ? null : key))}
                    className={`rounded-full border px-2.5 py-1 text-[11px] font-semibold transition ${
                      editMood === key
                        ? "border-[var(--brand)] bg-[var(--brand)] text-white"
                        : "border-[color-mix(in_oklab,var(--ink)_10%,transparent)] bg-white text-[var(--ink)]"
                    }`}
                  >
                    {FOOD_LOG_MOOD_META[key].emoji} {FOOD_LOG_MOOD_META[key].label}
                  </button>
                ))}
              </div>
              <div className="flex flex-wrap gap-1.5">
                {COMMON_DIARY_SYMPTOMS.map((sym) => (
                  <button
                    key={sym}
                    type="button"
                    onClick={() => setEditSymptoms((prev) => toggleSymptomInList(prev, sym))}
                    className={`rounded-full border px-2.5 py-1 text-[11px] font-medium transition ${
                      editSymptoms.includes(sym)
                        ? "border-amber-500 bg-amber-100 text-amber-950 font-semibold"
                        : "border-[color-mix(in_oklab,var(--ink)_10%,transparent)] bg-white text-[var(--ink)]"
                    }`}
                  >
                    {sym}
                  </button>
                ))}
              </div>
            </div>

            <div className="space-y-2 border-t border-[color-mix(in_oklab,var(--ink)_7%,transparent)] pt-3">
              <label className="block text-[11px] font-bold uppercase tracking-wider text-[var(--muted)]">
                Ou trocar pelo alimento exato da base (melhora futuras análises IA)
              </label>
              <div className="relative">
                <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--muted)]" />
                <input
                  className="input !pl-10"
                  placeholder="Buscar alimento oficial para substituir…"
                  value={editSwapQuery}
                  onChange={(e) => setEditSwapQuery(e.target.value)}
                />
              </div>
              {editSwapResults.length > 0 && (
                <div className="divide-y divide-[color-mix(in_oklab,var(--ink)_7%,transparent)] overflow-hidden rounded-xl border border-[color-mix(in_oklab,var(--ink)_10%,transparent)] bg-white">
                  {editSwapResults.map((f) => (
                    <button
                      key={f.id}
                      type="button"
                      disabled={editSaving}
                      onClick={() => remapEntryFood(f)}
                      className="flex w-full items-center justify-between gap-2 px-3 py-2 text-left text-xs transition hover:bg-[var(--paper)]"
                    >
                      <span className="min-w-0 flex-1 truncate font-semibold text-[var(--ink)]">{f.name}</span>
                      <span className="shrink-0 tabular-nums text-[var(--muted)]">
                        {Math.round(f.energyKcal)} kcal/100g
                      </span>
                    </button>
                  ))}
                </div>
              )}
            </div>

            <div className="flex items-center justify-end gap-2 border-t border-[color-mix(in_oklab,var(--ink)_7%,transparent)] pt-3">
              <button
                type="button"
                className="btn btn-ghost btn-sm"
                disabled={editSaving}
                onClick={() => setEditingEntry(null)}
              >
                Cancelar
              </button>
              <button type="submit" className="btn btn-primary btn-sm" disabled={editSaving}>
                {editSaving ? "Salvando…" : "Confirmar ajuste"}
              </button>
            </div>
          </form>
        )}
      </ResponsiveDialog>

      {/* Modal: Confirm Plate / Meal Deletion (APN-17) */}
      <ResponsiveDialog
        open={Boolean(deleteConfirm)}
        onClose={() => !deletingGroup && setDeleteConfirm(null)}
        size="sm"
        title={deleteConfirm?.title || "Excluir registro"}
        description={deleteConfirm?.description}
      >
        <div className="flex items-center justify-end gap-2 pt-2">
          <button
            type="button"
            className="btn btn-ghost btn-sm"
            disabled={deletingGroup}
            onClick={() => setDeleteConfirm(null)}
          >
            Cancelar
          </button>
          <button
            type="button"
            className="btn btn-sm bg-rose-600 text-white hover:bg-rose-700"
            disabled={deletingGroup}
            onClick={confirmGroupDelete}
          >
            <Trash2 className="h-3.5 w-3.5" />
            {deletingGroup ? "Excluindo…" : "Excluir registro"}
          </button>
        </div>
      </ResponsiveDialog>
    </div>
  );
}
