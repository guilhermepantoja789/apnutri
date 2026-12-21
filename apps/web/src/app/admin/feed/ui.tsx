"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import {
  Archive,
  ArchiveRestore,
  Bookmark,
  Calculator,
  Camera,
  Check,
  ChefHat,
  Clock,
  Flame,
  Heart,
  ImagePlus,
  Loader2,
  MessageSquare,
  Newspaper,
  Pencil,
  Pin,
  PinOff,
  Plus,
  Search,
  Sparkles,
  Trash2,
  UtensilsCrossed,
  X,
} from "lucide-react";
import { nutrientsForGrams } from "@apnutri/nutrition";
import { EmptyState, PageHeader, StatusBadge } from "@/components/admin/ui";
import { FormField } from "@/components/admin/form-controls";
import { ResponsiveDialog } from "@/components/ui/responsive-dialog";
import { OptimizedImage } from "@/components/optimized-image";
import { FoodThumbnail } from "@/components/food-thumbnail";
import { FoodCollageStrip, MacroSplitBar } from "@/components/visual-rings";
import { FEED_KIND_LABELS } from "@/lib/admin-labels";
import {
  buildDailyRecommendationMenu,
  computeNutritionFromIngredients,
  DISH_TAG_PRESETS,
  MEAL_SLOT_MAP,
  MEAL_SLOTS,
  type MealSlotKey,
} from "@/lib/dish-feed";
import { toggleFeedCommentHidden } from "@/app/admin/actions";

export interface AdminIngredientMeasure {
  id: string;
  label: string;
  grams: number;
  isDefault?: boolean;
}

export interface AdminSerializedIngredient {
  id?: string;
  foodId: string | null;
  measureId: string | null;
  label: string;
  measureLabel: string | null;
  quantity: number;
  grams: number;
  energyKcal: number;
  proteinG: number;
  carbsG: number;
  fatG: number;
  fiberG: number;
  sodiumMg: number | null;
  sugarG: number | null;
  saturatedFatG: number | null;
  foodImagePath?: string | null;
  foodCategory?: string | null;
  per100g?: {
    energyKcal: number;
    proteinG: number;
    carbsG: number;
    fatG: number;
    fiberG: number;
    sodiumMg: number | null;
    sugarG: number | null;
    saturatedFatG: number | null;
  } | null;
  measures?: AdminIngredientMeasure[];
}

export interface AdminSerializedFeedPost {
  id: string;
  title: string;
  bodyMd: string;
  kind: "DISH" | "TIP" | "RECIPE" | "VIDEO" | "NOTICE" | string;
  mealSlot: MealSlotKey | null;
  coverPath: string | null;
  videoUrl: string | null;
  pinned: boolean;
  published: boolean;
  archived: boolean;
  portionLabel: string | null;
  servings: number;
  prepTimeMin: number | null;
  totalGrams: number | null;
  energyKcal: number | null;
  proteinG: number | null;
  carbsG: number | null;
  fatG: number | null;
  fiberG: number | null;
  sodiumMg: number | null;
  sugarG: number | null;
  saturatedFatG: number | null;
  tags: string[];
  authorName: string | null;
  createdAt: string;
  createdAtLabel: string;
  reactionsCount: number;
  bookmarksCount: number;
  ingredients: AdminSerializedIngredient[];
  comments: Array<{ id: string; authorName: string; body: string; hidden: boolean }>;
}

interface SearchFoodResult {
  id: string;
  name: string;
  category: string;
  imagePath?: string | null;
  energyKcal: number;
  proteinG: number;
  carbsG: number;
  fatG: number;
  fiberG: number;
  sodiumMg?: number | null;
  sugarG?: number | null;
  saturatedFatG?: number | null;
  measures?: AdminIngredientMeasure[];
}

interface ComposerState {
  id: string | null;
  kind: "DISH" | "TIP" | "RECIPE" | "VIDEO" | "NOTICE";
  mealSlot: MealSlotKey;
  title: string;
  bodyMd: string;
  coverPath: string | null;
  videoUrl: string;
  statusMode: "active" | "archived" | "draft";
  pinned: boolean;
  portionLabel: string;
  servings: string;
  prepTimeMin: string;
  totalGrams: string;
  energyKcal: string;
  proteinG: string;
  carbsG: string;
  fatG: string;
  fiberG: string;
  sodiumMg: string;
  sugarG: string;
  saturatedFatG: string;
  tags: string[];
  ingredients: AdminSerializedIngredient[];
}

function emptyComposer(kind: ComposerState["kind"] = "DISH", defaultSlot: MealSlotKey = "LUNCH"): ComposerState {
  return {
    id: null,
    kind,
    mealSlot: defaultSlot,
    title: "",
    bodyMd: "",
    coverPath: null,
    videoUrl: "",
    statusMode: "active",
    pinned: false,
    portionLabel: "",
    servings: "1",
    prepTimeMin: "",
    totalGrams: "",
    energyKcal: "",
    proteinG: "",
    carbsG: "",
    fatG: "",
    fiberG: "",
    sodiumMg: "",
    sugarG: "",
    saturatedFatG: "",
    tags: [],
    ingredients: [],
  };
}

function composerFromPost(post: AdminSerializedFeedPost): ComposerState {
  const statusMode: ComposerState["statusMode"] = !post.published
    ? "draft"
    : post.archived
      ? "archived"
      : "active";
  return {
    id: post.id,
    kind: (["DISH", "TIP", "RECIPE", "VIDEO", "NOTICE"].includes(post.kind)
      ? post.kind
      : "TIP") as ComposerState["kind"],
    mealSlot: post.mealSlot ?? "LUNCH",
    title: post.title,
    bodyMd: post.bodyMd,
    coverPath: post.coverPath,
    videoUrl: post.videoUrl || "",
    statusMode,
    pinned: post.pinned,
    portionLabel: post.portionLabel || "",
    servings: String(post.servings || 1),
    prepTimeMin: post.prepTimeMin !== null ? String(post.prepTimeMin) : "",
    totalGrams: post.totalGrams !== null ? String(post.totalGrams) : "",
    energyKcal: post.energyKcal !== null ? String(post.energyKcal) : "",
    proteinG: post.proteinG !== null ? String(post.proteinG) : "",
    carbsG: post.carbsG !== null ? String(post.carbsG) : "",
    fatG: post.fatG !== null ? String(post.fatG) : "",
    fiberG: post.fiberG !== null ? String(post.fiberG) : "",
    sodiumMg: post.sodiumMg !== null ? String(post.sodiumMg) : "",
    sugarG: post.sugarG !== null ? String(post.sugarG) : "",
    saturatedFatG: post.saturatedFatG !== null ? String(post.saturatedFatG) : "",
    tags: [...(post.tags || [])],
    ingredients: post.ingredients.map((i) => ({ ...i })),
  };
}

function parseOptionalNumber(raw: string): number | null {
  const trimmed = raw.trim().replace(",", ".");
  if (!trimmed) return null;
  const n = Number(trimmed);
  return Number.isFinite(n) ? n : null;
}

