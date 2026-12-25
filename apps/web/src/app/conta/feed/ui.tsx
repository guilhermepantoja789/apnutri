"use client";

import Link from "next/link";
import { useEffect, useMemo, useState, useTransition } from "react";
import {
  Bell,
  Bookmark,
  Check,
  ChefHat,
  Clock,
  Coffee,
  Flame,
  Heart,
  Info,
  Loader2,
  MessageSquare,
  Moon,
  Pin,
  PlayCircle,
  PlusCircle,
  RotateCcw,
  SendHorizontal,
  Sparkles,
  Sun,
  Sunrise,
  Sunset,
  UtensilsCrossed,
} from "lucide-react";
import {
  addFeedComment,
  logRecommendedDishToDiary,
  removeDiaryEntries,
  toggleFeedBookmark,
  toggleFeedReaction,
} from "@/app/conta/actions";
import { OptimizedImage } from "@/components/optimized-image";
import { FoodThumbnail } from "@/components/food-thumbnail";
import { FoodCollageStrip, MacroSplitBar } from "@/components/visual-rings";
import { ResponsiveDialog } from "@/components/ui/responsive-dialog";
import { vibrateLight } from "@/lib/device";
import {
  buildDailyRecommendationMenu,
  MEAL_SLOT_MAP,
  type MealSlotKey,
} from "@/lib/dish-feed";

export interface SerializedDishIngredient {
  id: string;
  label: string;
  measureLabel: string | null;
  quantity: number;
  grams: number;
  energyKcal: number;
  proteinG: number;
  carbsG: number;
  fatG: number;
  fiberG: number;
  foodImagePath: string | null;
  foodCategory: string | null;
}

export interface SerializedFeedPost {
  id: string;
  title: string;
  bodyMd: string;
  kind: string;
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
  createdAt: string;
  createdAtLabel: string;
  authorName: string | null;
  liked: boolean;
  saved: boolean;
  reactionsCount: number;
  ingredients: SerializedDishIngredient[];
  comments: Array<{ id: string; authorLabel: string; body: string }>;
}

const SLOT_ICONS: Record<MealSlotKey, typeof Sun> = {
  BREAKFAST: Sunrise,
  MORNING_SNACK: Coffee,
  LUNCH: Sun,
  AFTERNOON_SNACK: Coffee,
  DINNER: Sunset,
  SUPPER: Moon,
};

const KIND_CONFIG: Record<
  string,
  {
    label: string;
    stripClass: string;
    pillClass: string;
    Icon: typeof Sparkles;
  }
> = {
  DISH: {
    label: "Prato",
    stripClass: "from-emerald-500/15 via-teal-500/8 to-transparent",
    pillClass: "bg-emerald-50 text-emerald-800 border-emerald-200/80",
    Icon: UtensilsCrossed,
  },
  RECIPE: {
    label: "Receita",
    stripClass: "from-emerald-500/12 via-teal-500/8 to-transparent",
    pillClass: "bg-emerald-50 text-emerald-800 border-emerald-200/80",
    Icon: ChefHat,
  },
  TIP: {
    label: "Dica",
    stripClass: "from-amber-500/12 via-orange-400/8 to-transparent",
    pillClass: "bg-amber-50 text-amber-800 border-amber-200/80",
    Icon: Sparkles,
  },
  VIDEO: {
    label: "Vídeo",
    stripClass: "from-sky-500/12 via-cyan-400/8 to-transparent",
    pillClass: "bg-sky-50 text-sky-800 border-sky-200/80",
    Icon: PlayCircle,
  },
  NOTICE: {
    label: "Aviso",
    stripClass: "from-rose-500/12 via-pink-400/8 to-transparent",
    pillClass: "bg-rose-50 text-rose-800 border-rose-200/80",
    Icon: Bell,
  },
};

const GENERAL_FILTERS = [
  { id: "ALL", label: "Todos" },
  { id: "RECIPE", label: "Receitas" },
  { id: "TIP", label: "Dicas" },
  { id: "VIDEO", label: "Vídeos" },
  { id: "NOTICE", label: "Avisos" },
  { id: "SAVED", label: "Salvos" },
] as const;

type GeneralFilter = (typeof GENERAL_FILTERS)[number]["id"];

export function FeedCommentsToggle({
  postId,
  comments,
  defaultOpen = false,
}: {
  postId: string;
  comments: Array<{ id: string; authorLabel: string; body: string }>;
  defaultOpen?: boolean;
}) {
  const [open, setOpen] = useState(defaultOpen);

  return (
    <div className="space-y-2 pt-1">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--muted)] hover:text-[var(--ink)]"
      >
        <MessageSquare className="h-3.5 w-3.5" />
        <span>{comments.length > 0 ? `Comentários (${comments.length})` : "Comentar"}</span>
      </button>

      {open && (
        <div className="space-y-2 pt-1">
          {comments.map((c) => (
            <div
              key={c.id}
              className="rounded-2xl bg-[var(--paper)]/75 px-3.5 py-2.5 text-xs leading-relaxed break-words [overflow-wrap:anywhere]"
            >
              <strong className="text-[var(--ink)]">{c.authorLabel}</strong>{" "}
              <span className="whitespace-pre-wrap text-[var(--ink)]/85">{c.body}</span>
            </div>
          ))}
          <form action={addFeedComment} className="flex items-center gap-2 pt-1">
            <input type="hidden" name="postId" value={postId} />
            <input
              className="input !min-h-[42px] min-w-0 flex-1 !rounded-full !bg-[var(--paper)]/70 !px-3.5 sm:!px-4"
              name="body"
              placeholder="Escreva um comentário ou dúvida…"
              required
            />
            <button
              type="submit"
              className="btn-icon !h-10 !w-10 shrink-0 bg-[var(--brand)] text-white sm:!h-11 sm:!w-11"
              aria-label="Enviar comentário"
            >
              <SendHorizontal className="h-4 w-4" />
            </button>
          </form>
        </div>
      )}
    </div>
  );
}

