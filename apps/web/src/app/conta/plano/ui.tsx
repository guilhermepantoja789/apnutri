"use client";

import { useEffect, useState } from "react";
import {
  Check,
  ArrowLeftRight,
  ShoppingCart,
  ChefHat,
  UtensilsCrossed,
  Share2,
  Sun,
  Clock,
  X,
  RotateCcw,
  Droplets,
  Flame,
  CalendarDays,
  Layers,
  ListChecks,
  BookOpenText,
} from "lucide-react";
import { requestWakeLock, shareContent, vibrateLight, type WakeLockSentinel } from "@/lib/device";
import { FoodThumbnail } from "@/components/food-thumbnail";
import { FoodCollageStrip, MacroSplitBar } from "@/components/visual-rings";
import { PdfActionButton } from "@/components/pdf-action-button";
import { ResponsiveDialog } from "@/components/ui/responsive-dialog";
import { formatPortionsLabel, type EquivalentGroupFoodExample } from "@/lib/equivalent-groups";
import {
  formatQuantityPtBr,
  formatShoppingBreakdown,
  formatWeekdaysLabel,
  getPlanVariantDisplayName,
} from "@/lib/meal-plan-utils";

export interface ShoppingGroup {
  category: string;
  items: Array<{
    foodId: string;
    name: string;
    displayAmount: string;
    imagePath?: string | null;
    category?: string | null;
  }>;
}

export interface ViewerPlanVariant {
  id: string;
  title: string;
  variantLabel?: string | null;
  weekdays?: number[];
  displayOrder?: number;
  notes?: string | null;
  bodyMd?: string | null;
  filePath?: string | null;
  waterMl?: number | null;
  summary: { kcal: number; proteinG: number; carbsG: number; fatG: number; fiberG: number } | null;
  shopping: ShoppingGroup[];
  recipes: Array<{ title: string; prepTimeMin: number; ingredients: string[]; steps: string[]; tip?: string }>;
  meals: Array<{
    id: string;
    name: string;
    time?: string | null;
    notes?: string | null;
    kcal?: number;
    items: Array<{
      id: string;
      mode?: "QUANTITATIVE" | "EQUIVALENT_GROUP" | "QUALITATIVE";
      foodId?: string | null;
      foodName: string;
      foodImagePath?: string | null;
      foodCategory?: string | null;
      substitutionGroupName?: string | null;
      equivalentOptions?: EquivalentGroupFoodExample[];
      qualitativeText?: string | null;
      measureId?: string | null;
      measureLabel?: string | null;
      quantity: number;
      grams: number;
      kcal?: number;
      notes?: string | null;
      substitutions: Array<{
        id: string;
        foodName: string;
        foodImagePath?: string | null;
        foodCategory?: string | null;
        measureLabel?: string | null;
        quantity: number;
        grams: number;
      }>;
    }>;
  }>;
}