export function AdminFeedStudio({
  initialPosts,
  todayDateKey,
}: {
  initialPosts: AdminSerializedFeedPost[];
  todayDateKey: string;
}) {
  const router = useRouter();
  const [posts, setPosts] = useState<AdminSerializedFeedPost[]>(initialPosts);
  const [kindTab, setKindTab] = useState<"DISH" | "GENERAL" | "ALL">("DISH");
  const [statusFilter, setStatusFilter] = useState<"ALL" | "ACTIVE" | "ARCHIVED" | "DRAFT">("ALL");
  const [slotFilter, setSlotFilter] = useState<MealSlotKey | "ALL">("ALL");
  const [searchTerm, setSearchTerm] = useState("");
  const [showDailyPreview, setShowDailyPreview] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{ tone: "ok" | "err"; text: string } | null>(null);

  // Composer dialog state
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [form, setForm] = useState<ComposerState>(() => emptyComposer("DISH"));
  const [saving, setSaving] = useState(false);
  const [uploadingPhoto, setUploadingPhoto] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [customTagInput, setCustomTagInput] = useState("");

  // Ingredient food search state
  const [foodQuery, setFoodQuery] = useState("");
  const [foodResults, setFoodResults] = useState<SearchFoodResult[]>([]);
  const [searchingFoods, setSearchingFoods] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    setPosts(initialPosts);
  }, [initialPosts]);

  // Debounced TACO/IBGE food search
  useEffect(() => {
    const q = foodQuery.trim();
    if (!drawerOpen || q.length < 2) {
      setFoodResults([]);
      setSearchingFoods(false);
      return;
    }
    const controller = new AbortController();
    const timer = setTimeout(async () => {
      setSearchingFoods(true);
      try {
        const res = await fetch(`/api/foods/search?q=${encodeURIComponent(q)}&limit=8`, {
          signal: controller.signal,
        });
        if (res.ok) {
          const data = (await res.json()) as { items?: SearchFoodResult[] };
          setFoodResults(data.items || []);
        }
      } catch {
        // Ignore aborts
      } finally {
        setSearchingFoods(false);
      }
    }, 240);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [foodQuery, drawerOpen]);

  const stats = useMemo(() => {
    const dishes = posts.filter((p) => p.kind === "DISH");
    const activeDishes = dishes.filter((p) => p.published && !p.archived);
    const archivedDishes = dishes.filter((p) => p.archived);
    const generalPosts = posts.filter((p) => p.kind !== "DISH");
    const slotCounts: Record<MealSlotKey, number> = {
      BREAKFAST: 0,
      MORNING_SNACK: 0,
      LUNCH: 0,
      AFTERNOON_SNACK: 0,
      DINNER: 0,
      SUPPER: 0,
    };
    for (const dish of activeDishes) {
      if (dish.mealSlot && dish.mealSlot in slotCounts) {
        slotCounts[dish.mealSlot] += 1;
      }
    }
    return {
      totalDishes: dishes.length,
      activeDishes: activeDishes.length,
      archivedDishes: archivedDishes.length,
      generalPosts: generalPosts.length,
      slotCounts,
    };
  }, [posts]);

  const dailyMenu = useMemo(() => buildDailyRecommendationMenu(posts, todayDateKey), [posts, todayDateKey]);

  const filteredPosts = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return posts.filter((p) => {
      if (kindTab === "DISH" && p.kind !== "DISH") return false;
      if (kindTab === "GENERAL" && p.kind === "DISH") return false;
      if (statusFilter === "ACTIVE" && (!p.published || p.archived)) return false;
      if (statusFilter === "ARCHIVED" && !p.archived) return false;
      if (statusFilter === "DRAFT" && p.published) return false;
      if (slotFilter !== "ALL" && p.mealSlot !== slotFilter) return false;
      if (q) {
        const hay = [
          p.title,
          p.bodyMd,
          p.portionLabel || "",
          ...(p.tags || []),
          ...p.ingredients.map((i) => i.label),
        ]
          .join(" ")
          .toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [posts, kindTab, statusFilter, slotFilter, searchTerm]);

  function openNewComposer(kind: ComposerState["kind"] = "DISH", slot?: MealSlotKey) {
    setForm(emptyComposer(kind, slot ?? (slotFilter !== "ALL" ? slotFilter : "LUNCH")));
    setFormError(null);
    setFoodQuery("");
    setFoodResults([]);
    setCustomTagInput("");
    setDrawerOpen(true);
  }

  function openEditComposer(post: AdminSerializedFeedPost) {
    setForm(composerFromPost(post));
    setFormError(null);
    setFoodQuery("");
    setFoodResults([]);
    setCustomTagInput("");
    setDrawerOpen(true);
  }

  function applyComputedNutrition(nextIngredients: AdminSerializedIngredient[], servingsStr: string) {
    if (nextIngredients.length === 0) return {};
    const servingsNum = Math.max(1, Number.parseInt(servingsStr || "1", 10) || 1);
    const calc = computeNutritionFromIngredients(nextIngredients, servingsNum);
    return {
      totalGrams: String(calc.totalGrams),
      energyKcal: String(calc.energyKcal),
      proteinG: String(calc.proteinG),
      carbsG: String(calc.carbsG),
      fatG: String(calc.fatG),
      fiberG: String(calc.fiberG),
      sodiumMg: calc.sodiumMg !== null ? String(calc.sodiumMg) : "",
      sugarG: calc.sugarG !== null ? String(calc.sugarG) : "",
      saturatedFatG: calc.saturatedFatG !== null ? String(calc.saturatedFatG) : "",
    };
  }

  function handleAddFoodIngredient(food: SearchFoodResult) {
    const defaultMeasure = food.measures?.find((m) => m.isDefault) || food.measures?.[0] || null;
    const grams = defaultMeasure ? defaultMeasure.grams : 100;
    const calc = nutrientsForGrams(food, grams);
    const factor = grams / 100;

    const newIng: AdminSerializedIngredient = {
      foodId: food.id,
      measureId: defaultMeasure?.id ?? null,
      label: food.name,
      measureLabel: defaultMeasure?.label ?? "100g",
      quantity: 1,
      grams,
      energyKcal: calc.energyKcal,
      proteinG: calc.proteinG,
      carbsG: calc.carbsG,
      fatG: calc.fatG,
      fiberG: calc.fiberG,
      sodiumMg: food.sodiumMg != null ? Math.round(food.sodiumMg * factor) : null,
      sugarG: food.sugarG != null ? Math.round(food.sugarG * factor * 10) / 10 : null,
      saturatedFatG: food.saturatedFatG != null ? Math.round(food.saturatedFatG * factor * 10) / 10 : null,
      foodImagePath: food.imagePath ?? null,
      foodCategory: food.category ?? null,
      per100g: {
        energyKcal: food.energyKcal,
        proteinG: food.proteinG,
        carbsG: food.carbsG,
        fatG: food.fatG,
        fiberG: food.fiberG,
        sodiumMg: food.sodiumMg ?? null,
        sugarG: food.sugarG ?? null,
        saturatedFatG: food.saturatedFatG ?? null,
      },
      measures: food.measures ?? [],
    };

    setForm((prev) => {
      const nextIngredients = [...prev.ingredients, newIng];
      return {
        ...prev,
        ingredients: nextIngredients,
        ...applyComputedNutrition(nextIngredients, prev.servings),
      };
    });
    setFoodQuery("");
    setFoodResults([]);
  }

  function handleUpdateIngredientGrams(idx: number, nextGramsRaw: number, measureId?: string | null, measureLabel?: string | null, quantity?: number) {
    const nextGrams = Math.max(1, Math.min(10000, Number.isFinite(nextGramsRaw) ? nextGramsRaw : 100));
    setForm((prev) => {
      const nextIngredients = prev.ingredients.map((ing, i) => {
        if (i !== idx) return ing;
        const nextQty = quantity ?? ing.quantity;
        const nextMeasureId = measureId !== undefined ? measureId : ing.measureId;
        const nextMeasureLabel = measureLabel !== undefined ? measureLabel : ing.measureLabel;
        if (ing.per100g) {
          const factor = nextGrams / 100;
          const calc = nutrientsForGrams(
            { id: ing.foodId || ing.label, name: ing.label, ...ing.per100g },
            nextGrams,
          );
          return {
            ...ing,
            grams: Math.round(nextGrams * 10) / 10,
            quantity: nextQty,
            measureId: nextMeasureId,
            measureLabel: nextMeasureLabel,
            energyKcal: calc.energyKcal,
            proteinG: calc.proteinG,
            carbsG: calc.carbsG,
            fatG: calc.fatG,
            fiberG: calc.fiberG,
            sodiumMg: ing.per100g.sodiumMg != null ? Math.round(ing.per100g.sodiumMg * factor) : null,
            sugarG: ing.per100g.sugarG != null ? Math.round(ing.per100g.sugarG * factor * 10) / 10 : null,
            saturatedFatG: ing.per100g.saturatedFatG != null ? Math.round(ing.per100g.saturatedFatG * factor * 10) / 10 : null,
          };
        }
        const ratio = ing.grams > 0 ? nextGrams / ing.grams : 1;
        return {
          ...ing,
          grams: Math.round(nextGrams * 10) / 10,
          quantity: nextQty,
          measureId: nextMeasureId,
          measureLabel: nextMeasureLabel,
          energyKcal: Math.round(ing.energyKcal * ratio * 10) / 10,
          proteinG: Math.round(ing.proteinG * ratio * 10) / 10,
          carbsG: Math.round(ing.carbsG * ratio * 10) / 10,
          fatG: Math.round(ing.fatG * ratio * 10) / 10,
          fiberG: Math.round(ing.fiberG * ratio * 10) / 10,
          sodiumMg: ing.sodiumMg != null ? Math.round(ing.sodiumMg * ratio) : null,
          sugarG: ing.sugarG != null ? Math.round(ing.sugarG * ratio * 10) / 10 : null,
          saturatedFatG: ing.saturatedFatG != null ? Math.round(ing.saturatedFatG * ratio * 10) / 10 : null,
        };
      });
      return {
        ...prev,
        ingredients: nextIngredients,
        ...applyComputedNutrition(nextIngredients, prev.servings),
      };
    });
  }

  function handleRemoveIngredient(idx: number) {
    setForm((prev) => {
      const nextIngredients = prev.ingredients.filter((_, i) => i !== idx);
      return {
        ...prev,
        ingredients: nextIngredients,
        ...(nextIngredients.length > 0 ? applyComputedNutrition(nextIngredients, prev.servings) : {}),
      };
    });
  }

  async function handlePhotoUpload(file: File | null) {
    if (!file) return;
    setUploadingPhoto(true);
    setFormError(null);
    try {
      const fd = new FormData();
      fd.append("file", file);
      const res = await fetch("/api/admin/feed/upload", { method: "POST", body: fd });
      const data = (await res.json()) as { coverPath?: string; error?: string };
      if (!res.ok || !data.coverPath) {
        throw new Error(data.error || "Falha ao enviar a foto.");
      }
      setForm((prev) => ({ ...prev, coverPath: data.coverPath || null }));
    } catch (err) {
      setFormError(err instanceof Error ? err.message : "Erro ao enviar foto.");
    } finally {
      setUploadingPhoto(false);
      if (fileInputRef.current) fileInputRef.current.value = "";
    }
  }

  function toggleTag(tag: string) {
    setForm((prev) => {
      const exists = prev.tags.includes(tag);
      return {
        ...prev,
        tags: exists ? prev.tags.filter((t) => t !== tag) : [...prev.tags, tag].slice(0, 12),
      };
    });
  }

  function addCustomTag() {
    const clean = customTagInput.trim().slice(0, 40);
    if (!clean) return;
    if (!form.tags.includes(clean)) {
      setForm((prev) => ({ ...prev, tags: [...prev.tags, clean].slice(0, 12) }));
    }
    setCustomTagInput("");
  }

  async function handleSubmitComposer(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setFormError(null);

    const payload = {
      title: form.title.trim(),
      bodyMd: form.bodyMd.trim(),
      kind: form.kind,
      mealSlot: form.kind === "DISH" ? form.mealSlot : null,
      coverPath: form.coverPath,
      videoUrl: form.videoUrl.trim() || null,
      pinned: form.pinned,
      published: form.statusMode !== "draft",
      archived: form.statusMode === "archived",
      portionLabel: form.portionLabel.trim() || null,
      servings: form.servings ? Number.parseInt(form.servings, 10) || 1 : 1,
      prepTimeMin: form.prepTimeMin ? Number.parseInt(form.prepTimeMin, 10) || null : null,
      totalGrams: parseOptionalNumber(form.totalGrams),
      energyKcal: parseOptionalNumber(form.energyKcal),
      proteinG: parseOptionalNumber(form.proteinG),
      carbsG: parseOptionalNumber(form.carbsG),
      fatG: parseOptionalNumber(form.fatG),
      fiberG: parseOptionalNumber(form.fiberG),
      sodiumMg: parseOptionalNumber(form.sodiumMg),
      sugarG: parseOptionalNumber(form.sugarG),
      saturatedFatG: parseOptionalNumber(form.saturatedFatG),
      tags: form.tags,
      ingredients: form.ingredients.map((i) => ({
        foodId: i.foodId,
        measureId: i.measureId,
        label: i.label,
        measureLabel: i.measureLabel,
        quantity: i.quantity,
        grams: i.grams,
        energyKcal: i.energyKcal,
        proteinG: i.proteinG,
        carbsG: i.carbsG,
        fatG: i.fatG,
        fiberG: i.fiberG,
        sodiumMg: i.sodiumMg,
        sugarG: i.sugarG,
        saturatedFatG: i.saturatedFatG,
      })),
    };

    try {
      const url = form.id ? `/api/admin/feed/${form.id}` : "/api/admin/feed";
      const method = form.id ? "PUT" : "POST";
      const res = await fetch(url, {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = (await res.json()) as { error?: string };
      if (!res.ok) {
        throw new Error(data.error || "Não foi possível salvar.");
      }

      setDrawerOpen(false);
      setFeedback({
        tone: "ok",
        text: form.id
          ? "Publicação atualizada com sucesso."
          : form.kind === "DISH"
            ? "Prato salvo no acervo de recomendações!"
            : "Publicação criada no feed!",
      });
      router.refresh();
    } catch (err) {
      setFormError(err instanceof Error ? err.message : "Erro ao salvar publicação.");
    } finally {
      setSaving(false);
    }
  }

  async function handleQuickPatch(postId: string, patch: { archived?: boolean; published?: boolean; pinned?: boolean }, successMsg: string) {
    setBusyId(postId);
    setFeedback(null);
    try {
      const res = await fetch(`/api/admin/feed/${postId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(patch),
      });
      if (!res.ok) throw new Error("Falha ao atualizar status.");
      setPosts((prev) => prev.map((p) => (p.id === postId ? { ...p, ...patch } : p)));
      setFeedback({ tone: "ok", text: successMsg });
      router.refresh();
    } catch (err) {
      setFeedback({ tone: "err", text: err instanceof Error ? err.message : "Erro ao atualizar." });
    } finally {
      setBusyId(null);
    }
  }

  async function handleDelete(postId: string) {
    setBusyId(postId);
    setFeedback(null);
    try {
      const res = await fetch(`/api/admin/feed/${postId}`, { method: "DELETE" });
      if (!res.ok) throw new Error("Não foi possível excluir.");
      setPosts((prev) => prev.filter((p) => p.id !== postId));
      setConfirmDeleteId(null);
      setFeedback({ tone: "ok", text: "Item removido permanentemente do acervo." });
      router.refresh();
    } catch (err) {
      setFeedback({ tone: "err", text: err instanceof Error ? err.message : "Erro ao excluir." });
    } finally {
      setBusyId(null);
    }
  }

  const previewProtein = parseOptionalNumber(form.proteinG) ?? 0;
  const previewCarbs = parseOptionalNumber(form.carbsG) ?? 0;
  const previewFat = parseOptionalNumber(form.fatG) ?? 0;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Feed & Acervo de Pratos"
        description="Gerencie o acervo de pratos com foto e ficha nutricional completa que alimenta automaticamente o cardápio diário de recomendações dos pacientes."
        breadcrumbs={[{ label: "Painel", href: "/admin" }, { label: "Feed & Cardápio" }]}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => openNewComposer("TIP")}
              className="btn btn-outline btn-sm"
            >
              <Newspaper className="h-4 w-4" />
              Dica / Aviso
            </button>
            <button
              type="button"
              onClick={() => openNewComposer("DISH")}
              className="btn btn-primary btn-sm"
            >
              <Plus className="h-4 w-4" />
              Novo prato no acervo
            </button>
          </div>
        }
      />

      {feedback && (
        <div
          className={`flex items-center justify-between gap-3 rounded-2xl border px-4 py-3 text-sm font-medium ${
            feedback.tone === "ok"
              ? "border-emerald-200 bg-emerald-50 text-emerald-900"
              : "border-rose-200 bg-rose-50 text-rose-900"
          }`}
        >
          <span>{feedback.text}</span>
          <button type="button" onClick={() => setFeedback(null)} className="opacity-70 hover:opacity-100">
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      {/* Archive KPI + Meal Slot Coverage */}
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <div className="card p-4">
          <p className="text-[11px] font-bold uppercase tracking-wider text-[var(--muted)]">Acervo de pratos</p>
          <p className="mt-1 font-heading text-3xl text-[var(--ink)] tabular-nums">{stats.totalDishes}</p>
          <p className="mt-0.5 text-xs text-[var(--muted)]">
            {stats.activeDishes} ativo(s) no cardápio · {stats.archivedDishes} arquivado(s)
          </p>
        </div>
        <div className="card p-4">
          <p className="text-[11px] font-bold uppercase tracking-wider text-[var(--muted)]">Refeições cobertas</p>
          <p className="mt-1 font-heading text-3xl text-[var(--brand)] tabular-nums">
            {MEAL_SLOTS.filter((s) => stats.slotCounts[s.id] > 0).length}
            <span className="font-body text-base text-[var(--muted)]"> / {MEAL_SLOTS.length}</span>
          </p>
          <p className="mt-0.5 text-xs text-[var(--muted)]">Turnos com recomendação diária ativa</p>
        </div>
        <div className="card p-4">
          <p className="text-[11px] font-bold uppercase tracking-wider text-[var(--muted)]">Publicações gerais</p>
          <p className="mt-1 font-heading text-3xl text-[var(--ink)] tabular-nums">{stats.generalPosts}</p>
          <p className="mt-0.5 text-xs text-[var(--muted)]">Dicas, receitas, vídeos e avisos</p>
        </div>
        <div className="card flex flex-col justify-between p-4">
          <div>
            <p className="text-[11px] font-bold uppercase tracking-wider text-[var(--muted)]">Rotação diária</p>
            <p className="mt-1 text-sm font-semibold text-[var(--ink)]">Cardápio de {todayDateKey.split("-").reverse().join("/")}</p>
          </div>
          <button
            type="button"
            onClick={() => setShowDailyPreview((v) => !v)}
            className="mt-2 inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--brand)] hover:underline"
          >
            <Sparkles className="h-3.5 w-3.5" />
            {showDailyPreview ? "Ocultar prévia de hoje" : "Ver prévia do cardápio de hoje"}
          </button>
        </div>
      </div>

      {/* Daily Menu Preview Strip */}
      {showDailyPreview && (
        <section className="card space-y-3.5 p-4 sm:p-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="font-heading text-xl text-[var(--ink)]">Prévia do Cardápio Diário dos Pacientes</h2>
              <p className="text-xs text-[var(--muted)]">
                O sistema seleciona automaticamente 1 recomendação de destaque por refeição a partir do acervo ativo (pratos fixados têm prioridade).
              </p>
            </div>
          </div>

          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {dailyMenu.map(({ slot, meta, featured, totalActive }) => (
              <div
                key={slot}
                className="flex items-center gap-3 rounded-2xl border border-[color-mix(in_oklab,var(--ink)_8%,transparent)] bg-[var(--paper)]/55 p-3"
              >
                {featured?.coverPath ? (
                  <div className="h-16 w-16 shrink-0 overflow-hidden rounded-xl bg-[var(--surface)]">
                    <OptimizedImage
                      src={featured.coverPath}
                      alt={featured.title}
                      width={200}
                      fit="cover"
                      className="h-full w-full"
                    />
                  </div>
                ) : (
                  <div
                    className={`flex h-16 w-16 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br ${meta.gradientClass} text-[var(--ink)]/70`}
                  >
                    <UtensilsCrossed className="h-5 w-5" />
                  </div>
                )}

                <div className="min-w-0 flex-1">
                  <div className="flex items-center justify-between gap-1">
                    <span className="text-[11px] font-bold uppercase tracking-wide text-[var(--brand)]">
                      {meta.shortLabel}
                    </span>
                    <span className="text-[10px] text-[var(--muted)] tabular-nums">
                      {totalActive} no acervo
                    </span>
                  </div>
                  {featured ? (
                    <>
                      <p className="truncate text-sm font-semibold text-[var(--ink)]">{featured.title}</p>
                      <div className="mt-0.5 flex flex-wrap items-center gap-2 text-[11px] text-[var(--muted)] tabular-nums">
                        {featured.energyKcal != null && <span>{Math.round(featured.energyKcal)} kcal</span>}
                        {featured.proteinG != null && <span>P {featured.proteinG}g</span>}
                        {featured.pinned && (
                          <span className="inline-flex items-center gap-0.5 font-semibold text-amber-700">
                            <Pin className="h-2.5 w-2.5" /> Fixado
                          </span>
                        )}
                      </div>
                    </>
                  ) : (
                    <button
                      type="button"
                      onClick={() => openNewComposer("DISH", slot)}
                      className="mt-1 inline-flex items-center gap-1 text-xs font-semibold text-[var(--brand)] hover:underline"
                    >
                      <Plus className="h-3.5 w-3.5" />
                      Adicionar prato para {meta.shortLabel.toLowerCase()}
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Filter & Search Bar */}
      <div className="card space-y-3 p-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-1.5">
            {(
              [
                { id: "DISH", label: `Acervo de Pratos (${stats.totalDishes})` },
                { id: "GENERAL", label: `Dicas & Avisos (${stats.generalPosts})` },
                { id: "ALL", label: `Tudo (${posts.length})` },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => {
                  setKindTab(tab.id);
                  if (tab.id === "GENERAL") setSlotFilter("ALL");
                }}
                className={`rounded-full px-3.5 py-1.5 text-xs font-semibold transition ${
                  kindTab === tab.id
                    ? "bg-[var(--brand)] text-white shadow-xs"
                    : "bg-[var(--paper)] text-[var(--ink)] hover:bg-[color-mix(in_oklab,var(--brand)_10%,transparent)]"
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <div className="relative min-w-[220px] flex-1 sm:max-w-xs">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--muted)]" />
            <input
              type="search"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder="Buscar prato, ingrediente ou tag…"
              className="input !min-h-[38px] !rounded-full !pl-9 !text-xs"
            />
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 border-t border-[color-mix(in_oklab,var(--ink)_7%,transparent)] pt-3">
          <div className="flex flex-wrap items-center gap-1.5">
            {(
              [
                { id: "ALL", label: "Todos status" },
                { id: "ACTIVE", label: "Ativos no cardápio" },
                { id: "ARCHIVED", label: "Arquivados" },
                { id: "DRAFT", label: "Rascunhos" },
              ] as const
            ).map((st) => (
              <button
                key={st.id}
                type="button"
                onClick={() => setStatusFilter(st.id)}
                className={`rounded-full border px-2.5 py-1 text-[11px] font-semibold transition ${
                  statusFilter === st.id
                    ? "border-[var(--brand)] bg-[color-mix(in_oklab,var(--brand)_12%,transparent)] text-[var(--brand)]"
                    : "border-[color-mix(in_oklab,var(--ink)_10%,transparent)] bg-white text-[var(--muted)] hover:text-[var(--ink)]"
                }`}
              >
                {st.label}
              </button>
            ))}
          </div>

          {kindTab !== "GENERAL" && (
            <div className="flex flex-wrap items-center gap-1.5 sm:ml-auto">
              <button
                type="button"
                onClick={() => setSlotFilter("ALL")}
                className={`rounded-full px-2.5 py-1 text-[11px] font-semibold transition ${
                  slotFilter === "ALL"
                    ? "bg-[var(--ink)] text-white"
                    : "bg-[var(--paper)] text-[var(--muted)] hover:text-[var(--ink)]"
                }`}
              >
                Todas refeições
              </button>
              {MEAL_SLOTS.map((slot) => (
                <button
                  key={slot.id}
                  type="button"
                  onClick={() => setSlotFilter(slot.id)}
                  className={`rounded-full px-2.5 py-1 text-[11px] font-semibold transition ${
                    slotFilter === slot.id
                      ? "bg-[var(--ink)] text-white"
                      : "bg-[var(--paper)] text-[var(--muted)] hover:text-[var(--ink)]"
                  }`}
                >
                  {slot.shortLabel} ({stats.slotCounts[slot.id]})
                </button>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Posts List */}
      {filteredPosts.length === 0 ? (
        <EmptyState
          icon={<ChefHat className="h-6 w-6" />}
          title={
            posts.length === 0
              ? "Seu acervo de pratos está vazio"
              : "Nenhum item encontrado neste filtro"
          }
          description={
            posts.length === 0
              ? "Cadastre pratos com foto e ficha nutricional completa para alimentar o cardápio diário dos pacientes."
              : "Tente limpar os filtros ou adicione um novo prato para esta refeição."
          }
          action={
            <button
              type="button"
              onClick={() => openNewComposer(kindTab === "GENERAL" ? "TIP" : "DISH")}
              className="btn btn-primary btn-sm"
            >
              <Plus className="h-4 w-4" />
              {kindTab === "GENERAL" ? "Nova dica / aviso" : "Cadastrar prato no acervo"}
            </button>
          }
        />
      ) : (
        <div className="space-y-4">
          {filteredPosts.map((p) => {
            const slotMeta = p.mealSlot ? MEAL_SLOT_MAP[p.mealSlot] : null;
            const isDish = p.kind === "DISH";
            const isBusy = busyId === p.id;
            const hasNutrition =
              p.energyKcal != null || p.proteinG != null || p.carbsG != null || p.fatG != null;

            return (
              <article
                key={p.id}
                className={`card overflow-hidden transition ${p.archived ? "opacity-80" : ""}`}
              >
                <div className="flex flex-col sm:flex-row">
                  {/* Cover Thumbnail */}
                  <div className="relative h-48 w-full shrink-0 bg-[var(--paper)] sm:h-auto sm:w-52">
                    {p.coverPath ? (
                      <OptimizedImage
                        src={p.coverPath}
                        alt={p.title}
                        width={400}
                        fit="cover"
                        zoomable
                        caption={p.title}
                        className="h-full w-full"
                      />
                    ) : (
                      <div
                        className={`flex h-full w-full flex-col items-center justify-center gap-2 bg-gradient-to-br p-4 text-center ${
                          slotMeta?.gradientClass || "from-emerald-500/10 to-amber-500/10"
                        }`}
                      >
                        {p.ingredients.some((i) => i.foodImagePath) ? (
                          <FoodCollageStrip
                            items={p.ingredients.map((i, idx) => ({
                              id: i.id || `${idx}`,
                              name: i.label,
                              imagePath: i.foodImagePath,
                              category: i.foodCategory,
                            }))}
                            max={4}
                            size="sm"
                          />
                        ) : (
                          <UtensilsCrossed className="h-7 w-7 text-[var(--muted)]/60" />
                        )}
                        <span className="text-[11px] font-medium text-[var(--muted)]">Sem foto de capa</span>
                      </div>
                    )}

                    {isDish && p.energyKcal != null && (
                      <span className="glass-badge pointer-events-none absolute bottom-2.5 left-2.5 inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-bold tabular-nums">
                        <Flame className="h-3.5 w-3.5 text-amber-300" />
                        {Math.round(p.energyKcal)} kcal
                      </span>
                    )}
                  </div>

                  {/* Body & Actions */}
                  <div className="flex min-w-0 flex-1 flex-col justify-between gap-3 p-4 sm:p-5">
                    <div className="space-y-2.5">
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <StatusBadge tone={isDish ? "success" : "info"}>
                            {FEED_KIND_LABELS[p.kind] || p.kind}
                          </StatusBadge>
                          {slotMeta && (
                            <span
                              className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${slotMeta.accentPillClass}`}
                            >
                              {slotMeta.label}
                            </span>
                          )}
                          {!p.published ? (
                            <StatusBadge tone="neutral">Rascunho</StatusBadge>
                          ) : p.archived ? (
                            <StatusBadge tone="warning">Arquivado</StatusBadge>
                          ) : (
                            <StatusBadge tone="success">Ativo no cardápio</StatusBadge>
                          )}
                          {p.pinned && <StatusBadge tone="warning">Destaque fixado</StatusBadge>}
                        </div>

                        <span className="text-[11px] text-[var(--muted)]">
                          {p.createdAtLabel}
                        </span>
                      </div>

                      <div>
                        <h3 className="font-heading text-2xl leading-snug text-[var(--ink)]">{p.title}</h3>
                        <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-[var(--muted)]">
                          {p.portionLabel && <span>Porção: {p.portionLabel}</span>}
                          {p.prepTimeMin != null && (
                            <span className="inline-flex items-center gap-1">
                              <Clock className="h-3.5 w-3.5" /> {p.prepTimeMin} min
                            </span>
                          )}
                          {p.ingredients.length > 0 && (
                            <span>{p.ingredients.length} ingrediente(s)</span>
                          )}
                          <span className="inline-flex items-center gap-1">
                            <Heart className="h-3 w-3" /> {p.reactionsCount}
                          </span>
                          <span className="inline-flex items-center gap-1">
                            <Bookmark className="h-3 w-3" /> {p.bookmarksCount}
                          </span>
                          <span className="inline-flex items-center gap-1">
                            <MessageSquare className="h-3 w-3" /> {p.comments.length}
                          </span>
                        </div>
                      </div>

                      {/* Attached Nutrition Facts Strip */}
                      {hasNutrition && (
                        <div className="flex flex-wrap items-center gap-2 rounded-xl bg-[var(--paper)]/75 px-3 py-2 text-xs tabular-nums">
                          {p.energyKcal != null && (
                            <span className="font-bold text-[var(--ink)]">{Math.round(p.energyKcal)} kcal</span>
                          )}
                          {p.proteinG != null && (
                            <span className="inline-flex items-center gap-1 text-[var(--ink)]">
                              <span className="h-2 w-2 rounded-full bg-emerald-500" />
                              P: <strong>{p.proteinG}g</strong>
                            </span>
                          )}
                          {p.carbsG != null && (
                            <span className="inline-flex items-center gap-1 text-[var(--ink)]">
                              <span className="h-2 w-2 rounded-full bg-amber-400" />
                              C: <strong>{p.carbsG}g</strong>
                            </span>
                          )}
                          {p.fatG != null && (
                            <span className="inline-flex items-center gap-1 text-[var(--ink)]">
                              <span className="h-2 w-2 rounded-full bg-rose-400" />
                              G: <strong>{p.fatG}g</strong>
                            </span>
                          )}
                          {p.fiberG != null && (
                            <span className="text-[var(--muted)]">Fibras: {p.fiberG}g</span>
                          )}
                          {p.sodiumMg != null && (
                            <span className="text-[var(--muted)]">Sódio: {Math.round(p.sodiumMg)}mg</span>
                          )}
                        </div>
                      )}

                      {p.tags.length > 0 && (
                        <div className="flex flex-wrap gap-1.5">
                          {p.tags.map((tag) => (
                            <span
                              key={tag}
                              className="rounded-full bg-[color-mix(in_oklab,var(--brand)_8%,transparent)] px-2.5 py-0.5 text-[11px] font-medium text-[var(--brand)]"
                            >
                              #{tag}
                            </span>
                          ))}
                        </div>
                      )}

                      <p className="line-clamp-3 whitespace-pre-wrap text-sm text-[var(--ink)]/85">
                        {p.bodyMd}
                      </p>
                    </div>

                    {/* Management Controls */}
                    <div className="flex flex-wrap items-center gap-2 border-t border-[color-mix(in_oklab,var(--ink)_7%,transparent)] pt-3">
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => openEditComposer(p)}
                        className="btn btn-outline btn-sm"
                      >
                        <Pencil className="h-3.5 w-3.5" />
                        Editar
                      </button>

                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() =>
                          handleQuickPatch(
                            p.id,
                            { pinned: !p.pinned },
                            !p.pinned ? "Fixado como destaque!" : "Removido dos destaques.",
                          )
                        }
                        className="btn btn-ghost btn-sm"
                      >
                        {p.pinned ? <PinOff className="h-3.5 w-3.5" /> : <Pin className="h-3.5 w-3.5" />}
                        {p.pinned ? "Desafixar" : "Fixar"}
                      </button>

                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() =>
                          handleQuickPatch(
                            p.id,
                            { archived: !p.archived, published: true },
                            !p.archived
                              ? "Movido para o arquivo (oculto dos pacientes)."
                              : "Reativado no cardápio diário!",
                          )
                        }
                        className="btn btn-ghost btn-sm"
                      >
                        {p.archived ? (
                          <>
                            <ArchiveRestore className="h-3.5 w-3.5 text-emerald-700" />
                            Reativar no cardápio
                          </>
                        ) : (
                          <>
                            <Archive className="h-3.5 w-3.5" />
                            Arquivar
                          </>
                        )}
                      </button>

                      {confirmDeleteId === p.id ? (
                        <div className="ml-auto flex items-center gap-1.5">
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => handleDelete(p.id)}
                            className="btn btn-sm bg-rose-600 text-white hover:bg-rose-700"
                          >
                            Confirmar exclusão
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteId(null)}
                            className="btn btn-ghost btn-sm"
                          >
                            Cancelar
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => setConfirmDeleteId(p.id)}
                          className="btn btn-ghost btn-sm ml-auto !text-rose-700"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                          Excluir
                        </button>
                      )}
                    </div>

                    {/* Comment Moderation */}
                    {p.comments.length > 0 && (
                      <div className="space-y-2 border-t border-[color-mix(in_oklab,var(--ink)_7%,transparent)] pt-3">
                        <p className="text-xs font-semibold text-[var(--muted)]">
                          Moderação de comentários ({p.comments.length})
                        </p>
                        {p.comments.map((c) => (
                          <div key={c.id} className="flex items-center justify-between gap-2 text-xs">
                            <span className={c.hidden ? "line-through opacity-50" : ""}>
                              <strong>{c.authorName}:</strong> {c.body}
                            </span>
                            <form action={toggleFeedCommentHidden}>
                              <input type="hidden" name="id" value={c.id} />
                              <input type="hidden" name="hidden" value={c.hidden ? "false" : "true"} />
                              <button type="submit" className="font-semibold text-[var(--brand)] hover:underline">
                                {c.hidden ? "Restaurar" : "Ocultar"}
                              </button>
                            </form>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}

      {/* Rich Create / Edit Dish & Feed Post Drawer */}
      <ResponsiveDialog
        open={drawerOpen}
        onClose={() => !saving && setDrawerOpen(false)}
        variant="drawer"
        size="xl"
        title={
          form.id
            ? "Editar item do acervo"
            : form.kind === "DISH"
              ? "Novo prato no acervo de recomendações"
              : "Nova publicação no Feed"
        }
        description="Adicione foto real, ingredientes e ficha nutricional para encantar e orientar os pacientes."
      >
        <form onSubmit={handleSubmitComposer} className="space-y-5">
          {formError && (
            <div className="rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs font-medium text-rose-800">
              {formError}
            </div>
          )}

          {/* Post Kind & Meal Slot */}
          <div className="grid gap-3 sm:grid-cols-2">
            <FormField label="Tipo de conteúdo" required>
              <select
                className="input"
                value={form.kind}
                onChange={(e) =>
                  setForm((prev) => ({
                    ...prev,
                    kind: e.target.value as ComposerState["kind"],
                  }))
                }
              >
                <option value="DISH">Prato recomendado (Cardápio Diário)</option>
                <option value="RECIPE">Receita prática</option>
                <option value="TIP">Dica nutricional</option>
                <option value="VIDEO">Vídeo curto / Link</option>
                <option value="NOTICE">Aviso da clínica</option>
              </select>
            </FormField>

            {form.kind === "DISH" && (
              <FormField label="Refeição do dia" required>
                <select
                  className="input"
                  value={form.mealSlot}
                  onChange={(e) =>
                    setForm((prev) => ({ ...prev, mealSlot: e.target.value as MealSlotKey }))
                  }
                >
                  {MEAL_SLOTS.map((slot) => (
                    <option key={slot.id} value={slot.id}>
                      {slot.label} ({slot.timeWindow})
                    </option>
                  ))}
                </select>
              </FormField>
            )}
          </div>

          {/* Photo Uploader */}
          <div className="space-y-2">
            <label className="block text-xs font-semibold text-[var(--ink)]">
              Foto do prato / imagem de capa
            </label>
            <input
              ref={fileInputRef}
              type="file"
              accept="image/png,image/jpeg,image/webp"
              className="hidden"
              onChange={(e) => handlePhotoUpload(e.target.files?.[0] || null)}
            />
            {form.coverPath ? (
              <div className="relative overflow-hidden rounded-2xl border border-[color-mix(in_oklab,var(--ink)_10%,transparent)] bg-[var(--paper)]">
                <div className="aspect-[16/9] max-h-56 w-full">
                  <OptimizedImage
                    src={form.coverPath}
                    alt={form.title || "Prévia do prato"}
                    width={800}
                    fit="cover"
                    className="h-full w-full"
                  />
                </div>
                <div className="flex items-center justify-between gap-2 bg-[var(--surface)] px-3 py-2">
                  <span className="text-xs font-medium text-emerald-700 inline-flex items-center gap-1">
                    <Check className="h-3.5 w-3.5" /> Foto otimizada pronta
                  </span>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      disabled={uploadingPhoto}
                      onClick={() => fileInputRef.current?.click()}
                      className="btn btn-ghost btn-sm"
                    >
                      <Camera className="h-3.5 w-3.5" />
                      Trocar
                    </button>
                    <button
                      type="button"
                      onClick={() => setForm((prev) => ({ ...prev, coverPath: null }))}
                      className="btn btn-ghost btn-sm !text-rose-700"
                    >
                      Remover
                    </button>
                  </div>
                </div>
              </div>
            ) : (
              <button
                type="button"
                disabled={uploadingPhoto}
                onClick={() => fileInputRef.current?.click()}
                className="flex w-full flex-col items-center justify-center gap-2 rounded-2xl border-2 border-dashed border-[color-mix(in_oklab,var(--brand)_30%,transparent)] bg-[var(--paper)]/50 px-4 py-6 text-center transition hover:border-[var(--brand)] hover:bg-[color-mix(in_oklab,var(--brand)_6%,transparent)]"
              >
                {uploadingPhoto ? (
                  <Loader2 className="h-6 w-6 animate-spin text-[var(--brand)]" />
                ) : (
                  <ImagePlus className="h-6 w-6 text-[var(--brand)]" />
                )}
                <div>
                  <p className="text-sm font-semibold text-[var(--ink)]">
                    {uploadingPhoto ? "Otimizando imagem…" : "Enviar foto apetitosa do prato"}
                  </p>
                  <p className="text-xs text-[var(--muted)]">PNG, JPG ou WebP até 8 MB (otimizado automaticamente)</p>
                </div>
              </button>
            )}
          </div>

          {/* Title & Dish Metadata */}
          <FormField label="Título" required>
            <input
              className="input"
              value={form.title}
              onChange={(e) => setForm((prev) => ({ ...prev, title: e.target.value }))}
              placeholder={
                form.kind === "DISH"
                  ? "Ex.: Bowl de frango grelhado, quinoa e abacate"
                  : "Ex.: Como montar um prato equilibrado"
              }
              required
            />
          </FormField>

          {form.kind === "DISH" && (
            <>
              <div className="grid gap-3 sm:grid-cols-3">
                <FormField label="Porção exibida" hint="Ex.: 1 prato (360g)">
                  <input
                    className="input"
                    value={form.portionLabel}
                    onChange={(e) => setForm((prev) => ({ ...prev, portionLabel: e.target.value }))}
                    placeholder="1 prato médio"
                  />
                </FormField>
                <FormField label="Rendimento (porções)">
                  <input
                    className="input"
                    type="number"
                    min={1}
                    max={50}
                    value={form.servings}
                    onChange={(e) => {
                      const nextServings = e.target.value;
                      setForm((prev) => ({
                        ...prev,
                        servings: nextServings,
                        ...(prev.ingredients.length > 0
                          ? applyComputedNutrition(prev.ingredients, nextServings)
                          : {}),
                      }));
                    }}
                  />
                </FormField>
                <FormField label="Tempo de preparo (min)">
                  <input
                    className="input"
                    type="number"
                    min={1}
                    max={480}
                    value={form.prepTimeMin}
                    onChange={(e) => setForm((prev) => ({ ...prev, prepTimeMin: e.target.value }))}
                    placeholder="15"
                  />
                </FormField>
              </div>

              {/* TACO/IBGE Ingredient Picker */}
              <div className="space-y-3 rounded-2xl border border-[color-mix(in_oklab,var(--ink)_10%,transparent)] bg-[var(--paper)]/45 p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <p className="text-sm font-semibold text-[var(--ink)]">
                      Ingredientes da base TACO / IBGE (cálculo automático)
                    </p>
                    <p className="text-xs text-[var(--muted)]">
                      Busque e adicione ingredientes para calcular automaticamente a ficha nutricional por porção.
                    </p>
                  </div>
                  {form.ingredients.length > 0 && (
                    <button
                      type="button"
                      onClick={() =>
                        setForm((prev) => ({
                          ...prev,
                          ...applyComputedNutrition(prev.ingredients, prev.servings),
                        }))
                      }
                      className="btn btn-ghost btn-sm"
                    >
                      <Calculator className="h-3.5 w-3.5" />
                      Recalcular macros
                    </button>
                  )}
                </div>

                <div className="relative">
                  <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--muted)]" />
                  <input
                    type="text"
                    value={foodQuery}
                    onChange={(e) => setFoodQuery(e.target.value)}
                    placeholder="Buscar alimento (ex.: peito de frango, arroz integral, ovo, aveia)…"
                    className="input !pl-9 !text-sm"
                  />
                  {searchingFoods && (
                    <Loader2 className="absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 animate-spin text-[var(--muted)]" />
                  )}
                </div>

                {foodResults.length > 0 && (
                  <div className="max-h-52 divide-y divide-[color-mix(in_oklab,var(--ink)_7%,transparent)] overflow-y-auto rounded-xl border border-[color-mix(in_oklab,var(--ink)_10%,transparent)] bg-[var(--surface)] shadow-sm">
                    {foodResults.map((food) => (
                      <button
                        key={food.id}
                        type="button"
                        onClick={() => handleAddFoodIngredient(food)}
                        className="flex w-full items-center justify-between gap-2 px-3 py-2 text-left text-xs transition hover:bg-[var(--paper)]"
                      >
                        <div className="flex min-w-0 items-center gap-2.5">
                          <FoodThumbnail
                            src={food.imagePath}
                            alt={food.name}
                            category={food.category}
                            size="xs"
                          />
                          <div className="min-w-0">
                            <p className="truncate font-semibold text-[var(--ink)]">{food.name}</p>
                            <p className="text-[11px] text-[var(--muted)] tabular-nums">
                              100g: {Math.round(food.energyKcal)} kcal · P {food.proteinG}g · C {food.carbsG}g · G {food.fatG}g
                            </p>
                          </div>
                        </div>
                        <Plus className="h-4 w-4 shrink-0 text-[var(--brand)]" />
                      </button>
                    ))}
                  </div>
                )}

                {form.ingredients.length > 0 && (
                  <div className="space-y-2">
                    {form.ingredients.map((ing, idx) => (
                      <div
                        key={`${ing.foodId || ing.label}-${idx}`}
                        className="flex flex-wrap items-center gap-2 rounded-xl border border-[color-mix(in_oklab,var(--ink)_8%,transparent)] bg-[var(--surface)] p-2.5 text-xs"
                      >
                        <FoodThumbnail
                          src={ing.foodImagePath}
                          alt={ing.label}
                          category={ing.foodCategory}
                          size="xs"
                        />
                        <div className="min-w-0 flex-1">
                          <p className="truncate font-semibold text-[var(--ink)]">{ing.label}</p>
                          <p className="text-[11px] text-[var(--muted)] tabular-nums">
                            {Math.round(ing.energyKcal)} kcal · P {ing.proteinG}g · C {ing.carbsG}g · G {ing.fatG}g
                          </p>
                        </div>

                        {ing.measures && ing.measures.length > 0 && (
                          <select
                            className="input !min-h-[32px] !w-auto !py-1 !text-xs"
                            value={ing.measureId || ""}
                            onChange={(e) => {
                              const m = ing.measures?.find((x) => x.id === e.target.value);
                              if (m) {
                                handleUpdateIngredientGrams(
                                  idx,
                                  Math.round(m.grams * ing.quantity * 10) / 10,
                                  m.id,
                                  m.label,
                                  ing.quantity,
                                );
                              } else {
                                handleUpdateIngredientGrams(idx, ing.grams, null, "gramas", 1);
                              }
                            }}
                          >
                            <option value="">Em gramas</option>
                            {ing.measures.map((m) => (
                              <option key={m.id} value={m.id}>
                                {m.label} ({m.grams}g)
                              </option>
                            ))}
                          </select>
                        )}

                        {ing.measureId && ing.measures?.find((x) => x.id === ing.measureId) ? (
                          <input
                            type="number"
                            step="0.5"
                            min="0.25"
                            max="50"
                            aria-label="Quantidade"
                            value={ing.quantity}
                            onChange={(e) => {
                              const q = Math.max(0.25, Number(e.target.value) || 1);
                              const m = ing.measures?.find((x) => x.id === ing.measureId);
                              if (m) {
                                handleUpdateIngredientGrams(idx, m.grams * q, m.id, m.label, q);
                              }
                            }}
                            className="input !min-h-[32px] !w-16 !px-2 !py-1 !text-xs tabular-nums"
                          />
                        ) : null}

                        <div className="flex items-center gap-1">
                          <input
                            type="number"
                            min="1"
                            max="5000"
                            aria-label="Gramas"
                            value={ing.grams}
                            onChange={(e) =>
                              handleUpdateIngredientGrams(idx, Number(e.target.value) || 100)
                            }
                            className="input !min-h-[32px] !w-20 !px-2 !py-1 !text-xs tabular-nums"
                          />
                          <span className="text-[11px] text-[var(--muted)]">g</span>
                        </div>

                        <button
                          type="button"
                          onClick={() => handleRemoveIngredient(idx)}
                          className="rounded-lg p-1 text-rose-600 hover:bg-rose-50"
                          aria-label="Remover ingrediente"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Attached Nutrition Facts */}
              <div className="space-y-3 rounded-2xl border border-[color-mix(in_oklab,var(--ink)_10%,transparent)] bg-[var(--surface)] p-4">
                <div className="flex items-center justify-between gap-2">
                  <p className="text-sm font-semibold text-[var(--ink)]">
                    Informação nutricional anexada (por porção)
                  </p>
                  <span className="text-[11px] text-[var(--muted)]">
                    Editável manualmente ou via ingredientes
                  </span>
                </div>

                <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
                  <FormField label="Calorias (kcal)">
                    <input
                      className="input !text-sm tabular-nums"
                      type="number"
                      step="1"
                      min="0"
                      value={form.energyKcal}
                      onChange={(e) => setForm((prev) => ({ ...prev, energyKcal: e.target.value }))}
                      placeholder="420"
                    />
                  </FormField>
                  <FormField label="Proteínas (g)">
                    <input
                      className="input !text-sm tabular-nums"
                      type="number"
                      step="0.1"
                      min="0"
                      value={form.proteinG}
                      onChange={(e) => setForm((prev) => ({ ...prev, proteinG: e.target.value }))}
                      placeholder="36"
                    />
                  </FormField>
                  <FormField label="Carboidratos (g)">
                    <input
                      className="input !text-sm tabular-nums"
                      type="number"
                      step="0.1"
                      min="0"
                      value={form.carbsG}
                      onChange={(e) => setForm((prev) => ({ ...prev, carbsG: e.target.value }))}
                      placeholder="42"
                    />
                  </FormField>
                  <FormField label="Gorduras (g)">
                    <input
                      className="input !text-sm tabular-nums"
                      type="number"
                      step="0.1"
                      min="0"
                      value={form.fatG}
                      onChange={(e) => setForm((prev) => ({ ...prev, fatG: e.target.value }))}
                      placeholder="12"
                    />
                  </FormField>
                </div>

                <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-5">
                  <FormField label="Fibras (g)">
                    <input
                      className="input !text-xs tabular-nums"
                      type="number"
                      step="0.1"
                      min="0"
                      value={form.fiberG}
                      onChange={(e) => setForm((prev) => ({ ...prev, fiberG: e.target.value }))}
                      placeholder="8"
                    />
                  </FormField>
                  <FormField label="Sódio (mg)">
                    <input
                      className="input !text-xs tabular-nums"
                      type="number"
                      step="1"
                      min="0"
                      value={form.sodiumMg}
                      onChange={(e) => setForm((prev) => ({ ...prev, sodiumMg: e.target.value }))}
                      placeholder="320"
                    />
                  </FormField>
                  <FormField label="Gord. sat. (g)">
                    <input
                      className="input !text-xs tabular-nums"
                      type="number"
                      step="0.1"
                      min="0"
                      value={form.saturatedFatG}
                      onChange={(e) => setForm((prev) => ({ ...prev, saturatedFatG: e.target.value }))}
                      placeholder="2.5"
                    />
                  </FormField>
                  <FormField label="Açúcares (g)">
                    <input
                      className="input !text-xs tabular-nums"
                      type="number"
                      step="0.1"
                      min="0"
                      value={form.sugarG}
                      onChange={(e) => setForm((prev) => ({ ...prev, sugarG: e.target.value }))}
                      placeholder="4"
                    />
                  </FormField>
                  <FormField label="Peso porção (g)">
                    <input
                      className="input !text-xs tabular-nums"
                      type="number"
                      step="1"
                      min="0"
                      value={form.totalGrams}
                      onChange={(e) => setForm((prev) => ({ ...prev, totalGrams: e.target.value }))}
                      placeholder="350"
                    />
                  </FormField>
                </div>

                {(previewProtein > 0 || previewCarbs > 0 || previewFat > 0) && (
                  <div className="pt-1">
                    <MacroSplitBar
                      proteinG={previewProtein}
                      carbsG={previewCarbs}
                      fatG={previewFat}
                    />
                  </div>
                )}
              </div>

              {/* Tags */}
              <div className="space-y-2">
                <label className="block text-xs font-semibold text-[var(--ink)]">
                  Selos / Tags nutricionais
                </label>
                <div className="flex flex-wrap gap-1.5">
                  {DISH_TAG_PRESETS.map((tag) => {
                    const selected = form.tags.includes(tag);
                    return (
                      <button
                        key={tag}
                        type="button"
                        onClick={() => toggleTag(tag)}
                        className={`rounded-full border px-2.5 py-1 text-xs font-medium transition ${
                          selected
                            ? "border-[var(--brand)] bg-[var(--brand)] text-white"
                            : "border-[color-mix(in_oklab,var(--ink)_12%,transparent)] bg-[var(--surface)] text-[var(--ink)] hover:bg-[var(--paper)]"
                        }`}
                      >
                        {tag}
                      </button>
                    );
                  })}
                </div>
                <div className="flex items-center gap-2 pt-1">
                  <input
                    type="text"
                    value={customTagInput}
                    onChange={(e) => setCustomTagInput(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") {
                        e.preventDefault();
                        addCustomTag();
                      }
                    }}
                    placeholder="Adicionar tag personalizada…"
                    className="input !min-h-[36px] !text-xs"
                  />
                  <button type="button" onClick={addCustomTag} className="btn btn-outline btn-sm shrink-0">
                    Adicionar
                  </button>
                </div>
                {form.tags.some((t) => !(DISH_TAG_PRESETS as readonly string[]).includes(t)) && (
                  <div className="flex flex-wrap gap-1.5">
                    {form.tags
                      .filter((t) => !(DISH_TAG_PRESETS as readonly string[]).includes(t))
                      .map((tag) => (
                        <span
                          key={tag}
                          className="inline-flex items-center gap-1 rounded-full bg-[var(--brand)] px-2.5 py-1 text-xs font-medium text-white"
                        >
                          {tag}
                          <button type="button" onClick={() => toggleTag(tag)} aria-label={`Remover ${tag}`}>
                            <X className="h-3 w-3" />
                          </button>
                        </span>
                      ))}
                  </div>
                )}
              </div>
            </>
          )}

          {/* Description / Instructions */}
          <FormField
            label={form.kind === "DISH" ? "Modo de preparo & dica da nutricionista" : "Conteúdo"}
            required
          >
            <textarea
              className="input min-h-32"
              value={form.bodyMd}
              onChange={(e) => setForm((prev) => ({ ...prev, bodyMd: e.target.value }))}
              placeholder={
                form.kind === "DISH"
                  ? "Descreva como preparar, combinações sugeridas e benefícios nutricionais deste prato…"
                  : "Escreva o conteúdo da publicação…"
              }
              required
            />
          </FormField>

          <FormField label="Link de vídeo (opcional)" hint="YouTube ou Reels (HTTPS)">
            <input
              className="input"
              type="url"
              value={form.videoUrl}
              onChange={(e) => setForm((prev) => ({ ...prev, videoUrl: e.target.value }))}
              placeholder="https://..."
            />
          </FormField>

          {/* Archive / Publish controls */}
          <div className="grid gap-3 rounded-2xl bg-[var(--paper)]/60 p-3.5 sm:grid-cols-2">
            <FormField label="Status no acervo">
              <select
                className="input !text-sm"
                value={form.statusMode}
                onChange={(e) =>
                  setForm((prev) => ({
                    ...prev,
                    statusMode: e.target.value as ComposerState["statusMode"],
                  }))
                }
              >
                <option value="active">Ativo (alimenta o cardápio/feed)</option>
                <option value="archived">Arquivado (salvo no acervo, oculto)</option>
                <option value="draft">Rascunho (não publicado)</option>
              </select>
            </FormField>

            <div className="flex items-end pb-2">
              <label className="flex cursor-pointer items-center gap-2.5 text-sm font-medium text-[var(--ink)]">
                <input
                  type="checkbox"
                  checked={form.pinned}
                  onChange={(e) => setForm((prev) => ({ ...prev, pinned: e.target.checked }))}
                  className="h-4 w-4 accent-[var(--brand)]"
                />
                <span>
                  {form.kind === "DISH"
                    ? "Fixar como destaque do dia nesta refeição"
                    : "Fixar no topo do feed"}
                </span>
              </label>
            </div>
          </div>

          <div className="flex items-center justify-end gap-2 border-t border-[color-mix(in_oklab,var(--ink)_8%,transparent)] pt-4">
            <button
              type="button"
              disabled={saving}
              className="btn btn-ghost btn-sm"
              onClick={() => setDrawerOpen(false)}
            >
              Cancelar
            </button>
            <button type="submit" disabled={saving || uploadingPhoto} className="btn btn-primary btn-sm">
              {saving ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  Salvando…
                </>
              ) : form.id ? (
                "Salvar alterações"
              ) : form.kind === "DISH" ? (
                "Salvar prato no acervo"
              ) : (
                "Publicar no Feed"
              )}
            </button>
          </div>
        </form>
      </ResponsiveDialog>
    </div>
  );
}