function DishHeroVisual({
  dish,
  slotLabel,
  isFeaturedToday,
  priority = false,
  compact = false,
}: {
  dish: SerializedFeedPost;
  slotLabel: string;
  isFeaturedToday?: boolean;
  priority?: boolean;
  compact?: boolean;
}) {
  const slotMeta = dish.mealSlot ? MEAL_SLOT_MAP[dish.mealSlot] : null;
  const aspectClass = compact ? "aspect-[4/3]" : "aspect-[16/10] max-h-[360px]";

  if (dish.coverPath) {
    return (
      <div className={`relative w-full overflow-hidden bg-[var(--paper)] ${aspectClass}`}>
        <OptimizedImage
          src={dish.coverPath}
          alt={dish.title}
          width={compact ? 400 : 800}
          fit="cover"
          priority={priority}
          zoomable={!compact}
          caption={`${slotLabel} · ${dish.title}${dish.energyKcal != null ? ` (${Math.round(dish.energyKcal)} kcal)` : ""}`}
          className="h-full w-full"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-0 bottom-0 h-20 bg-gradient-to-t from-black/55 via-black/15 to-transparent"
        />
        <div className="pointer-events-none absolute inset-x-0 top-0 flex items-center justify-between gap-2 p-3">
          <span className="glass-badge inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[11px] font-semibold">
            {isFeaturedToday ? <Sparkles className="h-3 w-3 text-amber-300" /> : <UtensilsCrossed className="h-3 w-3" />}
            {isFeaturedToday ? `Hoje · ${slotLabel}` : slotLabel}
          </span>
          {dish.prepTimeMin != null && (
            <span className="glass-badge inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-medium">
              <Clock className="h-3 w-3" />
              {dish.prepTimeMin} min
            </span>
          )}
        </div>
        {dish.energyKcal != null && (
          <div className="pointer-events-none absolute bottom-3 left-3 flex items-center gap-2">
            <span className="glass-badge inline-flex items-center gap-1 rounded-full px-3 py-1 text-xs font-bold tabular-nums">
              <Flame className="h-3.5 w-3.5 text-amber-300" />
              {Math.round(dish.energyKcal)} kcal
            </span>
            {dish.portionLabel && !compact && (
              <span className="glass-badge hidden rounded-full px-2.5 py-1 text-[11px] font-medium sm:inline-flex">
                {dish.portionLabel}
              </span>
            )}
          </div>
        )}
      </div>
    );
  }

  return (
    <div
      className={`relative flex w-full flex-col justify-between bg-gradient-to-br p-4 ${
        slotMeta?.gradientClass || "from-emerald-500/20 via-teal-400/10 to-amber-200/20"
      } ${compact ? "aspect-[4/3]" : "min-h-48 sm:min-h-56"}`}
    >
      <div className="flex items-center justify-between gap-2">
        <span className="inline-flex items-center gap-1.5 rounded-full bg-white/85 px-2.5 py-1 text-[11px] font-semibold text-[var(--ink)] shadow-xs">
          {isFeaturedToday ? <Sparkles className="h-3 w-3 text-[var(--brand)]" /> : <UtensilsCrossed className="h-3 w-3 text-[var(--brand)]" />}
          {isFeaturedToday ? `Hoje · ${slotLabel}` : slotLabel}
        </span>
        {dish.prepTimeMin != null && (
          <span className="inline-flex items-center gap-1 rounded-full bg-white/85 px-2.5 py-1 text-[11px] font-medium text-[var(--ink)] shadow-xs">
            <Clock className="h-3 w-3" />
            {dish.prepTimeMin} min
          </span>
        )}
      </div>

      <div className="my-auto flex flex-col items-center justify-center gap-2 py-3">
        {dish.ingredients.length > 0 ? (
          <FoodCollageStrip
            items={dish.ingredients.map((i) => ({
              id: i.id,
              name: i.label,
              imagePath: i.foodImagePath,
              category: i.foodCategory,
            }))}
            max={5}
            size={compact ? "sm" : "md"}
          />
        ) : (
          <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-white/80 text-[var(--brand)] shadow-sm">
            <ChefHat className="h-7 w-7" />
          </div>
        )}
      </div>

      <div className="flex items-center justify-between gap-2">
        {dish.energyKcal != null ? (
          <span className="inline-flex items-center gap-1 rounded-full bg-[var(--ink)] px-3 py-1 text-xs font-bold text-white tabular-nums">
            <Flame className="h-3.5 w-3.5 text-amber-300" />
            {Math.round(dish.energyKcal)} kcal
          </span>
        ) : (
          <span />
        )}
        {dish.portionLabel && !compact && (
          <span className="rounded-full bg-white/80 px-2.5 py-1 text-[11px] font-medium text-[var(--ink)]">
            {dish.portionLabel}
          </span>
        )}
      </div>
    </div>
  );
}

const GENERAL_PAGE_STEP = 12;

