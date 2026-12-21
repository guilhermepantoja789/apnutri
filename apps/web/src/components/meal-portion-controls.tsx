"use client";

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Check, ChevronDown, Minus, Plus, Scale } from "lucide-react";
import type { FoodMeasureRef } from "@apnutri/nutrition";
import { ResponsiveDialog } from "@/components/ui/responsive-dialog";
import {
  computeGramsForMeasure,
  computeQuantityForMeasure,
  formatQuantityPtBr,
  parseFlexiblePositiveNumber,
  stepMealQuantity,
} from "@/lib/meal-plan-utils";

const QUICK_GRAM_PRESETS = [30, 50, 80, 100, 120, 150, 200];

export interface MealPortionControlsProps {
  foodName: string;
  measures: FoodMeasureRef[];
  measureId?: string | null;
  measure?: FoodMeasureRef | null;
  quantity: number;
  grams: number;
  onChange: (patch: {
    measureId: string | null;
    measure: FoodMeasureRef | null;
    quantity: number;
    grams: number;
  }) => void;
}

export function MealPortionControls({
  foodName,
  measures,
  measureId,
  measure,
  quantity,
  grams,
  onChange,
}: MealPortionControlsProps) {
  const isGramsMode = !measureId || !measure;
  const [focused, setFocused] = useState(false);
  const [draftQty, setDraftQty] = useState("");
  const [pickerOpen, setPickerOpen] = useState(false);
  const [isMobileViewport, setIsMobileViewport] = useState(false);
  const [popoverStyle, setPopoverStyle] = useState<{ top: number; left: number; width: number; openAbove: boolean } | null>(
    null,
  );
  const [directGramsDraft, setDirectGramsDraft] = useState("");

  const triggerRef = useRef<HTMLButtonElement>(null);
  const popoverRef = useRef<HTMLDivElement>(null);
  const qtyInputRef = useRef<HTMLInputElement>(null);

  const displayedQty = focused ? draftQty : formatQuantityPtBr(quantity);

  useEffect(() => {
    const check = () => setIsMobileViewport(window.innerWidth < 768);
    check();
    window.addEventListener("resize", check);
    return () => window.removeEventListener("resize", check);
  }, []);

  useLayoutEffect(() => {
    if (!pickerOpen || isMobileViewport || !triggerRef.current) {
      setPopoverStyle(null);
      return;
    }

    function updatePosition() {
      const btn = triggerRef.current;
      if (!btn) return;
      const rect = btn.getBoundingClientRect();
      const width = Math.max(296, Math.min(360, rect.width + 64));
      const spaceBelow = window.innerHeight - rect.bottom;
      const estimatedHeight = Math.min(380, 140 + measures.length * 46);
      const openAbove = spaceBelow < estimatedHeight && rect.top > spaceBelow;
      const left = Math.max(12, Math.min(rect.left, window.innerWidth - width - 12));
      const top = openAbove ? Math.max(12, rect.top - 8) : Math.min(window.innerHeight - 12, rect.bottom + 6);
      setPopoverStyle({ top, left, width, openAbove });
    }

    updatePosition();
    window.addEventListener("resize", updatePosition);
    window.addEventListener("scroll", updatePosition, true);
    return () => {
      window.removeEventListener("resize", updatePosition);
      window.removeEventListener("scroll", updatePosition, true);
    };
  }, [pickerOpen, isMobileViewport, measures.length]);

  useEffect(() => {
    if (!pickerOpen || isMobileViewport) return;
    function onPointerDown(e: MouseEvent) {
      const target = e.target as Node;
      if (triggerRef.current?.contains(target)) return;
      if (popoverRef.current?.contains(target)) return;
      setPickerOpen(false);
    }
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") setPickerOpen(false);
    }
    document.addEventListener("mousedown", onPointerDown);
    window.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("mousedown", onPointerDown);
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [pickerOpen, isMobileViewport]);

  function openPicker() {
    setDirectGramsDraft(String(Math.round(grams)));
    setPickerOpen((v) => !v);
  }

  function applyQuantity(nextQty: number) {
    const nextGrams = computeGramsForMeasure(nextQty, measure?.grams);
    onChange({
      measureId: measure?.id ?? null,
      measure: measure ?? null,
      quantity: nextQty,
      grams: nextGrams,
    });
  }

  function handleStep(dir: -1 | 1) {
    const nextQty = stepMealQuantity(quantity, dir, isGramsMode);
    if (focused) setDraftQty(formatQuantityPtBr(nextQty));
    applyQuantity(nextQty);
  }

  function handleSelectGramsMode(targetGrams?: number) {
    const g = Math.max(1, Math.round(targetGrams ?? grams ?? 100));
    onChange({
      measureId: null,
      measure: null,
      quantity: g,
      grams: g,
    });
    setPickerOpen(false);
  }

  function handleSelectMeasure(m: FoodMeasureRef) {
    const computed = computeQuantityForMeasure(grams, m.grams);
    onChange({
      measureId: m.id,
      measure: m,
      quantity: computed.quantity,
      grams: computed.grams,
    });
    setPickerOpen(false);
  }

  function handleSwitchToExactGrams() {
    const g = Math.max(1, Math.round(grams));
    onChange({
      measureId: null,
      measure: null,
      quantity: g,
      grams: g,
    });
    setTimeout(() => {
      qtyInputRef.current?.focus();
      qtyInputRef.current?.select();
    }, 30);
  }

  function commitDirectGrams() {
    const parsed = parseFlexiblePositiveNumber(directGramsDraft);
    if (parsed) {
      handleSelectGramsMode(parsed);
    }
  }

  const pickerBody = (
    <div className="space-y-3">
      {/* Direct grams mode + quick presets */}
      <div className="space-y-2 rounded-xl border border-[color-mix(in_oklab,var(--ink)_9%,transparent)] bg-[var(--paper)]/55 p-2.5">
        <div className="flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={() => handleSelectGramsMode(grams)}
            className={`flex flex-1 items-center justify-between rounded-lg px-2.5 py-2 text-left text-xs font-semibold transition ${
              isGramsMode
                ? "bg-[var(--brand)] text-white shadow-xs"
                : "bg-white text-[var(--ink)] hover:bg-[var(--paper)]"
            }`}
          >
            <span className="flex items-center gap-1.5">
              <Scale className="h-3.5 w-3.5" />
              Gramas (g) — peso exato
            </span>
            {isGramsMode && <Check className="h-3.5 w-3.5 shrink-0" />}
          </button>
        </div>

        <div className="flex flex-wrap gap-1.5">
          {QUICK_GRAM_PRESETS.map((g) => {
            const active = isGramsMode && Math.round(grams) === g;
            return (
              <button
                key={g}
                type="button"
                onClick={() => handleSelectGramsMode(g)}
                className={`rounded-full px-2.5 py-1 text-[11px] font-semibold tabular-nums transition ${
                  active
                    ? "bg-[var(--brand)] text-white"
                    : "border border-[color-mix(in_oklab,var(--ink)_10%,transparent)] bg-white text-[var(--ink)] hover:border-[var(--brand)] hover:text-[var(--brand)]"
                }`}
              >
                {g}g
              </button>
            );
          })}
        </div>

        <div className="flex items-center gap-1.5 pt-0.5">
          <input
            type="text"
            inputMode="decimal"
            value={directGramsDraft}
            onChange={(e) => setDirectGramsDraft(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                commitDirectGrams();
              }
            }}
            placeholder="Outro peso em g…"
            className="h-9 min-w-0 flex-1 rounded-lg border border-[color-mix(in_oklab,var(--ink)_13%,transparent)] bg-white px-2.5 text-sm font-medium tabular-nums text-[var(--ink)] outline-none focus:border-[var(--brand)] sm:h-8 sm:text-xs"
          />
          <button
            type="button"
            onClick={commitDirectGrams}
            className="h-9 shrink-0 rounded-lg bg-[var(--brand)] px-3 text-xs font-semibold text-white hover:brightness-105 sm:h-8"
          >
            Usar g
          </button>
        </div>
      </div>

      {/* Household measures */}
      {measures.length > 0 && (
        <div className="space-y-1">
          <p className="px-1 text-[10px] font-bold uppercase tracking-wider text-[var(--muted)]">
            Medidas caseiras ({measures.length})
          </p>
          <div className="max-h-60 space-y-1 overflow-y-auto pr-0.5">
            {measures.map((m) => {
              const selected = measureId === m.id;
              return (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => handleSelectMeasure(m)}
                  className={`flex min-h-[42px] w-full items-center justify-between gap-2.5 rounded-xl border px-3 py-2 text-left transition ${
                    selected
                      ? "border-[var(--brand)] bg-[color-mix(in_oklab,var(--brand)_9%,white)] text-[var(--ink)]"
                      : "border-transparent bg-white text-[var(--ink)] hover:border-[color-mix(in_oklab,var(--ink)_10%,transparent)] hover:bg-[var(--paper)]/55"
                  }`}
                >
                  <div className="min-w-0 flex-1">
                    <p className="text-xs font-semibold leading-snug text-[var(--ink)] sm:text-[13px]">{m.label}</p>
                    <p className="text-[11px] tabular-nums text-[var(--muted)]">
                      {Math.round(m.grams * 10) / 10}g por unidade
                    </p>
                  </div>
                  {selected && (
                    <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-[var(--brand)] text-white">
                      <Check className="h-3 w-3" strokeWidth={3} />
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );

  return (
    <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-center">
      {/* Quantity Stepper — NO native browser spin buttons covering digits */}
      <div className="flex items-center gap-2">
        <div className="inline-flex h-10 shrink-0 items-stretch overflow-hidden rounded-xl border border-[color-mix(in_oklab,var(--ink)_14%,transparent)] bg-white shadow-2xs focus-within:border-[var(--brand)] focus-within:ring-2 focus-within:ring-[color-mix(in_oklab,var(--brand)_18%,transparent)] sm:h-9">
          <button
            type="button"
            onClick={() => handleStep(-1)}
            className="flex w-9 items-center justify-center text-[var(--muted)] transition hover:bg-[var(--paper)] hover:text-[var(--ink)] active:bg-[var(--paper)] sm:w-8"
            aria-label={`Diminuir quantidade de ${foodName}`}
            title={isGramsMode ? "Diminuir gramas" : "Diminuir quantidade"}
          >
            <Minus className="h-3.5 w-3.5" />
          </button>
          <input
            ref={qtyInputRef}
            type="text"
            inputMode="decimal"
            aria-label={`Quantidade de ${foodName}`}
            className="w-[72px] border-x border-[color-mix(in_oklab,var(--ink)_8%,transparent)] bg-transparent px-1.5 text-center font-semibold tabular-nums text-[var(--ink)] outline-none sm:w-[64px] sm:text-sm"
            value={displayedQty}
            onFocus={(e) => {
              setFocused(true);
              setDraftQty(formatQuantityPtBr(quantity));
              const target = e.currentTarget;
              setTimeout(() => target.select(), 0);
            }}
            onChange={(e) => {
              const raw = e.target.value;
              if (!/^[0-9]*[.,]?[0-9]*$/.test(raw)) return;
              setDraftQty(raw);
              const parsed = parseFlexiblePositiveNumber(raw);
              if (parsed !== null) {
                applyQuantity(parsed);
              }
            }}
            onBlur={() => {
              const parsed = parseFlexiblePositiveNumber(draftQty);
              if (parsed !== null) {
                applyQuantity(parsed);
              }
              setFocused(false);
            }}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.currentTarget.blur();
              } else if (e.key === "ArrowUp") {
                e.preventDefault();
                handleStep(1);
              } else if (e.key === "ArrowDown") {
                e.preventDefault();
                handleStep(-1);
              }
            }}
          />
          <button
            type="button"
            onClick={() => handleStep(1)}
            className="flex w-9 items-center justify-center text-[var(--muted)] transition hover:bg-[var(--paper)] hover:text-[var(--ink)] active:bg-[var(--paper)] sm:w-8"
            aria-label={`Aumentar quantidade de ${foodName}`}
            title={isGramsMode ? "Aumentar gramas" : "Aumentar quantidade"}
          >
            <Plus className="h-3.5 w-3.5" />
          </button>
        </div>

        {/* Mobile inline total weight pill next to stepper */}
        <button
          type="button"
          onClick={handleSwitchToExactGrams}
          title={isGramsMode ? "Peso em gramas" : "Clique para digitar o peso exato em gramas"}
          className="inline-flex h-10 shrink-0 items-center gap-1 rounded-xl border border-[color-mix(in_oklab,var(--ink)_10%,transparent)] bg-[var(--paper)]/75 px-2.5 text-xs font-semibold tabular-nums text-[var(--ink)] transition hover:border-[var(--brand)] hover:text-[var(--brand)] sm:hidden"
        >
          <Scale className="h-3 w-3 text-[var(--muted)]" />
          <span>{Math.round(grams)}g</span>
        </button>
      </div>

      {/* Measure Selector Button — full readable label, never clipped */}
      <div className="flex min-w-0 flex-1 items-center gap-2">
        <button
          ref={triggerRef}
          type="button"
          onClick={openPicker}
          aria-expanded={pickerOpen}
          aria-haspopup="listbox"
          className={`flex min-h-[40px] w-full min-w-0 flex-1 items-center justify-between gap-2 rounded-xl border px-3 py-1.5 text-left transition sm:min-h-[36px] sm:max-w-[340px] ${
            pickerOpen
              ? "border-[var(--brand)] bg-white ring-2 ring-[color-mix(in_oklab,var(--brand)_18%,transparent)]"
              : "border-[color-mix(in_oklab,var(--ink)_13%,transparent)] bg-white hover:border-[color-mix(in_oklab,var(--ink)_26%,transparent)]"
          }`}
        >
          <span className="flex min-w-0 flex-wrap items-baseline gap-x-1.5 gap-y-0.5 leading-snug">
            <span className="text-sm font-medium text-[var(--ink)] sm:text-xs">
              {measure ? measure.label : "Gramas (g)"}
            </span>
            {measure && (
              <span className="shrink-0 rounded-md bg-[var(--paper)] px-1.5 py-0.5 text-[10px] font-semibold tabular-nums text-[var(--muted)]">
                {Math.round(measure.grams * 10) / 10}g/un
              </span>
            )}
          </span>
          <ChevronDown
            className={`h-4 w-4 shrink-0 text-[var(--muted)] transition-transform ${pickerOpen ? "rotate-180 text-[var(--brand)]" : ""}`}
          />
        </button>

        {/* Desktop total grams chip (clickable to jump to exact grams) */}
        <button
          type="button"
          onClick={handleSwitchToExactGrams}
          title={isGramsMode ? "Modo peso exato em gramas" : "Clique para editar em gramas exatas"}
          className={`hidden h-9 shrink-0 items-center gap-1 rounded-xl border px-2.5 text-xs font-semibold tabular-nums transition sm:inline-flex ${
            isGramsMode
              ? "border-[color-mix(in_oklab,var(--brand)_26%,transparent)] bg-[color-mix(in_oklab,var(--brand)_8%,white)] text-[var(--brand)]"
              : "border-[color-mix(in_oklab,var(--ink)_10%,transparent)] bg-[var(--paper)]/70 text-[var(--ink)] hover:border-[var(--brand)] hover:text-[var(--brand)]"
          }`}
        >
          <Scale className="h-3 w-3 opacity-70" />
          <span>{isGramsMode ? `${Math.round(grams)} g` : `= ${Math.round(grams)} g`}</span>
        </button>
      </div>

      {/* Desktop Portal Popover (never clipped by card overflow-hidden!) */}
      {pickerOpen &&
        !isMobileViewport &&
        popoverStyle &&
        typeof document !== "undefined" &&
        createPortal(
          <div
            ref={popoverRef}
            role="dialog"
            aria-label={`Selecionar medida para ${foodName}`}
            style={{
              position: "fixed",
              left: popoverStyle.left,
              top: popoverStyle.top,
              width: popoverStyle.width,
              transform: popoverStyle.openAbove ? "translateY(-100%)" : undefined,
            }}
            className="z-50 rounded-2xl border border-[color-mix(in_oklab,var(--ink)_12%,transparent)] bg-[var(--surface)] p-3 shadow-2xl animate-fade-in"
          >
            <div className="mb-2 flex items-center justify-between gap-2 border-b border-[color-mix(in_oklab,var(--ink)_7%,transparent)] pb-2">
              <p className="truncate text-xs font-semibold text-[var(--ink)]">{foodName}</p>
              <span className="shrink-0 rounded-full bg-[var(--paper)] px-2 py-0.5 text-[10px] font-bold tabular-nums text-[var(--brand)]">
                {Math.round(grams)}g
              </span>
            </div>
            {pickerBody}
          </div>,
          document.body,
        )}

      {/* Mobile Native Bottom Sheet */}
      <ResponsiveDialog
        open={pickerOpen && isMobileViewport}
        onClose={() => setPickerOpen(false)}
        size="sm"
        title="Medida e quantidade"
        description={`${foodName} · atual: ${Math.round(grams)}g`}
      >
        {pickerBody}
      </ResponsiveDialog>
    </div>
  );
}