export function PatientPlanViewer({
  plans,
  defaultPlanId,
  consolidatedShopping,
  shoppingBreakdown,
}: {
  plans: ViewerPlanVariant[];
  defaultPlanId: string;
  consolidatedShopping: ShoppingGroup[];
  shoppingBreakdown: Array<{ planId: string; label: string; days: number }>;
}) {
  const [selectedPlanId, setSelectedPlanId] = useState(defaultPlanId);
  const [tab, setTab] = useState<"meals" | "shopping" | "recipes">("meals");
  const [shoppingScope, setShoppingScope] = useState<"consolidated" | "single">("consolidated");
  const [checkedShop, setCheckedShop] = useState<Record<string, boolean>>({});
  const [doneMeals, setDoneMeals] = useState<Record<string, boolean>>({});
  const [loggedMealEntryIds, setLoggedMealEntryIds] = useState<Record<string, string[]>>({});
  const [doneRecipeSteps, setDoneRecipeSteps] = useState<Record<string, boolean>>({});
  const [subItem, setSubItem] = useState<ViewerPlanVariant["meals"][number]["items"][number] | null>(null);
  const [wakeLock, setWakeLock] = useState<WakeLockSentinel | null>(null);
  const [toast, setToast] = useState("");
  const [loggingMealId, setLoggingMealId] = useState<string | null>(null);

  const hasMultiplePlans = plans.length > 1;
  const plan = plans.find((p) => p.id === selectedPlanId) || plans[0];
  const summary = plan.summary;
  const activeShopping =
    hasMultiplePlans && shoppingScope === "consolidated" ? consolidatedShopping : plan.shopping;
  const shopStorageKey =
    hasMultiplePlans && shoppingScope === "consolidated"
      ? `apnutri_shop_consolidated_${plans.map((p) => p.id).join("_")}`
      : `apnutri_shop_${plan.id}`;
  const breakdownText = formatShoppingBreakdown(shoppingBreakdown);

  useEffect(() => {
    fetch("/api/patient/plan-snapshot").catch(() => null);
  }, []);

  useEffect(() => {
    try {
      const saved = localStorage.getItem(shopStorageKey);
      setCheckedShop(saved ? JSON.parse(saved) : {});
    } catch {
      setCheckedShop({});
    }
  }, [shopStorageKey]);

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(""), 3500);
    return () => clearTimeout(t);
  }, [toast]);

  useEffect(() => {
    if (!subItem) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setSubItem(null);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [subItem]);

  function toggleShop(foodId: string) {
    vibrateLight(10);
    setCheckedShop((prev) => {
      const next = { ...prev, [foodId]: !prev[foodId] };
      try {
        localStorage.setItem(shopStorageKey, JSON.stringify(next));
      } catch {
        /* ignore */
      }
      return next;
    });
  }

  function clearShopChecks() {
    vibrateLight(12);
    setCheckedShop({});
    try {
      localStorage.removeItem(shopStorageKey);
    } catch {
      /* ignore */
    }
  }

  function toggleRecipeStep(key: string) {
    vibrateLight(8);
    setDoneRecipeSteps((prev) => ({ ...prev, [key]: !prev[key] }));
  }

  async function logMealDone(meal: ViewerPlanVariant["meals"][number]) {
    if (loggingMealId) return;
    setLoggingMealId(meal.id);
    vibrateLight([18, 36, 18]);
    try {
      const createdIds: string[] = [];
      const quantitativeItems = meal.items.filter(
        (it) => (!it.mode || it.mode === "QUANTITATIVE") && Boolean(it.foodId),
      );
      for (const it of quantitativeItems) {
        const res = await fetch("/api/diary", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            type: "food",
            mealName: meal.name,
            foodId: it.foodId,
            measureId: it.measureId,
            quantity: it.quantity,
            grams: it.grams,
            source: "PLAN",
          }),
        });
        if (res.ok) {
          const data = await res.json().catch(() => null);
          if (data?.entry?.id) createdIds.push(data.entry.id);
        }
      }
      setLoggedMealEntryIds((prev) => ({ ...prev, [meal.id]: createdIds }));
      setDoneMeals((prev) => ({ ...prev, [meal.id]: true }));
      setToast(
        quantitativeItems.length > 0
          ? `"${meal.name}" registrada no Diário de hoje! Toque novamente para desfazer.`
          : `"${meal.name}" marcada como concluída!`,
      );
    } finally {
      setLoggingMealId(null);
    }
  }

  async function undoMealDone(meal: ViewerPlanVariant["meals"][number]) {
    if (loggingMealId) return;
    const ids = loggedMealEntryIds[meal.id] || [];
    setLoggingMealId(meal.id);
    vibrateLight(12);
    try {
      const todayIso = new Date().toISOString().slice(0, 10);
      const query =
        ids.length > 0
          ? `ids=${encodeURIComponent(ids.join(","))}`
          : `mealName=${encodeURIComponent(meal.name)}&date=${encodeURIComponent(todayIso)}`;
      const res = await fetch(`/api/diary?${query}`, { method: "DELETE" });
      if (!res.ok) {
        setToast("Não foi possível desfazer o registro desta refeição.");
        return;
      }
      setDoneMeals((prev) => {
        const next = { ...prev };
        delete next[meal.id];
        return next;
      });
      setLoggedMealEntryIds((prev) => {
        const next = { ...prev };
        delete next[meal.id];
        return next;
      });
      setToast(`Registro de "${meal.name}" excluído do Diário.`);
    } finally {
      setLoggingMealId(null);
    }
  }

  async function shareShoppingList() {
    const header =
      hasMultiplePlans && shoppingScope === "consolidated" && breakdownText
        ? `Lista semanal (${breakdownText})\n\n`
        : "";
    const text =
      header +
      activeShopping
        .map((g) => `${g.category}:\n${g.items.map((i) => `- ${i.name} (${i.displayAmount})`).join("\n")}`)
        .join("\n\n");
    const status = await shareContent({
      title:
        hasMultiplePlans && shoppingScope === "consolidated"
          ? "Lista de compras semanal (consolidada)"
          : `Lista de compras — ${plan.title}`,
      text,
    });
    if (status === "copied") setToast("Lista copiada para a área de transferência!");
    else if (status === "shared") setToast("Lista compartilhada!");
  }

  async function toggleWakeLock() {
    vibrateLight(10);
    if (wakeLock) {
      await wakeLock.release();
      setWakeLock(null);
      setToast("Bloqueio automático de tela restaurado.");
    } else {
      const lock = await requestWakeLock();
      if (lock) {
        setWakeLock(lock);
        setToast("Tela mantida acesa enquanto você cozinha!");
      } else {
        setToast("Seu navegador não suporta manter a tela acesa.");
      }
    }
  }

  const totalShopItems = activeShopping.reduce((acc, g) => acc + g.items.length, 0);
  const checkedShopCount = activeShopping.reduce(
    (acc, g) => acc + g.items.filter((i) => checkedShop[i.foodId]).length,
    0,
  );
  const shopPct = totalShopItems > 0 ? Math.round((checkedShopCount / totalShopItems) * 100) : 0;

  return (
    <div className="space-y-4">
      {/* Fast 1-Tap Variant Switcher (only shown when patient has >1 active plan) */}
      {hasMultiplePlans && (
        <div
          className="no-scrollbar flex items-stretch gap-2 overflow-x-auto pb-1"
          role="tablist"
          aria-label="Variações do plano alimentar"
        >
          {plans.map((variant) => {
            const isSelected = variant.id === plan.id;
            const isTodayDefault = variant.id === defaultPlanId;
            const label = getPlanVariantDisplayName(variant);
            const daysText = formatWeekdaysLabel(variant.weekdays);
            return (
              <button
                key={variant.id}
                type="button"
                role="tab"
                aria-selected={isSelected}
                onClick={() => {
                  vibrateLight(10);
                  setSelectedPlanId(variant.id);
                }}
                className={`flex min-w-[148px] shrink-0 flex-col items-start justify-between gap-1 rounded-2xl border px-3.5 py-2.5 text-left transition active:scale-[0.98] ${
                  isSelected
                    ? "border-[var(--brand)] bg-[var(--brand)] text-white shadow-sm"
                    : "border-[color-mix(in_oklab,var(--ink)_10%,transparent)] bg-[var(--surface)] text-[var(--ink)] hover:border-[var(--brand)]/50"
                }`}
              >
                <div className="flex w-full items-center justify-between gap-2">
                  <span className="line-clamp-1 text-xs font-bold">{label}</span>
                  {isTodayDefault && (
                    <span
                      className={`shrink-0 rounded-full px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-wider ${
                        isSelected ? "bg-white/20 text-white" : "bg-emerald-100 text-emerald-800"
                      }`}
                    >
                      Hoje
                    </span>
                  )}
                </div>
                <span
                  className={`inline-flex items-center gap-1 text-[10px] font-medium ${
                    isSelected ? "text-white/85" : "text-[var(--muted)]"
                  }`}
                >
                  <CalendarDays className="h-3 w-3 shrink-0" />
                  <span className="truncate">{daysText}</span>
                </span>
              </button>
            );
          })}
        </div>
      )}

      {/* Plan Header & Visual Macro Breakdown */}
      <div className="card relative overflow-hidden p-4 sm:p-5 space-y-4">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -right-12 -top-12 h-32 w-32 rounded-full bg-[var(--brand)]/8 blur-2xl"
        />

        <div className="relative flex items-start justify-between gap-3">
          <div className="min-w-0 flex-1 space-y-1">
            {(plan.variantLabel || (plan.weekdays && plan.weekdays.length > 0)) && (
              <div className="flex flex-wrap items-center gap-1.5">
                {plan.variantLabel && (
                  <span className="inline-flex items-center gap-1 rounded-full bg-[color-mix(in_oklab,var(--brand)_12%,transparent)] px-2.5 py-0.5 text-[10px] font-bold text-[var(--brand)]">
                    <Layers className="h-3 w-3" />
                    {plan.variantLabel}
                  </span>
                )}
                {plan.weekdays && plan.weekdays.length > 0 && (
                  <span className="inline-flex items-center gap-1 rounded-full bg-[var(--paper)] px-2.5 py-0.5 text-[10px] font-semibold text-[var(--muted)]">
                    <CalendarDays className="h-3 w-3 text-[var(--accent)]" />
                    {formatWeekdaysLabel(plan.weekdays)}
                  </span>
                )}
              </div>
            )}
            <h2 className="font-heading break-words [overflow-wrap:anywhere] text-2xl leading-tight text-[var(--ink)]">
              {plan.title}
            </h2>
            {plan.notes && (
              <p className="mt-1 whitespace-pre-wrap break-words [overflow-wrap:anywhere] text-xs leading-relaxed text-[var(--muted)]">
                {plan.notes}
              </p>
            )}
          </div>
          <div className="flex shrink-0 flex-wrap items-center gap-1.5">
            {hasMultiplePlans && (
              <PdfActionButton
                href="/api/meal-plans/consolidated/pdf"
                shareTitle="Planejamento alimentar completo"
                label="PDF completo"
                className="btn btn-outline btn-sm shrink-0"
                iconClassName="h-3.5 w-3.5"
                title="Baixar PDF consolidado com todas as variações e lista de compras semanal"
                onStatus={(s) => setToast(s.message)}
              />
            )}
            <PdfActionButton
              href={`/api/meal-plans/${plan.id}/pdf`}
              shareTitle={plan.title}
              className="btn btn-ghost btn-sm shrink-0"
              iconClassName="h-4 w-4"
              title="Baixar PDF desta variação"
              onStatus={(s) => setToast(s.message)}
            />
          </div>
        </div>

        {summary && plan.meals.length > 0 && (
          <div className="relative space-y-3">
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
              <div className="rounded-2xl bg-[color-mix(in_oklab,var(--brand)_8%,var(--paper))] px-3 py-2.5">
                <p className="flex items-center gap-1 text-[10px] font-bold uppercase tracking-wider text-[var(--brand)]">
                  <Flame className="h-3 w-3" />
                  Energia
                </p>
                <p className="font-heading mt-0.5 text-lg leading-tight text-[var(--ink)] tabular-nums">
                  {summary.kcal} <span className="font-body text-[11px] font-medium text-[var(--muted)]">kcal</span>
                </p>
              </div>
              <div className="rounded-2xl bg-[var(--paper)]/85 px-3 py-2.5">
                <p className="text-[10px] font-bold uppercase tracking-wider text-emerald-700">Proteína</p>
                <p className="font-heading mt-0.5 text-lg leading-tight text-[var(--ink)] tabular-nums">
                  {summary.proteinG} <span className="font-body text-[11px] font-medium text-[var(--muted)]">g</span>
                </p>
              </div>
              <div className="rounded-2xl bg-[var(--paper)]/85 px-3 py-2.5">
                <p className="text-[10px] font-bold uppercase tracking-wider text-amber-700">Carboidrato</p>
                <p className="font-heading mt-0.5 text-lg leading-tight text-[var(--ink)] tabular-nums">
                  {summary.carbsG} <span className="font-body text-[11px] font-medium text-[var(--muted)]">g</span>
                </p>
              </div>
              <div className="rounded-2xl bg-[var(--paper)]/85 px-3 py-2.5">
                <p className="flex items-center gap-1 text-[10px] font-bold uppercase tracking-wider text-sky-700">
                  <Droplets className="h-3 w-3" />
                  Meta de água
                </p>
                <p className="font-heading mt-0.5 text-lg leading-tight text-[var(--ink)] tabular-nums">
                  {plan.waterMl ? `${(plan.waterMl / 1000).toFixed(1)}` : "2.0"}{" "}
                  <span className="font-body text-[11px] font-medium text-[var(--muted)]">L/dia</span>
                </p>
              </div>
            </div>

            <MacroSplitBar proteinG={summary.proteinG} carbsG={summary.carbsG} fatG={summary.fatG} />
          </div>
        )}
      </div>

      {toast && (
        <div
          role="status"
          className="animate-fade-in flex items-center justify-between gap-2 rounded-2xl border border-emerald-200 bg-emerald-50 px-3.5 py-3 text-xs font-semibold text-emerald-900 sm:px-4"
        >
          <span className="min-w-0 flex-1 break-words [overflow-wrap:anywhere] leading-relaxed">{toast}</span>
          <button type="button" onClick={() => setToast("")} className="shrink-0" aria-label="Fechar aviso">
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      {plan.meals.length > 0 ? (
        <>
          {/* Native Segmented Control */}
          <div className="segmented" role="tablist" aria-label="Seções do plano alimentar">
            <button
              type="button"
              role="tab"
              aria-selected={tab === "meals"}
              data-active={tab === "meals"}
              className="segmented-item"
              onClick={() => {
                vibrateLight(8);
                setTab("meals");
              }}
            >
              <UtensilsCrossed className="h-3.5 w-3.5 shrink-0" />
              <span className="truncate">Refeições</span>
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={tab === "shopping"}
              data-active={tab === "shopping"}
              className="segmented-item"
              onClick={() => {
                vibrateLight(8);
                setTab("shopping");
              }}
            >
              <ShoppingCart className="h-3.5 w-3.5 shrink-0" />
              <span className="truncate">Compras</span>
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={tab === "recipes"}
              data-active={tab === "recipes"}
              className="segmented-item"
              onClick={() => {
                vibrateLight(8);
                setTab("recipes");
              }}
            >
              <ChefHat className="h-3.5 w-3.5 shrink-0" />
              <span className="truncate">Receitas</span>
            </button>
          </div>

          {tab === "meals" && (
            <div className="space-y-3.5">
              {plan.meals.map((meal, mealIdx) => {
                const isDone = Boolean(doneMeals[meal.id]);
                const isLogging = loggingMealId === meal.id;
                const collageItems = meal.items.map((it) => ({
                  id: it.id,
                  name: it.foodName,
                  imagePath: it.foodImagePath,
                  category: it.foodCategory,
                }));
                return (
                  <article key={meal.id} className="card overflow-hidden">
                    <div className="flex flex-wrap items-center justify-between gap-2.5 border-b border-[color-mix(in_oklab,var(--ink)_7%,transparent)] bg-[var(--paper)]/55 px-3.5 py-3 sm:gap-3 sm:px-4 sm:py-3.5">
                      <div className="flex min-w-0 flex-1 items-center gap-2.5 sm:gap-3">
                        <div className="shrink-0">
                          <FoodCollageStrip items={collageItems} max={3} size="xs" />
                        </div>
                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <h3 className="font-heading line-clamp-2 break-words text-lg leading-tight text-[var(--ink)]">
                              {meal.name}
                            </h3>
                            {meal.time && (
                              <span className="inline-flex shrink-0 items-center gap-1 rounded-full border border-[color-mix(in_oklab,var(--ink)_8%,transparent)] bg-[var(--surface)] px-2 py-0.5 text-[11px] font-semibold text-[var(--accent)]">
                                <Clock className="h-3 w-3" />
                                {meal.time}
                              </span>
                            )}
                          </div>
                          {typeof meal.kcal === "number" && meal.kcal > 0 && (
                            <p className="mt-0.5 text-[11px] font-medium tabular-nums text-[var(--muted)]">
                              {meal.items.length} alimento(s) · ~{meal.kcal} kcal
                            </p>
                          )}
                        </div>
                      </div>
                      <button
                        type="button"
                        disabled={isLogging}
                        onClick={() => (isDone ? undoMealDone(meal) : logMealDone(meal))}
                        title={isDone ? "Toque para excluir este registro do Diário" : "Registrar esta refeição no Diário"}
                        className={`btn btn-sm shrink-0 ${
                          isDone
                            ? "border border-emerald-200 bg-emerald-50 text-emerald-800 hover:border-rose-200 hover:bg-rose-50 hover:text-rose-700"
                            : "btn-ghost"
                        }`}
                      >
                        {isDone ? <RotateCcw className="h-3.5 w-3.5" /> : <Check className="h-3.5 w-3.5" />}
                        <span>
                          {isLogging
                            ? isDone
                              ? "Removendo…"
                              : "Salvando…"
                            : isDone
                              ? "Feita · Desfazer"
                              : "Marcar feita"}
                        </span>
                      </button>
                    </div>

                    <ul className="divide-y divide-[color-mix(in_oklab,var(--ink)_6%,transparent)] px-3.5 sm:px-4">
                      {meal.items.map((it) => {
                        if (it.mode === "QUALITATIVE") {
                          return (
                            <li key={it.id} className="py-3.5 text-sm">
                              <div className="flex items-start gap-3 rounded-2xl border border-[color-mix(in_oklab,var(--brand)_18%,transparent)] bg-[color-mix(in_oklab,var(--brand)_5%,var(--paper))] p-3">
                                <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-white text-[var(--brand)] shadow-2xs">
                                  <BookOpenText className="h-4 w-4" />
                                </span>
                                <div className="min-w-0 flex-1">
                                  <span className="inline-block rounded-full bg-white px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-[var(--brand)]">
                                    Orientação qualitativa
                                  </span>
                                  <p className="mt-1 whitespace-pre-wrap break-words [overflow-wrap:anywhere] text-sm font-medium leading-relaxed text-[var(--ink)]">
                                    {it.qualitativeText || it.foodName}
                                  </p>
                                  {it.notes && (
                                    <p className="mt-1 whitespace-pre-wrap break-words [overflow-wrap:anywhere] text-[11px] italic text-[var(--muted)]">
                                      {it.notes}
                                    </p>
                                  )}
                                </div>
                              </div>
                            </li>
                          );
                        }

                        if (it.mode === "EQUIVALENT_GROUP") {
                          const options = it.equivalentOptions || [];
                          return (
                            <li key={it.id} className="space-y-2.5 py-3.5 text-sm">
                              <div className="flex items-start gap-3">
                                <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-[color-mix(in_oklab,var(--brand)_12%,transparent)] text-[var(--brand)]">
                                  <ListChecks className="h-5 w-5" />
                                </span>
                                <div className="min-w-0 flex-1">
                                  <div className="flex flex-wrap items-center gap-1.5">
                                    <span className="rounded-full bg-[color-mix(in_oklab,var(--brand)_12%,transparent)] px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-[var(--brand)]">
                                      Lista de equivalentes
                                    </span>
                                    {typeof it.kcal === "number" && it.kcal > 0 && (
                                      <span className="text-[11px] font-semibold tabular-nums text-[var(--muted)]">
                                        ~{it.kcal} kcal
                                      </span>
                                    )}
                                  </div>
                                  <p className="mt-1 break-words font-semibold leading-snug text-[var(--ink)]">
                                    {formatPortionsLabel(it.quantity)} de {it.substitutionGroupName || it.foodName}
                                  </p>
                                  {it.notes && (
                                    <p className="mt-0.5 whitespace-pre-wrap break-words [overflow-wrap:anywhere] text-[11px] italic leading-relaxed text-[var(--muted)]">
                                      {it.notes}
                                    </p>
                                  )}
                                </div>
                              </div>
                              {options.length > 0 && (
                                <div className="rounded-2xl border border-[color-mix(in_oklab,var(--ink)_8%,transparent)] bg-[var(--paper)]/55 p-3">
                                  <p className="mb-2 text-[10px] font-bold uppercase tracking-wider text-[var(--muted)]">
                                    Escolha livremente (referência para 1 porção)
                                  </p>
                                  <div className="grid gap-1.5 sm:grid-cols-2">
                                    {options.slice(0, 8).map((opt) => (
                                      <div
                                        key={opt.id}
                                        className="flex items-center justify-between gap-2 rounded-xl bg-white px-2.5 py-1.5 text-xs"
                                      >
                                        <span className="truncate font-medium text-[var(--ink)]">{opt.name}</span>
                                        <span className="shrink-0 text-[11px] tabular-nums text-[var(--muted)]">
                                          {opt.measureLabel} ({opt.grams}g)
                                        </span>
                                      </div>
                                    ))}
                                  </div>
                                </div>
                              )}
                            </li>
                          );
                        }

                        return (
                          <li key={it.id} className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2 py-3.5 text-sm">
                            <div className="flex min-w-0 flex-1 basis-[210px] items-start gap-3 sm:items-center sm:gap-3.5">
                              <FoodThumbnail
                                src={it.foodImagePath}
                                alt={it.foodName}
                                category={it.foodCategory}
                                size="md"
                                priority={mealIdx === 0}
                                zoomable
                                caption={`${it.foodName} — ${
                                  it.measureLabel
                                    ? `${formatQuantityPtBr(it.quantity)} × ${it.measureLabel} (${Math.round(it.grams)}g)`
                                    : `${Math.round(it.grams)}g`
                                }`}
                              />
                              <div className="min-w-0 flex-1">
                                <p className="break-words [overflow-wrap:anywhere] font-semibold leading-snug text-[var(--ink)]">
                                  {it.foodName}
                                </p>
                                <p className="mt-0.5 break-words text-xs leading-snug text-[var(--muted)]">
                                  {it.measureLabel
                                    ? `${formatQuantityPtBr(it.quantity)} × ${it.measureLabel} (${Math.round(it.grams)}g)`
                                    : `${Math.round(it.grams)}g`}
                                  {typeof it.kcal === "number" && it.kcal > 0 ? ` · ${it.kcal} kcal` : ""}
                                </p>
                                {it.notes && (
                                  <p className="mt-0.5 whitespace-pre-wrap break-words [overflow-wrap:anywhere] text-[11px] italic leading-relaxed text-[var(--muted)]">
                                    {it.notes}
                                  </p>
                                )}
                              </div>
                            </div>
                            {it.substitutions.length > 0 && (
                              <button
                                type="button"
                                onClick={() => {
                                  vibrateLight(10);
                                  setSubItem(it);
                                }}
                                className="ml-auto inline-flex shrink-0 items-center gap-1 rounded-full border border-[color-mix(in_oklab,var(--brand)_22%,transparent)] bg-[color-mix(in_oklab,var(--brand)_8%,transparent)] px-3 py-1.5 text-xs font-semibold text-[var(--brand)] transition active:scale-95"
                              >
                                <ArrowLeftRight className="h-3 w-3" />
                                Trocas ({it.substitutions.length})
                              </button>
                            )}
                          </li>
                        );
                      })}
                    </ul>
                    {meal.notes && (
                      <div className="border-t border-[color-mix(in_oklab,var(--ink)_6%,transparent)] bg-[var(--paper)]/35 px-3.5 py-2.5 whitespace-pre-wrap break-words [overflow-wrap:anywhere] text-xs leading-relaxed text-[var(--muted)] sm:px-4">
                        {meal.notes}
                      </div>
                    )}
                  </article>
                );
              })}
            </div>
          )}

          {tab === "shopping" && (
            <div className="card p-4 sm:p-5 space-y-4">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0 flex-1 space-y-1">
                  <h3 className="font-heading text-xl">
                    {hasMultiplePlans && shoppingScope === "consolidated"
                      ? "Lista de compras consolidada (7 dias)"
                      : "Lista de compras (7 dias)"}
                  </h3>
                  {hasMultiplePlans && shoppingScope === "consolidated" && breakdownText ? (
                    <p className="inline-flex flex-wrap items-center gap-1 rounded-full bg-[color-mix(in_oklab,var(--brand)_10%,transparent)] px-2.5 py-0.5 text-[11px] font-semibold text-[var(--brand)]">
                      {breakdownText}
                    </p>
                  ) : (
                    <p className="text-xs leading-snug text-[var(--muted)]">
                      Salva no aparelho — funciona no mercado mesmo sem sinal.
                    </p>
                  )}
                </div>
                <div className="flex shrink-0 items-center gap-1.5">
                  {checkedShopCount > 0 && (
                    <button
                      type="button"
                      className="btn btn-outline btn-sm"
                      onClick={clearShopChecks}
                      title="Desmarcar tudo"
                    >
                      <RotateCcw className="h-3.5 w-3.5" />
                    </button>
                  )}
                  <button type="button" className="btn btn-primary btn-sm" onClick={shareShoppingList}>
                    <Share2 className="h-3.5 w-3.5" />
                    <span>Enviar</span>
                  </button>
                </div>
              </div>

              {hasMultiplePlans && (
                <div className="flex flex-wrap items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => {
                      vibrateLight(8);
                      setShoppingScope("consolidated");
                    }}
                    className={`rounded-full px-3 py-1 text-xs font-semibold transition ${
                      shoppingScope === "consolidated"
                        ? "bg-[var(--brand)] text-white"
                        : "bg-[var(--paper)] text-[var(--muted)] hover:text-[var(--ink)]"
                    }`}
                  >
                    Semana consolidada (7d)
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      vibrateLight(8);
                      setShoppingScope("single");
                    }}
                    className={`rounded-full px-3 py-1 text-xs font-semibold transition ${
                      shoppingScope === "single"
                        ? "bg-[var(--brand)] text-white"
                        : "bg-[var(--paper)] text-[var(--muted)] hover:text-[var(--ink)]"
                    }`}
                  >
                    Só {getPlanVariantDisplayName(plan)} (7d)
                  </button>
                </div>
              )}

              {totalShopItems > 0 && (
                <div className="space-y-1.5">
                  <div className="flex justify-between text-xs font-semibold text-[var(--muted)]">
                    <span>
                      {checkedShopCount} de {totalShopItems} itens no carrinho
                    </span>
                    <span className="tabular-nums">{shopPct}%</span>
                  </div>
                  <div className="h-2 w-full overflow-hidden rounded-full bg-[var(--paper)]">
                    <div
                      className="h-full rounded-full bg-[var(--brand)] transition-all duration-300"
                      style={{ width: `${shopPct}%` }}
                    />
                  </div>
                </div>
              )}

              <div className="space-y-4">
                {activeShopping.map((g) => (
                  <div key={g.category}>
                    <p className="mb-1.5 text-[11px] font-bold uppercase tracking-wider text-[var(--accent)]">
                      {g.category}
                    </p>
                    <div className="divide-y divide-[color-mix(in_oklab,var(--ink)_6%,transparent)]">
                      {g.items.map((it) => {
                        const done = Boolean(checkedShop[it.foodId]);
                        return (
                          <button
                            key={it.foodId}
                            type="button"
                            onClick={() => toggleShop(it.foodId)}
                            className="flex min-h-[54px] w-full items-center justify-between gap-3 py-2.5 text-left text-sm transition active:bg-[var(--paper)]/60"
                          >
                            <span className="flex items-center gap-3 min-w-0">
                              <span
                                className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-md border transition ${
                                  done
                                    ? "border-[var(--brand)] bg-[var(--brand)] text-white"
                                    : "border-[color-mix(in_oklab,var(--ink)_25%,transparent)] bg-white"
                                }`}
                              >
                                {done && <Check className="h-3.5 w-3.5" strokeWidth={3} />}
                              </span>
                              <FoodThumbnail
                                src={it.imagePath}
                                alt={it.name}
                                category={it.category}
                                size="xs"
                                className={done ? "opacity-50 grayscale" : ""}
                              />
                              <span
                                className={`line-clamp-2 break-words text-left leading-snug ${
                                  done ? "line-through text-[var(--muted)]" : "text-[var(--ink)] font-medium"
                                }`}
                              >
                                {it.name}
                              </span>
                            </span>
                            <span className="shrink-0 rounded-full bg-[var(--paper)] px-2.5 py-0.5 text-xs font-semibold text-[var(--muted)]">
                              {it.displayAmount}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {tab === "recipes" && (
            <div className="space-y-3.5">
              <div className="card flex flex-wrap items-center justify-between gap-3 p-3.5">
                <div className="flex min-w-0 flex-1 items-center gap-2.5">
                  <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-amber-50 text-amber-600">
                    <Sun className="h-4 w-4" />
                  </div>
                  <div className="min-w-0">
                    <p className="text-xs font-semibold text-[var(--ink)]">Modo cozinha</p>
                    <p className="text-[11px] leading-snug text-[var(--muted)]">
                      Mantém a tela acesa durante o preparo
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  className={`btn btn-sm shrink-0 ${wakeLock ? "btn-primary" : "btn-ghost"}`}
                  onClick={toggleWakeLock}
                >
                  {wakeLock ? "Ativo ✓" : "Ativar"}
                </button>
              </div>

              {plan.recipes.length === 0 ? (
                <div className="card p-8 text-center text-sm text-[var(--muted)]">
                  Nenhuma receita anexada a este plano ainda.
                </div>
              ) : (
                plan.recipes.map((r, i) => (
                  <article key={i} className="card overflow-hidden">
                    <div className="flex flex-wrap items-start justify-between gap-2.5 border-b border-[color-mix(in_oklab,var(--ink)_7%,transparent)] bg-gradient-to-r from-[color-mix(in_oklab,var(--brand)_10%,var(--paper))] to-transparent px-3.5 py-3.5 sm:gap-3 sm:px-5">
                      <div className="flex min-w-0 flex-1 items-center gap-2.5">
                        <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[var(--surface)] text-[var(--brand)] shadow-2xs">
                          <ChefHat className="h-4 w-4" />
                        </span>
                        <h3 className="font-heading break-words [overflow-wrap:anywhere] text-xl leading-snug text-[var(--ink)]">
                          {r.title}
                        </h3>
                      </div>
                      <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-[var(--surface)] px-2.5 py-1 text-xs font-semibold text-[var(--ink)] shadow-2xs">
                        <Clock className="h-3 w-3 text-[var(--brand)]" />
                        {r.prepTimeMin} min
                      </span>
                    </div>

                    <div className="p-3.5 sm:p-5 space-y-4">
                      <div>
                        <p className="text-[11px] font-bold uppercase tracking-wider text-[var(--muted)]">
                          Ingredientes
                        </p>
                        <div className="mt-2 flex flex-wrap gap-1.5">
                          {r.ingredients.map((ing, ii) => (
                            <span
                              key={ii}
                              className="max-w-full break-words rounded-2xl border border-[color-mix(in_oklab,var(--ink)_8%,transparent)] bg-[var(--paper)]/75 px-3 py-1 text-xs font-medium leading-snug text-[var(--ink)]"
                            >
                              {ing}
                            </span>
                          ))}
                        </div>
                      </div>

                      <div>
                        <p className="text-[11px] font-bold uppercase tracking-wider text-[var(--muted)]">
                          Preparo (toque para marcar)
                        </p>
                        <ol className="mt-2 space-y-2">
                          {r.steps.map((st, si) => {
                            const stepKey = `${plan.id}-${i}-${si}`;
                            const checked = Boolean(doneRecipeSteps[stepKey]);
                            return (
                              <li key={si}>
                                <button
                                  type="button"
                                  onClick={() => toggleRecipeStep(stepKey)}
                                  className={`flex w-full items-start gap-3 rounded-2xl border p-3 text-left text-sm transition ${
                                    checked
                                      ? "border-emerald-200 bg-emerald-50/60 text-[var(--muted)] line-through"
                                      : "border-[color-mix(in_oklab,var(--ink)_7%,transparent)] bg-[var(--surface)] text-[var(--ink)]"
                                  }`}
                                >
                                  <span
                                    className={`mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-[11px] font-bold ${
                                      checked
                                        ? "bg-emerald-600 text-white"
                                        : "bg-[color-mix(in_oklab,var(--brand)_12%,transparent)] text-[var(--brand)]"
                                    }`}
                                  >
                                    {checked ? <Check className="h-3 w-3" strokeWidth={3} /> : si + 1}
                                  </span>
                                  <span className="min-w-0 flex-1 break-words [overflow-wrap:anywhere] leading-relaxed">
                                    {st}
                                  </span>
                                </button>
                              </li>
                            );
                          })}
                        </ol>
                      </div>

                      {r.tip && (
                        <div className="rounded-xl bg-[color-mix(in_oklab,var(--brand)_8%,transparent)] px-3.5 py-2.5 break-words [overflow-wrap:anywhere] text-xs font-medium leading-relaxed text-[var(--brand)]">
                          Dica da nutri: {r.tip}
                        </div>
                      )}
                    </div>
                  </article>
                ))
              )}
            </div>
          )}
        </>
      ) : (
        plan.bodyMd && (
          <article className="card p-4 sm:p-5">
            <pre className="whitespace-pre-wrap break-words [overflow-wrap:anywhere] font-body text-sm leading-relaxed">
              {plan.bodyMd}
            </pre>
          </article>
        )
      )}

      {/* Native Bottom Sheet for Substitutions */}
      <ResponsiveDialog
        open={Boolean(subItem)}
        onClose={() => setSubItem(null)}
        size="sm"
        title="Opções de troca"
        description={
          subItem
            ? `No lugar de ${subItem.foodName} (${
                subItem.measureLabel
                  ? `${formatQuantityPtBr(subItem.quantity)}× ${subItem.measureLabel}`
                  : `${Math.round(subItem.grams)}g`
              })`
            : undefined
        }
      >
        <ul className="space-y-2.5">
          {subItem?.substitutions.map((s) => (
            <li
              key={s.id}
              className="flex items-center justify-between gap-3 rounded-2xl border border-[color-mix(in_oklab,var(--ink)_7%,transparent)] bg-[var(--paper)]/70 p-3 text-sm"
            >
              <div className="flex min-w-0 items-center gap-3">
                <FoodThumbnail
                  src={s.foodImagePath}
                  alt={s.foodName}
                  category={s.foodCategory}
                  size="md"
                  zoomable
                />
                <div className="min-w-0 flex-1">
                  <p className="break-words font-semibold leading-snug text-[var(--ink)]">{s.foodName}</p>
                  <p className="mt-0.5 break-words text-xs text-[var(--muted)]">
                    {s.measureLabel
                      ? `${formatQuantityPtBr(s.quantity)} × ${s.measureLabel} (${Math.round(s.grams)}g)`
                      : `${Math.round(s.grams)}g`}
                  </p>
                </div>
              </div>
              <ArrowLeftRight className="h-4 w-4 shrink-0 text-[var(--brand)]" />
            </li>
          ))}
        </ul>
      </ResponsiveDialog>
    </div>
  );
}