export function PatientFeedHub({
  posts: initialPosts,
  initialNextCursor = null,
  todayDateKey,
  currentMealSlot,
  initialSlot,
  initialDishId,
}: {
  posts: SerializedFeedPost[];
  initialNextCursor?: string | null;
  todayDateKey: string;
  currentMealSlot: MealSlotKey;
  initialSlot?: MealSlotKey;
  initialDishId?: string;
}) {
  const [posts, setPosts] = useState<SerializedFeedPost[]>(initialPosts);
  const [nextCursor, setNextCursor] = useState<string | null>(initialNextCursor);
  const [loadingMore, setLoadingMore] = useState(false);
  const [visibleCount, setVisibleCount] = useState(GENERAL_PAGE_STEP);

  useEffect(() => {
    setPosts(initialPosts);
    setNextCursor(initialNextCursor);
  }, [initialPosts, initialNextCursor]);

  const dishPosts = useMemo(() => posts.filter((p) => p.kind === "DISH"), [posts]);
  const generalPosts = useMemo(() => posts.filter((p) => p.kind !== "DISH"), [posts]);
  const dailyMenu = useMemo(
    () => buildDailyRecommendationMenu(dishPosts, todayDateKey),
    [dishPosts, todayDateKey],
  );

  // Pick initial slot: explicit query param > current meal slot if it has dishes > first non-empty slot > current meal slot
  const defaultSelectedSlot = useMemo<MealSlotKey | "ALL_DAY">(() => {
    if (initialSlot) return initialSlot;
    const currentHasDish = dailyMenu.some((m) => m.slot === currentMealSlot && m.featured);
    if (currentHasDish) return currentMealSlot;
    const firstNonEmpty = dailyMenu.find((m) => m.featured);
    return firstNonEmpty ? firstNonEmpty.slot : currentMealSlot;
  }, [initialSlot, currentMealSlot, dailyMenu]);

  const [selectedSlot, setSelectedSlot] = useState<MealSlotKey | "ALL_DAY">(defaultSelectedSlot);
  const [selectedDishId, setSelectedDishId] = useState<string | null>(() => {
    if (initialDishId && dishPosts.some((p) => p.id === initialDishId)) return initialDishId;
    return null;
  });
  const [generalFilter, setGeneralFilter] = useState<GeneralFilter>("ALL");
  const [diaryToast, setDiaryToast] = useState<{
    ok: boolean;
    text: string;
    undoEntryId?: string;
    dishId?: string;
  } | null>(null);
  const [loggedEntryByDish, setLoggedEntryByDish] = useState<Record<string, string>>({});
  const [loggingDishId, setLoggingDishId] = useState<string | null>(null);
  const [, startTransition] = useTransition();

  const selectedDish = useMemo(
    () => (selectedDishId ? dishPosts.find((p) => p.id === selectedDishId) || null : null),
    [selectedDishId, dishPosts],
  );

  const activeSlotRecommendation = useMemo(() => {
    if (selectedSlot === "ALL_DAY") return null;
    return dailyMenu.find((m) => m.slot === selectedSlot) || null;
  }, [dailyMenu, selectedSlot]);

  const savedDishes = useMemo(() => dishPosts.filter((p) => p.saved), [dishPosts]);

  const generalCounts = useMemo(() => {
    const map: Record<GeneralFilter, number> = {
      ALL: generalPosts.length,
      RECIPE: 0,
      TIP: 0,
      VIDEO: 0,
      NOTICE: 0,
      SAVED: posts.filter((p) => p.saved).length,
    };
    for (const p of generalPosts) {
      if (p.kind === "RECIPE") map.RECIPE += 1;
      if (p.kind === "TIP") map.TIP += 1;
      if (p.kind === "VIDEO") map.VIDEO += 1;
      if (p.kind === "NOTICE") map.NOTICE += 1;
    }
    return map;
  }, [generalPosts, posts]);

  const visibleGeneralPosts = useMemo(() => {
    if (generalFilter === "SAVED") return posts.filter((p) => p.saved);
    if (generalFilter === "ALL") return generalPosts;
    return generalPosts.filter((p) => p.kind === generalFilter);
  }, [generalPosts, posts, generalFilter]);

  const renderedGeneralPosts = useMemo(
    () => visibleGeneralPosts.slice(0, visibleCount),
    [visibleGeneralPosts, visibleCount],
  );
  const hasMoreClientItems = visibleGeneralPosts.length > renderedGeneralPosts.length;
  const canLoadMoreFeed = hasMoreClientItems || Boolean(nextCursor);

  async function handleLoadMorePosts() {
    if (hasMoreClientItems) {
      setVisibleCount((prev) => prev + GENERAL_PAGE_STEP);
      return;
    }
    if (!nextCursor || loadingMore) return;
    setLoadingMore(true);
    try {
      const res = await fetch(`/api/feed?cursor=${encodeURIComponent(nextCursor)}&limit=20`);
      if (!res.ok) return;
      const data = await res.json();
      const incoming: SerializedFeedPost[] = data.posts || [];
      setPosts((prev) => {
        const seen = new Set(prev.map((item) => item.id));
        return [...prev, ...incoming.filter((item) => !seen.has(item.id))];
      });
      setNextCursor(data.nextCursor ?? null);
      setVisibleCount((prev) => prev + GENERAL_PAGE_STEP);
    } finally {
      setLoadingMore(false);
    }
  }

  function handleLogDishToDiary(dish: SerializedFeedPost) {
    const existingEntryId = loggedEntryByDish[dish.id];
    if (existingEntryId) {
      handleUndoDishLog(existingEntryId, dish.id);
      return;
    }
    vibrateLight(10);
    setLoggingDishId(dish.id);
    setDiaryToast(null);
    startTransition(async () => {
      const res = await logRecommendedDishToDiary(dish.id);
      setLoggingDishId(null);
      if (res.ok && res.entryId) {
        setLoggedEntryByDish((prev) => ({ ...prev, [dish.id]: res.entryId! }));
      }
      setDiaryToast({
        ok: res.ok,
        text: res.message,
        undoEntryId: res.entryId,
        dishId: dish.id,
      });
    });
  }

  function handleUndoDishLog(entryId: string, dishId?: string) {
    vibrateLight(10);
    if (dishId) setLoggingDishId(dishId);
    startTransition(async () => {
      const res = await removeDiaryEntries([entryId]);
      if (dishId) setLoggingDishId(null);
      if (res.ok && dishId) {
        setLoggedEntryByDish((prev) => {
          const next = { ...prev };
          delete next[dishId];
          return next;
        });
      }
      setDiaryToast({ ok: res.ok, text: res.message });
    });
  }

  if (posts.length === 0) {
    return (
      <div className="card flex flex-col items-center justify-center px-6 py-12 text-center">
        <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-2xl bg-[color-mix(in_oklab,var(--brand)_12%,transparent)] text-[var(--brand)]">
          <ChefHat className="h-6 w-6" />
        </div>
        <h2 className="font-heading text-2xl">Ainda sem recomendações</h2>
        <p className="mt-1.5 max-w-sm text-sm text-[var(--muted)]">
          Em breve o cardápio visual de pratos recomendados, dicas e receitas da nutricionista aparecerão aqui.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {diaryToast && (
        <div
          role="status"
          className={`flex flex-wrap items-center justify-between gap-2 rounded-2xl border px-3.5 py-3 text-xs font-semibold sm:px-4 ${
            diaryToast.ok
              ? "border-emerald-200 bg-emerald-50 text-emerald-900"
              : "border-rose-200 bg-rose-50 text-rose-900"
          }`}
        >
          <span className="inline-flex min-w-0 flex-1 items-start gap-1.5 break-words [overflow-wrap:anywhere] leading-relaxed">
            {diaryToast.ok ? (
              <Check className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
            ) : (
              <Info className="mt-0.5 h-4 w-4 shrink-0" />
            )}
            <span>{diaryToast.text}</span>
          </span>
          {diaryToast.ok && (
            <div className="flex shrink-0 items-center gap-3">
              {diaryToast.undoEntryId && (
                <button
                  type="button"
                  onClick={() => handleUndoDishLog(diaryToast.undoEntryId!, diaryToast.dishId)}
                  className="inline-flex items-center gap-1 font-bold text-rose-700 underline hover:opacity-80"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  Desfazer
                </button>
              )}
              <Link href="/conta/diario" className="underline hover:opacity-80">
                Abrir meu diário
              </Link>
            </div>
          )}
        </div>
      )}

      {/* SECTION 1: DAILY VISUAL DISH MENU */}
      {dishPosts.length > 0 && (
        <section className="space-y-4">
          <div className="flex flex-wrap items-end justify-between gap-2">
            <div>
              <p className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-[var(--brand)]">
                <Sparkles className="h-3.5 w-3.5" />
                Recomendações diárias · {todayDateKey.split("-").reverse().join("/")}
              </p>
              <h2 className="font-heading text-2xl sm:text-3xl text-[var(--ink)]">
                Cardápio visual de hoje
              </h2>
            </div>
            {savedDishes.length > 0 && (
              <button
                type="button"
                onClick={() => {
                  vibrateLight(8);
                  setGeneralFilter("SAVED");
                }}
                className="inline-flex items-center gap-1.5 rounded-full border border-[color-mix(in_oklab,var(--ink)_10%,transparent)] bg-[var(--surface)] px-3 py-1.5 text-xs font-semibold text-[var(--ink)] hover:bg-[var(--paper)]"
              >
                <Bookmark className="h-3.5 w-3.5 fill-current text-[var(--brand)]" />
                {savedDishes.length} salvo(s)
              </button>
            )}
          </div>

          {/* Meal Slot Selector Pills */}
          <div
            className="no-scrollbar flex items-center gap-2 overflow-x-auto pb-1"
            role="tablist"
            aria-label="Refeições do dia"
          >
            {dailyMenu.map(({ slot, meta, totalActive }) => {
              const Icon = SLOT_ICONS[slot];
              const isActive = selectedSlot === slot;
              const isNow = slot === currentMealSlot;
              return (
                <button
                  key={slot}
                  type="button"
                  role="tab"
                  aria-selected={isActive}
                  onClick={() => {
                    vibrateLight(8);
                    setSelectedSlot(slot);
                  }}
                  className={`inline-flex shrink-0 items-center gap-2 rounded-full px-3.5 py-2 text-xs font-semibold transition active:scale-95 ${
                    isActive
                      ? "bg-[var(--brand)] text-white shadow-sm"
                      : "border border-[color-mix(in_oklab,var(--ink)_10%,transparent)] bg-[var(--surface)] text-[var(--ink)] hover:bg-[var(--paper)]"
                  } ${totalActive === 0 && !isActive ? "opacity-60" : ""}`}
                >
                  <Icon className="h-3.5 w-3.5" />
                  <span>{meta.shortLabel}</span>
                  {isNow && (
                    <span
                      className={`inline-flex items-center gap-1 rounded-full px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-wide ${
                        isActive ? "bg-white/20 text-white" : "bg-emerald-100 text-emerald-800"
                      }`}
                    >
                      Agora
                    </span>
                  )}
                  {totalActive > 0 && !isNow && (
                    <span
                      className={`rounded-full px-1.5 py-0.5 text-[10px] leading-none tabular-nums ${
                        isActive ? "bg-white/20 text-white" : "bg-[var(--paper)] text-[var(--muted)]"
                      }`}
                    >
                      {totalActive}
                    </span>
                  )}
                </button>
              );
            })}

            <button
              type="button"
              role="tab"
              aria-selected={selectedSlot === "ALL_DAY"}
              onClick={() => {
                vibrateLight(8);
                setSelectedSlot("ALL_DAY");
              }}
              className={`inline-flex shrink-0 items-center gap-1.5 rounded-full px-3.5 py-2 text-xs font-semibold transition active:scale-95 ${
                selectedSlot === "ALL_DAY"
                  ? "bg-[var(--ink)] text-white shadow-sm"
                  : "border border-[color-mix(in_oklab,var(--ink)_10%,transparent)] bg-[var(--surface)] text-[var(--ink)] hover:bg-[var(--paper)]"
              }`}
            >
              <UtensilsCrossed className="h-3.5 w-3.5" />
              <span>Dia completo</span>
            </button>
          </div>

          {/* ALL-DAY 6-SLOT OVERVIEW */}
          {selectedSlot === "ALL_DAY" ? (
            <div className="grid gap-4 sm:grid-cols-2">
              {dailyMenu
                .filter((m) => m.featured)
                .map(({ slot, meta, featured, totalActive }, idx) => {
                  const dish = featured!;
                  return (
                    <article key={slot} className="card group flex flex-col overflow-hidden">
                      <button
                        type="button"
                        onClick={() => {
                          vibrateLight(8);
                          setSelectedDishId(dish.id);
                        }}
                        className="block w-full text-left"
                      >
                        <DishHeroVisual
                          dish={dish}
                          slotLabel={meta.label}
                          isFeaturedToday
                          priority={idx < 2}
                          compact
                        />
                      </button>
                      <div className="flex flex-1 flex-col justify-between gap-3 p-4">
                        <div className="space-y-2">
                          <div className="flex items-center justify-between gap-2 text-[11px] text-[var(--muted)]">
                            <span>{meta.timeWindow}</span>
                            {totalActive > 1 && (
                              <button
                                type="button"
                                onClick={() => setSelectedSlot(slot)}
                                className="font-semibold text-[var(--brand)] hover:underline"
                              >
                                +{totalActive - 1} opção(ões)
                              </button>
                            )}
                          </div>
                          <h3 className="font-heading break-words [overflow-wrap:anywhere] text-xl leading-snug text-[var(--ink)]">
                            {dish.title}
                          </h3>
                          {dish.proteinG != null || dish.carbsG != null || dish.fatG != null ? (
                            <MacroSplitBar
                              proteinG={dish.proteinG ?? 0}
                              carbsG={dish.carbsG ?? 0}
                              fatG={dish.fatG ?? 0}
                            />
                          ) : null}
                        </div>

                        <div className="flex flex-wrap items-center gap-2 pt-1">
                          <button
                            type="button"
                            onClick={() => setSelectedDishId(dish.id)}
                            className="btn btn-primary btn-sm flex-1"
                          >
                            Ver ficha nutricional
                          </button>
                          <button
                            type="button"
                            disabled={loggingDishId === dish.id}
                            onClick={() => handleLogDishToDiary(dish)}
                            className={`btn btn-sm ${
                              loggedEntryByDish[dish.id]
                                ? "border border-emerald-200 bg-emerald-50 text-emerald-800 hover:border-rose-200 hover:bg-rose-50 hover:text-rose-700"
                                : "btn-outline"
                            }`}
                            title={
                              loggedEntryByDish[dish.id]
                                ? "Toque para excluir este registro do diário"
                                : "Registrar no diário de hoje"
                            }
                          >
                            {loggingDishId === dish.id ? (
                              <Loader2 className="h-3.5 w-3.5 animate-spin" />
                            ) : loggedEntryByDish[dish.id] ? (
                              <RotateCcw className="h-3.5 w-3.5" />
                            ) : (
                              <PlusCircle className="h-3.5 w-3.5" />
                            )}
                            {loggedEntryByDish[dish.id] ? "Desfazer" : "Diário"}
                          </button>
                        </div>
                      </div>
                    </article>
                  );
                })}
            </div>
          ) : activeSlotRecommendation?.featured ? (
            /* SINGLE SLOT HERO RECOMMENDATION + ALTERNATIVES */
            <div className="space-y-4">
              {(() => {
                const dish = activeSlotRecommendation.featured;
                const slotMeta = activeSlotRecommendation.meta;
                const hasMacros =
                  dish.proteinG != null || dish.carbsG != null || dish.fatG != null;

                return (
                  <article className="card overflow-hidden">
                    <DishHeroVisual
                      dish={dish}
                      slotLabel={slotMeta.label}
                      isFeaturedToday
                      priority
                    />

                    <div className="space-y-4 p-4 sm:p-6">
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <div className="space-y-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <span
                              className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${slotMeta.accentPillClass}`}
                            >
                              {slotMeta.label} · {slotMeta.timeWindow}
                            </span>
                            {dish.pinned && (
                              <span className="inline-flex items-center gap-1 rounded-full bg-amber-50 px-2.5 py-0.5 text-[11px] font-semibold text-amber-800">
                                <Pin className="h-3 w-3" /> Destaque da nutri
                              </span>
                            )}
                          </div>
                          <h3 className="font-heading break-words [overflow-wrap:anywhere] text-2xl sm:text-3xl leading-tight text-[var(--ink)]">
                            {dish.title}
                          </h3>
                          {dish.authorName && (
                            <p className="text-xs text-[var(--muted)]">
                              Recomendado por {dish.authorName}
                              {dish.servings > 1 ? ` · Rende ${dish.servings} porções` : ""}
                            </p>
                          )}
                        </div>
                      </div>

                      {/* Nutritional Summary Block */}
                      {(hasMacros || dish.fiberG != null || dish.sodiumMg != null) && (
                        <div className="space-y-3 rounded-2xl border border-[color-mix(in_oklab,var(--ink)_7%,transparent)] bg-[var(--paper)]/65 p-3.5 sm:p-4">
                          {hasMacros && (
                            <MacroSplitBar
                              proteinG={dish.proteinG ?? 0}
                              carbsG={dish.carbsG ?? 0}
                              fatG={dish.fatG ?? 0}
                            />
                          )}
                          <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 border-t border-[color-mix(in_oklab,var(--ink)_6%,transparent)] pt-2.5 text-xs text-[var(--muted)] tabular-nums">
                            {dish.energyKcal != null && (
                              <span>
                                Energia: <strong className="text-[var(--ink)]">{Math.round(dish.energyKcal)} kcal</strong>
                              </span>
                            )}
                            {dish.fiberG != null && (
                              <span>
                                Fibras: <strong className="text-[var(--ink)]">{dish.fiberG}g</strong>
                              </span>
                            )}
                            {dish.sodiumMg != null && (
                              <span>
                                Sódio: <strong className="text-[var(--ink)]">{Math.round(dish.sodiumMg)}mg</strong>
                              </span>
                            )}
                            {dish.sugarG != null && (
                              <span>
                                Açúcares: <strong className="text-[var(--ink)]">{dish.sugarG}g</strong>
                              </span>
                            )}
                            {dish.saturatedFatG != null && (
                              <span>
                                Gord. sat.: <strong className="text-[var(--ink)]">{dish.saturatedFatG}g</strong>
                              </span>
                            )}
                            {dish.totalGrams != null && (
                              <span>
                                Peso: <strong className="text-[var(--ink)]">{Math.round(dish.totalGrams)}g</strong>
                              </span>
                            )}
                          </div>
                        </div>
                      )}

                      {/* Tags */}
                      {dish.tags.length > 0 && (
                        <div className="flex flex-wrap gap-1.5">
                          {dish.tags.map((tag) => (
                            <span
                              key={tag}
                              className="rounded-full bg-[color-mix(in_oklab,var(--brand)_9%,transparent)] px-2.5 py-1 text-[11px] font-semibold text-[var(--brand)]"
                            >
                              {tag}
                            </span>
                          ))}
                        </div>
                      )}

                      {/* Clinical tip / description */}
                      <p className="line-clamp-3 whitespace-pre-wrap break-words [overflow-wrap:anywhere] text-sm leading-relaxed text-[var(--ink)]/90">
                        {dish.bodyMd}
                      </p>

                      {/* Ingredient visual strip preview */}
                      {dish.ingredients.length > 0 && (
                        <div className="flex flex-wrap items-center justify-between gap-2.5 rounded-2xl bg-[var(--paper)]/55 px-3 py-2.5 sm:gap-3 sm:px-3.5">
                          <div className="flex min-w-0 flex-1 items-center gap-2.5 sm:gap-3">
                            <div className="shrink-0">
                              <FoodCollageStrip
                                items={dish.ingredients.map((i) => ({
                                  id: i.id,
                                  name: i.label,
                                  imagePath: i.foodImagePath,
                                  category: i.foodCategory,
                                }))}
                                max={4}
                                size="xs"
                              />
                            </div>
                            <p className="min-w-0 flex-1 truncate text-xs font-medium text-[var(--ink)]">
                              {dish.ingredients.length} ingrediente(s) com cálculo nutricional
                            </p>
                          </div>
                          <button
                            type="button"
                            onClick={() => setSelectedDishId(dish.id)}
                            className="shrink-0 text-xs font-semibold text-[var(--brand)] hover:underline"
                          >
                            Ver todos
                          </button>
                        </div>
                      )}

                      {/* Primary & Social Actions */}
                      <div className="flex flex-wrap items-center gap-2 border-t border-[color-mix(in_oklab,var(--ink)_7%,transparent)] pt-3.5">
                        <button
                          type="button"
                          onClick={() => {
                            vibrateLight(8);
                            setSelectedDishId(dish.id);
                          }}
                          className="btn btn-primary btn-sm"
                        >
                          <ChefHat className="h-4 w-4" />
                          Ficha nutricional & preparo
                        </button>

                        <button
                          type="button"
                          disabled={loggingDishId === dish.id}
                          onClick={() => handleLogDishToDiary(dish)}
                          className={`btn btn-sm ${
                            loggedEntryByDish[dish.id]
                              ? "border border-emerald-200 bg-emerald-50 text-emerald-800 hover:border-rose-200 hover:bg-rose-50 hover:text-rose-700"
                              : "btn-outline"
                          }`}
                        >
                          {loggingDishId === dish.id ? (
                            <Loader2 className="h-3.5 w-3.5 animate-spin" />
                          ) : loggedEntryByDish[dish.id] ? (
                            <RotateCcw className="h-3.5 w-3.5" />
                          ) : (
                            <PlusCircle className="h-3.5 w-3.5" />
                          )}
                          {loggedEntryByDish[dish.id] ? "Registrado · Desfazer" : "Registrar no diário"}
                        </button>

                        <div className="flex items-center gap-1.5 sm:ml-auto">
                          <form action={toggleFeedReaction}>
                            <input type="hidden" name="postId" value={dish.id} />
                            <button
                              type="submit"
                              className={`btn btn-sm ${dish.liked ? "btn-primary" : "btn-ghost"}`}
                            >
                              <Heart className={`h-3.5 w-3.5 ${dish.liked ? "fill-current" : ""}`} />
                              <span>{dish.reactionsCount}</span>
                            </button>
                          </form>
                          <form action={toggleFeedBookmark}>
                            <input type="hidden" name="postId" value={dish.id} />
                            <button
                              type="submit"
                              className={`btn btn-sm ${dish.saved ? "btn-primary" : "btn-ghost"}`}
                            >
                              <Bookmark className={`h-3.5 w-3.5 ${dish.saved ? "fill-current" : ""}`} />
                              <span>{dish.saved ? "Salvo" : "Salvar"}</span>
                            </button>
                          </form>
                        </div>
                      </div>

                      <FeedCommentsToggle postId={dish.id} comments={dish.comments} />
                    </div>
                  </article>
                );
              })()}

              {/* Alternatives for the selected meal slot */}
              {activeSlotRecommendation.alternatives.length > 0 && (
                <div className="space-y-3">
                  <div className="flex items-center justify-between">
                    <h3 className="font-heading text-xl text-[var(--ink)]">
                      Outras opções para {activeSlotRecommendation.meta.label.toLowerCase()}
                    </h3>
                    <span className="text-xs text-[var(--muted)]">
                      {activeSlotRecommendation.alternatives.length} no acervo
                    </span>
                  </div>

                  <div className="grid gap-3.5 sm:grid-cols-2 lg:grid-cols-3">
                    {activeSlotRecommendation.alternatives.map((alt) => (
                      <article
                        key={alt.id}
                        className="card card-interactive flex flex-col overflow-hidden"
                      >
                        <button
                          type="button"
                          onClick={() => {
                            vibrateLight(8);
                            setSelectedDishId(alt.id);
                          }}
                          className="block w-full text-left"
                        >
                          <DishHeroVisual
                            dish={alt}
                            slotLabel={activeSlotRecommendation.meta.shortLabel}
                            compact
                          />
                          <div className="space-y-2 p-3.5">
                            <h4 className="font-heading line-clamp-2 break-words [overflow-wrap:anywhere] text-lg leading-snug text-[var(--ink)]">
                              {alt.title}
                            </h4>
                            <div className="flex flex-wrap items-center gap-2 text-[11px] font-medium text-[var(--muted)] tabular-nums">
                              {alt.proteinG != null && (
                                <span className="inline-flex items-center gap-1">
                                  <span className="h-2 w-2 rounded-full bg-emerald-500" />
                                  P {alt.proteinG}g
                                </span>
                              )}
                              {alt.carbsG != null && (
                                <span className="inline-flex items-center gap-1">
                                  <span className="h-2 w-2 rounded-full bg-amber-400" />
                                  C {alt.carbsG}g
                                </span>
                              )}
                              {alt.fatG != null && (
                                <span className="inline-flex items-center gap-1">
                                  <span className="h-2 w-2 rounded-full bg-rose-400" />
                                  G {alt.fatG}g
                                </span>
                              )}
                            </div>
                          </div>
                        </button>

                        <div className="mt-auto flex items-center justify-between gap-2 border-t border-[color-mix(in_oklab,var(--ink)_6%,transparent)] px-3.5 py-2.5">
                          <button
                            type="button"
                            onClick={() => setSelectedDishId(alt.id)}
                            className="text-xs font-semibold text-[var(--brand)] hover:underline"
                          >
                            Ver ficha
                          </button>
                          <button
                            type="button"
                            disabled={loggingDishId === alt.id}
                            onClick={() => handleLogDishToDiary(alt)}
                            className="inline-flex items-center gap-1 text-xs font-semibold text-[var(--ink)] hover:text-[var(--brand)]"
                          >
                            {loggingDishId === alt.id ? (
                              <Loader2 className="h-3.5 w-3.5 animate-spin" />
                            ) : (
                              <PlusCircle className="h-3.5 w-3.5" />
                            )}
                            Diário
                          </button>
                        </div>
                      </article>
                    ))}
                  </div>
                </div>
              )}
            </div>
          ) : (
            <div className="card flex flex-col items-center justify-center px-6 py-10 text-center">
              <UtensilsCrossed className="mb-2 h-6 w-6 text-[var(--muted)]" />
              <p className="text-sm font-semibold text-[var(--ink)]">
                Ainda não há pratos cadastrados para{" "}
                {activeSlotRecommendation?.meta.label.toLowerCase() || "esta refeição"}.
              </p>
              <p className="mt-1 text-xs text-[var(--muted)]">
                Explore as outras refeições acima ou veja o dia completo.
              </p>
              <button
                type="button"
                onClick={() => setSelectedSlot("ALL_DAY")}
                className="btn btn-ghost btn-sm mt-3"
              >
                Ver todas as refeições de hoje
              </button>
            </div>
          )}
        </section>
      )}

      {/* SECTION 2: CLINIC GENERAL FEED (TIPS, RECIPES, VIDEOS, NOTICES & SAVED) */}
      {(generalPosts.length > 0 || generalFilter === "SAVED") && (
        <section className="space-y-4 border-t border-[color-mix(in_oklab,var(--ink)_8%,transparent)] pt-6">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="font-heading text-2xl text-[var(--ink)]">
                {generalFilter === "SAVED" ? "Seus itens salvos" : "Dicas, receitas & avisos da clínica"}
              </h2>
              <p className="text-xs text-[var(--muted)]">
                Conteúdos complementares publicados pela nutricionista.
              </p>
            </div>
          </div>

          {/* Category Filter Pills */}
          <div
            className="no-scrollbar flex items-center gap-2 overflow-x-auto pb-0.5"
            role="tablist"
            aria-label="Filtrar publicações da clínica"
          >
            {GENERAL_FILTERS.filter(
              (f) => f.id === "ALL" || f.id === "SAVED" || generalCounts[f.id] > 0,
            ).map((f) => {
              const active = generalFilter === f.id;
              return (
                <button
                  key={f.id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => {
                    vibrateLight(8);
                    setGeneralFilter(f.id);
                    setVisibleCount(GENERAL_PAGE_STEP);
                  }}
                  className={`inline-flex shrink-0 items-center gap-1.5 rounded-full px-3.5 py-2 text-xs font-semibold transition active:scale-95 ${
                    active
                      ? "bg-[var(--brand)] text-white shadow-xs"
                      : "border border-[color-mix(in_oklab,var(--ink)_10%,transparent)] bg-[var(--surface)] text-[var(--ink)] hover:bg-[var(--paper)]"
                  }`}
                >
                  <span>{f.label}</span>
                  <span
                    className={`rounded-full px-1.5 py-0.5 text-[10px] leading-none tabular-nums ${
                      active ? "bg-white/20 text-white" : "bg-[var(--paper)] text-[var(--muted)]"
                    }`}
                  >
                    {generalCounts[f.id]}
                  </span>
                </button>
              );
            })}
          </div>

          {visibleGeneralPosts.length === 0 ? (
            <div className="card space-y-2 p-8 text-center">
              <p className="text-sm font-medium text-[var(--ink)]">
                {generalFilter === "SAVED"
                  ? "Você ainda não salvou nenhum prato ou publicação."
                  : "Nenhuma publicação neste filtro."}
              </p>
              <button
                type="button"
                onClick={() => setGeneralFilter("ALL")}
                className="btn btn-ghost btn-sm"
              >
                Ver todas as publicações
              </button>
            </div>
          ) : (
            <div className="space-y-4">
              {renderedGeneralPosts.map((p, idx) => {
                const cfg = KIND_CONFIG[p.kind] || KIND_CONFIG.TIP;
                const KindIcon = cfg.Icon;
                const isDish = p.kind === "DISH";
                const slotMeta = p.mealSlot ? MEAL_SLOT_MAP[p.mealSlot] : null;

                return (
                  <article key={p.id} className="card overflow-hidden">
                    {p.coverPath ? (
                      <div className="relative aspect-[16/9] max-h-80 w-full bg-[var(--paper)]">
                        <OptimizedImage
                          src={p.coverPath}
                          alt={p.title}
                          width={800}
                          fit="cover"
                          priority={dishPosts.length === 0 && idx === 0}
                          zoomable
                          caption={p.title}
                          className="h-full w-full"
                        />
                        <div className="pointer-events-none absolute inset-x-0 top-0 flex flex-wrap items-center justify-between gap-2 p-3 sm:p-3.5">
                          <span className="glass-badge inline-flex max-w-full items-center gap-1.5 rounded-full px-3 py-1 text-[11px] font-semibold uppercase tracking-wide">
                            {p.pinned && <Pin className="h-3 w-3 shrink-0" />}
                            <KindIcon className="h-3 w-3 shrink-0" />
                            <span className="truncate">{slotMeta ? slotMeta.label : cfg.label}</span>
                          </span>
                          <span className="glass-badge shrink-0 rounded-full px-2.5 py-1 text-[11px] font-medium">
                            {p.createdAtLabel}
                          </span>
                        </div>
                      </div>
                    ) : (
                      <div
                        className={`bg-gradient-to-r ${cfg.stripClass} border-b border-[color-mix(in_oklab,var(--ink)_6%,transparent)] px-3.5 py-3 sm:px-6`}
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                          <span
                            className={`inline-flex max-w-full items-center gap-1.5 rounded-full border px-2.5 py-0.5 font-semibold uppercase tracking-wide ${cfg.pillClass}`}
                          >
                            {p.pinned && <Pin className="h-3 w-3 shrink-0" />}
                            <KindIcon className="h-3 w-3 shrink-0" />
                            <span className="truncate">{slotMeta ? slotMeta.label : cfg.label}</span>
                          </span>
                          <span className="shrink-0 text-[var(--muted)]">{p.createdAtLabel}</span>
                        </div>
                      </div>
                    )}

                    <div className="space-y-3.5 p-4 sm:p-6">
                      <div className="min-w-0">
                        <h3 className="font-heading break-words [overflow-wrap:anywhere] text-2xl leading-snug text-[var(--ink)]">
                          {p.title}
                        </h3>
                        {p.authorName && (
                          <p className="mt-0.5 break-words text-xs text-[var(--muted)]">Por {p.authorName}</p>
                        )}
                      </div>

                      {isDish && p.energyKcal != null && (
                        <div className="flex flex-wrap items-center gap-2 text-xs font-semibold tabular-nums text-[var(--ink)]">
                          <span className="rounded-full bg-[var(--paper)] px-2.5 py-1">
                            {Math.round(p.energyKcal)} kcal
                          </span>
                          {p.proteinG != null && <span>Prot {p.proteinG}g</span>}
                          {p.carbsG != null && <span>Carb {p.carbsG}g</span>}
                          {p.fatG != null && <span>Gord {p.fatG}g</span>}
                          <button
                            type="button"
                            onClick={() => setSelectedDishId(p.id)}
                            className="ml-auto text-[var(--brand)] hover:underline"
                          >
                            Abrir ficha completa
                          </button>
                        </div>
                      )}

                      <p className="whitespace-pre-wrap break-words [overflow-wrap:anywhere] text-sm leading-relaxed text-[var(--ink)]/90">
                        {p.bodyMd}
                      </p>

                      {p.videoUrl && /^https:\/\//i.test(p.videoUrl) && (
                        <a
                          href={p.videoUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="btn btn-ghost btn-sm"
                        >
                          <PlayCircle className="h-4 w-4" />
                          Assistir vídeo
                        </a>
                      )}

                      <div className="flex flex-wrap items-center gap-2 border-t border-[color-mix(in_oklab,var(--ink)_7%,transparent)] pt-3">
                        <form action={toggleFeedReaction}>
                          <input type="hidden" name="postId" value={p.id} />
                          <button
                            type="submit"
                            className={`btn btn-sm ${p.liked ? "btn-primary" : "btn-ghost"}`}
                          >
                            <Heart className={`h-3.5 w-3.5 ${p.liked ? "fill-current" : ""}`} />
                            <span>{p.reactionsCount}</span>
                          </button>
                        </form>
                        <form action={toggleFeedBookmark}>
                          <input type="hidden" name="postId" value={p.id} />
                          <button
                            type="submit"
                            className={`btn btn-sm ${p.saved ? "btn-primary" : "btn-outline"}`}
                          >
                            <Bookmark className={`h-3.5 w-3.5 ${p.saved ? "fill-current" : ""}`} />
                            <span>{p.saved ? "Salvo" : "Salvar"}</span>
                          </button>
                        </form>
                      </div>

                      <FeedCommentsToggle postId={p.id} comments={p.comments} />
                    </div>
                  </article>
                );
              })}
              {canLoadMoreFeed && (
                <div className="flex justify-center pt-2">
                  <button
                    type="button"
                    onClick={() => void handleLoadMorePosts()}
                    disabled={loadingMore}
                    className="btn btn-ghost btn-sm"
                  >
                    {loadingMore && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                    <span>{loadingMore ? "Carregando…" : "Carregar mais publicações"}</span>
                  </button>
                </div>
              )}
            </div>
          )}
        </section>
      )}

      {/* FULL DISH NUTRITION & INGREDIENTS MODAL */}
      <ResponsiveDialog
        open={Boolean(selectedDish)}
        onClose={() => setSelectedDishId(null)}
        variant="drawer"
        size="lg"
        title={selectedDish?.title || "Ficha nutricional"}
        description={
          selectedDish?.mealSlot
            ? `${MEAL_SLOT_MAP[selectedDish.mealSlot].label}${selectedDish.portionLabel ? ` · ${selectedDish.portionLabel}` : ""}`
            : selectedDish?.portionLabel || undefined
        }
      >
        {selectedDish && (
          <div className="space-y-5">
            {selectedDish.coverPath && (
              <div className="overflow-hidden rounded-2xl bg-[var(--paper)] aspect-[16/10]">
                <OptimizedImage
                  src={selectedDish.coverPath}
                  alt={selectedDish.title}
                  width={800}
                  fit="cover"
                  zoomable
                  caption={selectedDish.title}
                  className="h-full w-full"
                />
              </div>
            )}

            {/* Quick metadata pills */}
            <div className="flex flex-wrap items-center gap-2 text-xs">
              {selectedDish.mealSlot && (
                <span
                  className={`rounded-full border px-2.5 py-1 font-semibold ${
                    MEAL_SLOT_MAP[selectedDish.mealSlot].accentPillClass
                  }`}
                >
                  {MEAL_SLOT_MAP[selectedDish.mealSlot].label}
                </span>
              )}
              {selectedDish.prepTimeMin != null && (
                <span className="inline-flex items-center gap-1 rounded-full bg-[var(--paper)] px-2.5 py-1 font-medium text-[var(--ink)]">
                  <Clock className="h-3.5 w-3.5 text-[var(--brand)]" />
                  {selectedDish.prepTimeMin} min
                </span>
              )}
              {selectedDish.portionLabel && (
                <span className="rounded-full bg-[var(--paper)] px-2.5 py-1 font-medium text-[var(--ink)]">
                  {selectedDish.portionLabel}
                </span>
              )}
              {selectedDish.servings > 1 && (
                <span className="rounded-full bg-[var(--paper)] px-2.5 py-1 font-medium text-[var(--muted)]">
                  Rende {selectedDish.servings} porções
                </span>
              )}
            </div>

            {/* Complete Nutrition Facts Panel */}
            <div className="space-y-3.5 rounded-2xl border border-[color-mix(in_oklab,var(--ink)_10%,transparent)] bg-[var(--paper)]/60 p-3.5 sm:p-4">
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <h4 className="font-heading text-lg text-[var(--ink)]">Informação Nutricional</h4>
                <span className="text-[11px] font-medium text-[var(--muted)]">
                  Por porção{selectedDish.totalGrams ? ` (${Math.round(selectedDish.totalGrams)}g)` : ""}
                </span>
              </div>

              <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
                <div className="rounded-xl bg-[var(--surface)] p-3 text-center shadow-2xs">
                  <p className="text-[10px] font-bold uppercase tracking-wider text-[var(--muted)]">Energia</p>
                  <p className="mt-0.5 font-heading text-2xl text-[var(--ink)] tabular-nums">
                    {selectedDish.energyKcal != null ? Math.round(selectedDish.energyKcal) : "—"}
                  </p>
                  <p className="text-[10px] text-[var(--muted)]">kcal</p>
                </div>
                <div className="rounded-xl bg-[var(--surface)] p-3 text-center shadow-2xs">
                  <p className="text-[10px] font-bold uppercase tracking-wider text-emerald-700">Proteínas</p>
                  <p className="mt-0.5 font-heading text-2xl text-[var(--ink)] tabular-nums">
                    {selectedDish.proteinG != null ? `${selectedDish.proteinG}g` : "—"}
                  </p>
                </div>
                <div className="rounded-xl bg-[var(--surface)] p-3 text-center shadow-2xs">
                  <p className="text-[10px] font-bold uppercase tracking-wider text-amber-700">Carboidratos</p>
                  <p className="mt-0.5 font-heading text-2xl text-[var(--ink)] tabular-nums">
                    {selectedDish.carbsG != null ? `${selectedDish.carbsG}g` : "—"}
                  </p>
                </div>
                <div className="rounded-xl bg-[var(--surface)] p-3 text-center shadow-2xs">
                  <p className="text-[10px] font-bold uppercase tracking-wider text-rose-700">Gorduras</p>
                  <p className="mt-0.5 font-heading text-2xl text-[var(--ink)] tabular-nums">
                    {selectedDish.fatG != null ? `${selectedDish.fatG}g` : "—"}
                  </p>
                </div>
              </div>

              {(selectedDish.proteinG != null ||
                selectedDish.carbsG != null ||
                selectedDish.fatG != null) && (
                <MacroSplitBar
                  proteinG={selectedDish.proteinG ?? 0}
                  carbsG={selectedDish.carbsG ?? 0}
                  fatG={selectedDish.fatG ?? 0}
                />
              )}

              {(selectedDish.fiberG != null ||
                selectedDish.sodiumMg != null ||
                selectedDish.saturatedFatG != null ||
                selectedDish.sugarG != null) && (
                <div className="grid grid-cols-2 gap-2 border-t border-[color-mix(in_oklab,var(--ink)_8%,transparent)] pt-3 text-xs sm:grid-cols-4">
                  <div className="flex justify-between rounded-lg bg-[var(--surface)]/70 px-2.5 py-1.5 sm:flex-col sm:text-center">
                    <span className="text-[var(--muted)]">Fibras</span>
                    <strong className="text-[var(--ink)] tabular-nums">
                      {selectedDish.fiberG != null ? `${selectedDish.fiberG}g` : "—"}
                    </strong>
                  </div>
                  <div className="flex justify-between rounded-lg bg-[var(--surface)]/70 px-2.5 py-1.5 sm:flex-col sm:text-center">
                    <span className="text-[var(--muted)]">Sódio</span>
                    <strong className="text-[var(--ink)] tabular-nums">
                      {selectedDish.sodiumMg != null ? `${Math.round(selectedDish.sodiumMg)}mg` : "—"}
                    </strong>
                  </div>
                  <div className="flex justify-between rounded-lg bg-[var(--surface)]/70 px-2.5 py-1.5 sm:flex-col sm:text-center">
                    <span className="text-[var(--muted)]">Gord. sat.</span>
                    <strong className="text-[var(--ink)] tabular-nums">
                      {selectedDish.saturatedFatG != null ? `${selectedDish.saturatedFatG}g` : "—"}
                    </strong>
                  </div>
                  <div className="flex justify-between rounded-lg bg-[var(--surface)]/70 px-2.5 py-1.5 sm:flex-col sm:text-center">
                    <span className="text-[var(--muted)]">Açúcares</span>
                    <strong className="text-[var(--ink)] tabular-nums">
                      {selectedDish.sugarG != null ? `${selectedDish.sugarG}g` : "—"}
                    </strong>
                  </div>
                </div>
              )}
            </div>

            {/* Ingredients List */}
            {selectedDish.ingredients.length > 0 && (
              <div className="space-y-2.5">
                <h4 className="font-heading text-lg text-[var(--ink)]">
                  Ingredientes ({selectedDish.ingredients.length})
                </h4>
                <div className="divide-y divide-[color-mix(in_oklab,var(--ink)_7%,transparent)] rounded-2xl border border-[color-mix(in_oklab,var(--ink)_8%,transparent)] bg-[var(--surface)]">
                  {selectedDish.ingredients.map((ing) => (
                    <div key={ing.id} className="flex items-start gap-2.5 px-3 py-2.5 text-xs sm:items-center sm:gap-3 sm:px-3.5">
                      <FoodThumbnail
                        src={ing.foodImagePath}
                        alt={ing.label}
                        category={ing.foodCategory}
                        size="xs"
                      />
                      <div className="min-w-0 flex-1">
                        <p className="break-words font-semibold leading-snug text-[var(--ink)]">{ing.label}</p>
                        <p className="mt-0.5 break-words text-[11px] leading-snug text-[var(--muted)]">
                          {ing.measureLabel
                            ? `${ing.quantity} × ${ing.measureLabel} (${Math.round(ing.grams)}g)`
                            : `${Math.round(ing.grams)}g`}
                        </p>
                      </div>
                      <div className="shrink-0 text-right tabular-nums">
                        <p className="font-bold text-[var(--ink)]">{Math.round(ing.energyKcal)} kcal</p>
                        <p className="text-[10px] text-[var(--muted)]">
                          P {ing.proteinG}g · C {ing.carbsG}g · G {ing.fatG}g
                        </p>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Preparation & Tip */}
            <div className="space-y-2">
              <h4 className="font-heading text-lg text-[var(--ink)]">Preparo & orientação da nutri</h4>
              <p className="whitespace-pre-wrap break-words [overflow-wrap:anywhere] text-sm leading-relaxed text-[var(--ink)]/90">
                {selectedDish.bodyMd}
              </p>
            </div>

            {selectedDish.tags.length > 0 && (
              <div className="flex flex-wrap gap-1.5">
                {selectedDish.tags.map((tag) => (
                  <span
                    key={tag}
                    className="rounded-full bg-[color-mix(in_oklab,var(--brand)_10%,transparent)] px-2.5 py-1 text-xs font-medium text-[var(--brand)]"
                  >
                    {tag}
                  </span>
                ))}
              </div>
            )}

            {selectedDish.videoUrl && /^https:\/\//i.test(selectedDish.videoUrl) && (
              <a
                href={selectedDish.videoUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="btn btn-outline btn-sm w-full"
              >
                <PlayCircle className="h-4 w-4" />
                Assistir vídeo de preparo
              </a>
            )}

            {/* Action Bar */}
            <div className="flex flex-wrap items-center gap-2 border-t border-[color-mix(in_oklab,var(--ink)_8%,transparent)] pt-4">
              <button
                type="button"
                disabled={loggingDishId === selectedDish.id}
                onClick={() => handleLogDishToDiary(selectedDish)}
                className={`btn btn-sm flex-1 ${
                  loggedEntryByDish[selectedDish.id]
                    ? "border border-emerald-200 bg-emerald-50 text-emerald-800 hover:border-rose-200 hover:bg-rose-50 hover:text-rose-700"
                    : "btn-primary"
                }`}
              >
                {loggingDishId === selectedDish.id ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : loggedEntryByDish[selectedDish.id] ? (
                  <RotateCcw className="h-4 w-4" />
                ) : (
                  <PlusCircle className="h-4 w-4" />
                )}
                {loggedEntryByDish[selectedDish.id]
                  ? "Registrado · Desfazer registro"
                  : "Registrar no diário de hoje"}
              </button>

              <form action={toggleFeedReaction}>
                <input type="hidden" name="postId" value={selectedDish.id} />
                <button
                  type="submit"
                  className={`btn btn-sm ${selectedDish.liked ? "btn-primary" : "btn-ghost"}`}
                >
                  <Heart className={`h-3.5 w-3.5 ${selectedDish.liked ? "fill-current" : ""}`} />
                  <span>{selectedDish.reactionsCount}</span>
                </button>
              </form>

              <form action={toggleFeedBookmark}>
                <input type="hidden" name="postId" value={selectedDish.id} />
                <button
                  type="submit"
                  className={`btn btn-sm ${selectedDish.saved ? "btn-primary" : "btn-outline"}`}
                >
                  <Bookmark className={`h-3.5 w-3.5 ${selectedDish.saved ? "fill-current" : ""}`} />
                  <span>{selectedDish.saved ? "Salvo" : "Salvar"}</span>
                </button>
              </form>
            </div>

            <FeedCommentsToggle
              postId={selectedDish.id}
              comments={selectedDish.comments}
              defaultOpen={selectedDish.comments.length > 0}
            />
          </div>
        )}
      </ResponsiveDialog>
    </div>
  );
}
