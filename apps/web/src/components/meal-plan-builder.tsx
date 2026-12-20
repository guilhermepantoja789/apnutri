"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { buildShoppingList, summarizeMealPlan, type FoodMeasureRef } from "@apnutri/nutrition";

export interface BuilderFood {
  id: string;
  name: string;
  source: string;
  category: string;
  energyKcal: number;
  proteinG: number;
  carbsG: number;
  fatG: number;
  fiberG: number;
  sodiumMg?: number | null;
  measures: FoodMeasureRef[];
}

export interface BuilderSubstitution {
  foodId: string;
  food: { id: string; name: string; measures?: FoodMeasureRef[] };
  measureId?: string | null;
  measure?: { id: string; label: string; grams: number } | null;
  quantity: number;
  grams: number;
}

export interface BuilderMealItem {
  foodId: string;
  food: BuilderFood;
  measureId?: string | null;
  measure?: FoodMeasureRef | null;
  quantity: number;
  grams: number;
  notes?: string | null;
  substitutions: BuilderSubstitution[];
}

export interface BuilderMeal {
  name: string;
  time?: string | null;
  notes?: string | null;
  items: BuilderMealItem[];
}

export interface BuilderPlanProps {
  planId: string;
  patientId?: string | null;
  patientName?: string | null;
  patientWeightKg?: number | null;
  initialPlan: {
    title: string;
    notes?: string | null;
    isTemplate: boolean;
    publishedAt?: string | null;
    targetKcal?: number | null;
    targetProteinG?: number | null;
    targetCarbsG?: number | null;
    targetFatG?: number | null;
    targetFiberG?: number | null;
    waterMl?: number | null;
    recipesJson?: { recipes?: Array<{ title: string; prepTimeMin: number; ingredients: string[]; steps: string[]; tip?: string }> } | null;
    meals: BuilderMeal[];
  };
}

interface SubSuggestion {
  foodId: string;
  foodName: string;
  grams: number;
  deltaPct: number;
  measure?: { id: string; label: string; quantity: number; gramsPerUnit: number };
}

export function MealPlanBuilder({ planId, patientId, patientName, patientWeightKg, initialPlan }: BuilderPlanProps) {
  const [title, setTitle] = useState(initialPlan.title);
  const [notes, setNotes] = useState(initialPlan.notes || "");
  const [meals, setMeals] = useState<BuilderMeal[]>(initialPlan.meals);
  const [targetKcal, setTargetKcal] = useState(initialPlan.targetKcal || 1900);
  const [targetProteinG, setTargetProteinG] = useState(initialPlan.targetProteinG || 130);
  const [targetCarbsG, setTargetCarbsG] = useState(initialPlan.targetCarbsG || 210);
  const [targetFatG, setTargetFatG] = useState(initialPlan.targetFatG || 55);
  const [waterMl, setWaterMl] = useState(initialPlan.waterMl || 2200);
  const [recipes, setRecipes] = useState(initialPlan.recipesJson?.recipes || []);

  const [activeMealIdx, setActiveMealIdx] = useState(0);
  const [searchQuery, setSearchQuery] = useState("");
  const [searchResults, setSearchResults] = useState<BuilderFood[]>([]);
  const [searching, setSearching] = useState(false);
  const [tab, setTab] = useState<"editor" | "shopping" | "recipes">("editor");
  const [shopDays, setShopDays] = useState(7);

  const [statusMsg, setStatusMsg] = useState("");
  const [saving, setSaving] = useState(false);
  const [aiBusy, setAiBusy] = useState(false);
  const [subModal, setSubModal] = useState<{
    mealIdx: number;
    itemIdx: number;
    sourceName: string;
    suggestions: SubSuggestion[];
  } | null>(null);

  const searchInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        searchInputRef.current?.focus();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  useEffect(() => {
    const timer = setTimeout(async () => {
      setSearching(true);
      try {
        const res = await fetch(`/api/foods/search?q=${encodeURIComponent(searchQuery)}&limit=15`);
        if (res.ok) {
          const data = await res.json();
          setSearchResults(data.items || []);
        }
      } finally {
        setSearching(false);
      }
    }, 180);
    return () => clearTimeout(timer);
  }, [searchQuery]);

  const summary = useMemo(
    () =>
      summarizeMealPlan(
        meals.map((m) => ({ name: m.name, items: m.items.map((it) => ({ food: it.food, grams: it.grams })) })),
        patientWeightKg,
        { kcal: targetKcal, proteinG: targetProteinG, carbsG: targetCarbsG, fatG: targetFatG, fiberG: initialPlan.targetFiberG || 28 },
      ),
    [meals, patientWeightKg, targetKcal, targetProteinG, targetCarbsG, targetFatG, initialPlan.targetFiberG],
  );

  const shoppingList = useMemo(
    () =>
      buildShoppingList(
        meals.map((m) => ({ name: m.name, items: m.items.map((it) => ({ food: it.food, grams: it.grams })) })),
        shopDays,
      ),
    [meals, shopDays],
  );

  function addFoodToMeal(food: BuilderFood) {
    const defaultMeasure = food.measures[0] || null;
    const item: BuilderMealItem = {
      foodId: food.id,
      food,
      measureId: defaultMeasure?.id || null,
      measure: defaultMeasure,
      quantity: defaultMeasure ? 1 : 100,
      grams: defaultMeasure ? defaultMeasure.grams : 100,
      notes: "",
      substitutions: [],
    };
    setMeals((prev) => {
      const next = [...prev];
      const idx = Math.min(activeMealIdx, Math.max(0, next.length - 1));
      if (!next[idx]) next.push({ name: "Nova refeição", time: "12:00", items: [item] });
      else next[idx] = { ...next[idx], items: [...next[idx].items, item] };
      return next;
    });
    setSearchQuery("");
  }

  function updateItem(mealIdx: number, itemIdx: number, patch: Partial<BuilderMealItem>) {
    setMeals((prev) =>
      prev.map((m, mi) =>
        mi !== mealIdx
          ? m
          : {
              ...m,
              items: m.items.map((it, ii) => (ii !== itemIdx ? it : { ...it, ...patch })),
            },
      ),
    );
  }

  function removeItem(mealIdx: number, itemIdx: number) {
    setMeals((prev) =>
      prev.map((m, mi) => (mi !== mealIdx ? m : { ...m, items: m.items.filter((_, ii) => ii !== itemIdx) })),
    );
  }

  function duplicateMeal(mealIdx: number) {
    setMeals((prev) => {
      const copy = structuredClone(prev[mealIdx]);
      copy.name = `${copy.name} (cópia)`;
      const next = [...prev];
      next.splice(mealIdx + 1, 0, copy);
      return next;
    });
  }

  function addEmptyMeal() {
    setMeals((prev) => [...prev, { name: `Refeição ${prev.length + 1}`, time: "", items: [] }]);
    setActiveMealIdx(meals.length);
  }

  async function openSubstitutions(mealIdx: number, itemIdx: number) {
    const item = meals[mealIdx]?.items[itemIdx];
    if (!item) return;
    const res = await fetch(`/api/foods/substitutions?foodId=${encodeURIComponent(item.foodId)}&grams=${item.grams}`);
    if (!res.ok) return;
    const data = await res.json();
    setSubModal({
      mealIdx,
      itemIdx,
      sourceName: item.food.name,
      suggestions: data.suggestions || [],
    });
  }

  function addSubstitution(s: SubSuggestion) {
    if (!subModal) return;
    const { mealIdx, itemIdx } = subModal;
    const current = meals[mealIdx].items[itemIdx];
    if (current.substitutions.some((x) => x.foodId === s.foodId)) return;
    const newSub: BuilderSubstitution = {
      foodId: s.foodId,
      food: { id: s.foodId, name: s.foodName },
      measureId: s.measure?.id || null,
      measure: s.measure ? { id: s.measure.id, label: s.measure.label, grams: s.measure.gramsPerUnit } : null,
      quantity: s.measure ? s.measure.quantity : s.grams,
      grams: s.grams,
    };
    updateItem(mealIdx, itemIdx, { substitutions: [...current.substitutions, newSub] });
  }

  async function persistPlan(publish?: boolean) {
    setSaving(true);
    setStatusMsg("");
    try {
      const res = await fetch(`/api/meal-plans/${planId}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title,
          notes,
          publish,
          targetKcal,
          targetProteinG,
          targetCarbsG,
          targetFatG,
          waterMl,
          recipesJson: recipes.length ? { recipes } : undefined,
          meals: meals.map((m) => ({
            name: m.name,
            time: m.time || null,
            notes: m.notes || null,
            items: m.items.map((it) => ({
              foodId: it.foodId,
              measureId: it.measureId || null,
              quantity: Number(it.quantity) || 1,
              grams: Math.max(1, Number(it.grams) || 1),
              notes: it.notes || null,
              substitutions: it.substitutions.map((s) => ({
                foodId: s.foodId,
                measureId: s.measureId || null,
                quantity: Number(s.quantity) || 1,
                grams: Math.max(1, Number(s.grams) || 1),
              })),
            })),
          })),
        }),
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        setStatusMsg(err.error || "Erro ao salvar plano.");
      } else {
        setStatusMsg(publish ? "Plano salvo e publicado para o paciente!" : "Plano salvo com sucesso.");
      }
    } finally {
      setSaving(false);
    }
  }

  async function generateAiDraft() {
    setAiBusy(true);
    setStatusMsg("Gerando rascunho ancorado na base TACO/IBGE com Gemini 3.8 Flash…");
    try {
      const res = await fetch(`/api/meal-plans/${planId}/ai-draft`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ mealsCount: Math.max(4, meals.length || 5), clinicalNotes: notes }),
      });
      const data = await res.json();
      if (!res.ok) {
        setStatusMsg(data.error || "Falha ao gerar com IA.");
      } else {
        if (data.title) setTitle(data.title);
        if (data.notes) setNotes(data.notes);
        if (Array.isArray(data.meals)) setMeals(data.meals);
        setStatusMsg("Rascunho gerado com alimentos reais TACO/IBGE! Revise e clique em Salvar.");
      }
    } finally {
      setAiBusy(false);
    }
  }

  async function generateAiRecipes() {
    setAiBusy(true);
    setStatusMsg("Criando receitas com os alimentos do plano…");
    try {
      await persistPlan();
      const res = await fetch(`/api/meal-plans/${planId}/ai-recipes`, { method: "POST" });
      const data = await res.json();
      if (!res.ok) setStatusMsg(data.error || "Falha ao gerar receitas.");
      else {
        setRecipes(data.recipes || []);
        setTab("recipes");
        setStatusMsg("Receitas geradas e vinculadas ao plano!");
      }
    } finally {
      setAiBusy(false);
    }
  }

  async function publishAndSendWhatsapp() {
    setSaving(true);
    setStatusMsg("Salvando, gerando PDF e enviando ao paciente…");
    try {
      await persistPlan(true);
      const res = await fetch(`/api/meal-plans/${planId}/send-whatsapp`, { method: "POST" });
      const data = await res.json();
      if (!res.ok) setStatusMsg(data.error || "Erro ao enviar.");
      else {
        setStatusMsg(
          data.whatsappSent
            ? "PDF gerado, publicado e enviado no WhatsApp do paciente!"
            : "PDF gerado e publicado no PWA (WhatsApp não configurado ou paciente sem telefone).",
        );
      }
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="text-xs uppercase tracking-wider text-[var(--muted)]">
            {initialPlan.isTemplate ? "Template reutilizável" : `Paciente: ${patientName || "—"}`}
          </p>
          <input
            className="font-heading mt-1 w-full bg-transparent text-3xl outline-none focus:underline md:w-[460px]"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
          />
        </div>
        <div className="flex flex-wrap gap-2">
          <button type="button" className="btn btn-ghost text-sm" disabled={aiBusy} onClick={generateAiDraft}>
            {aiBusy ? "IA trabalhando…" : "Rascunho IA (TACO/IBGE)"}
          </button>
          <button type="button" className="btn btn-ghost text-sm" disabled={aiBusy} onClick={generateAiRecipes}>
            Gerar receitas IA
          </button>
          <a href={`/api/meal-plans/${planId}/pdf`} target="_blank" className="btn btn-ghost text-sm">
            Baixar PDF
          </a>
          <button type="button" className="btn btn-primary text-sm" disabled={saving} onClick={() => persistPlan(false)}>
            {saving ? "Salvando…" : "Salvar"}
          </button>
          {patientId && (
            <button type="button" className="btn btn-primary text-sm" disabled={saving} onClick={publishAndSendWhatsapp}>
              Publicar + WhatsApp
            </button>
          )}
        </div>
      </div>

      {statusMsg && <div className="card bg-emerald-50 p-3 text-sm text-emerald-900">{statusMsg}</div>}

      <div className="flex flex-wrap gap-2">
        {(
          [
            ["editor", "Editor de refeições"],
            ["shopping", `Lista de compras (${shopDays}d)`],
            ["recipes", `Receitas (${recipes.length})`],
          ] as const
        ).map(([k, label]) => (
          <button
            key={k}
            type="button"
            className={`btn text-sm ${tab === k ? "btn-primary" : "btn-ghost"}`}
            onClick={() => setTab(k)}
          >
            {label}
          </button>
        ))}
      </div>

      <div className="grid gap-6 lg:grid-cols-[1fr_320px]">
        <div className="space-y-4">
          {tab === "editor" && (
            <>
              <div className="card p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <label className="text-xs font-semibold uppercase tracking-wider text-[var(--muted)]">
                    Adicionar alimento à refeição selecionada ({meals[activeMealIdx]?.name || "—"}) · Ctrl+K
                  </label>
                  <button type="button" className="text-xs font-medium text-[var(--brand)] underline" onClick={addEmptyMeal}>
                    + Nova refeição
                  </button>
                </div>
                <input
                  ref={searchInputRef}
                  className="input mt-2"
                  placeholder="Buscar na base TACO / IBGE / Próprios (ex: arroz, aipim, tapioca, frango…)"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                />
                {searchQuery.trim().length > 0 && (
                  <div className="mt-2 max-h-64 divide-y overflow-y-auto rounded-xl border bg-white">
                    {searching && <p className="p-3 text-xs text-[var(--muted)]">Buscando…</p>}
                    {!searching && searchResults.length === 0 && (
                      <p className="p-3 text-xs text-[var(--muted)]">Nenhum alimento encontrado.</p>
                    )}
                    {searchResults.map((f) => (
                      <button
                        key={f.id}
                        type="button"
                        onClick={() => addFoodToMeal(f)}
                        className="flex w-full items-center justify-between gap-3 px-3 py-2 text-left text-sm hover:bg-[var(--paper)]"
                      >
                        <div>
                          <span className="font-medium">{f.name}</span>
                          <span className="ml-2 rounded-full bg-[var(--paper)] px-2 py-0.5 text-[10px] font-semibold">
                            {f.source}
                          </span>
                          {f.measures[0] && (
                            <span className="block text-xs text-[var(--muted)]">
                              Medida padrão: {f.measures[0].label} ({f.measures[0].grams}g)
                            </span>
                          )}
                        </div>
                        <span className="shrink-0 text-xs text-[var(--muted)]">
                          {Math.round(f.energyKcal)} kcal · P{Math.round(f.proteinG)} C{Math.round(f.carbsG)} G{Math.round(f.fatG)}
                        </span>
                      </button>
                    ))}
                  </div>
                )}
              </div>

              {meals.map((meal, mealIdx) => {
                const mTotals = summary.byMeal[mealIdx]?.totals;
                const isSelected = activeMealIdx === mealIdx;
                return (
                  <div
                    key={mealIdx}
                    onClick={() => setActiveMealIdx(mealIdx)}
                    className={`card p-5 transition ${isSelected ? "ring-2 ring-[var(--brand)]" : ""}`}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-2">
                        <input
                          className="font-heading bg-transparent text-xl outline-none focus:underline"
                          value={meal.name}
                          onChange={(e) =>
                            setMeals((prev) => prev.map((m, i) => (i === mealIdx ? { ...m, name: e.target.value } : m)))
                          }
                        />
                        <input
                          className="input !w-24 !py-1 text-xs"
                          placeholder="08:00"
                          value={meal.time || ""}
                          onChange={(e) =>
                            setMeals((prev) => prev.map((m, i) => (i === mealIdx ? { ...m, time: e.target.value } : m)))
                          }
                        />
                      </div>
                      <div className="flex items-center gap-2 text-xs text-[var(--muted)]">
                        {mTotals && (
                          <span>
                            {Math.round(mTotals.energyKcal)} kcal · P{Math.round(mTotals.proteinG)}g C{Math.round(mTotals.carbsG)}g G
                            {Math.round(mTotals.fatG)}g
                          </span>
                        )}
                        <button type="button" className="underline" onClick={() => duplicateMeal(mealIdx)}>
                          Duplicar
                        </button>
                        {meals.length > 1 && (
                          <button
                            type="button"
                            className="text-red-700 underline"
                            onClick={() => setMeals((prev) => prev.filter((_, i) => i !== mealIdx))}
                          >
                            Remover
                          </button>
                        )}
                      </div>
                    </div>

                    <div className="mt-4 space-y-3">
                      {meal.items.length === 0 && (
                        <p className="text-xs text-[var(--muted)]">
                          Clique na busca acima para adicionar alimentos a {meal.name}.
                        </p>
                      )}
                      {meal.items.map((item, itemIdx) => (
                        <div key={itemIdx} className="rounded-xl border bg-white p-3">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <p className="font-medium text-sm">{item.food.name}</p>
                            <div className="flex items-center gap-2 text-xs">
                              <button
                                type="button"
                                className="rounded-full bg-[var(--paper)] px-2.5 py-1 font-medium text-[var(--brand)]"
                                onClick={() => openSubstitutions(mealIdx, itemIdx)}
                              >
                                Substituições ({item.substitutions.length})
                              </button>
                              <button
                                type="button"
                                className="text-red-700"
                                onClick={() => removeItem(mealIdx, itemIdx)}
                              >
                                ×
                              </button>
                            </div>
                          </div>

                          <div className="mt-2 grid gap-2 sm:grid-cols-4">
                            <input
                              type="number"
                              step="0.5"
                              min="0.5"
                              className="input !py-1.5 text-sm"
                              value={item.quantity}
                              onChange={(e) => {
                                const q = Math.max(0.5, Number(e.target.value) || 0.5);
                                const g = item.measure ? Math.round(q * item.measure.grams) : q;
                                updateItem(mealIdx, itemIdx, { quantity: q, grams: g });
                              }}
                            />
                            <select
                              className="input !py-1.5 text-sm sm:col-span-2"
                              value={item.measureId || "__grams__"}
                              onChange={(e) => {
                                const val = e.target.value;
                                if (val === "__grams__") {
                                  updateItem(mealIdx, itemIdx, { measureId: null, measure: null, quantity: item.grams });
                                } else {
                                  const m = item.food.measures.find((x) => x.id === val) || null;
                                  if (m) {
                                    const q = Math.max(0.5, Math.round((item.grams / m.grams) * 2) / 2);
                                    updateItem(mealIdx, itemIdx, {
                                      measureId: m.id,
                                      measure: m,
                                      quantity: q,
                                      grams: Math.round(q * m.grams),
                                    });
                                  }
                                }
                              }}
                            >
                              {item.food.measures.map((m) => (
                                <option key={m.id} value={m.id}>
                                  {m.label} ({m.grams}g)
                                </option>
                              ))}
                              <option value="__grams__">Gramas (g)</option>
                            </select>
                            <div className="flex items-center justify-end text-xs text-[var(--muted)]">
                              {Math.round(item.grams)}g · {Math.round((item.food.energyKcal * item.grams) / 100)} kcal
                            </div>
                          </div>

                          {item.substitutions.length > 0 && (
                            <div className="mt-2 flex flex-wrap gap-1.5">
                              {item.substitutions.map((s, sIdx) => (
                                <span
                                  key={sIdx}
                                  className="inline-flex items-center gap-1 rounded-full bg-[var(--paper)] px-2.5 py-0.5 text-xs"
                                >
                                  ↔ {s.food.name}: {s.measure ? `${s.quantity}× ${s.measure.label}` : `${Math.round(s.grams)}g`}
                                  <button
                                    type="button"
                                    className="ml-1 text-red-700"
                                    onClick={() =>
                                      updateItem(mealIdx, itemIdx, {
                                        substitutions: item.substitutions.filter((_, i) => i !== sIdx),
                                      })
                                    }
                                  >
                                    ×
                                  </button>
                                </span>
                              ))}
                            </div>
                          )}
                        </div>
                      ))}
                    </div>
                  </div>
                );
              })}

              <div className="card p-5">
                <label className="text-xs font-semibold uppercase tracking-wider text-[var(--muted)]">
                  Orientações gerais do plano
                </label>
                <textarea
                  className="input mt-2 min-h-24"
                  placeholder="Ex.: Priorizar temperos naturais, mastigar bem, ajustar horários conforme treino…"
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                />
              </div>
            </>
          )}

          {tab === "shopping" && (
            <div className="card p-6 space-y-4">
              <div className="flex items-center justify-between">
                <h2 className="font-heading text-2xl">Lista de compras automática</h2>
                <div className="flex gap-2">
                  {[7, 14, 30].map((d) => (
                    <button
                      key={d}
                      type="button"
                      className={`btn !px-3 !py-1 text-xs ${shopDays === d ? "btn-primary" : "btn-ghost"}`}
                      onClick={() => setShopDays(d)}
                    >
                      {d} dias
                    </button>
                  ))}
                </div>
              </div>
              {shoppingList.map((group) => (
                <div key={group.category}>
                  <h3 className="text-sm font-semibold text-[var(--accent)]">{group.category}</h3>
                  <ul className="mt-1 space-y-1 text-sm">
                    {group.items.map((it) => (
                      <li key={it.foodId} className="flex justify-between border-b py-1">
                        <span>{it.name}</span>
                        <span className="font-medium">{it.displayAmount}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              ))}
              {shoppingList.length === 0 && <p className="text-sm text-[var(--muted)]">Adicione alimentos ao plano primeiro.</p>}
            </div>
          )}

          {tab === "recipes" && (
            <div className="space-y-4">
              {recipes.length === 0 && (
                <div className="card p-6 text-sm text-[var(--muted)]">
                  Nenhuma receita gerada ainda. Clique em <strong>Gerar receitas IA</strong> para criar receitas usando os ingredientes deste plano.
                </div>
              )}
              {recipes.map((r, i) => (
                <div key={i} className="card p-5">
                  <div className="flex items-baseline justify-between">
                    <h3 className="font-heading text-xl">{r.title}</h3>
                    <span className="text-xs text-[var(--muted)]">{r.prepTimeMin} min</span>
                  </div>
                  <p className="mt-2 text-xs font-semibold uppercase text-[var(--muted)]">Ingredientes</p>
                  <ul className="mt-1 list-disc pl-5 text-sm">
                    {r.ingredients.map((ing, ii) => (
                      <li key={ii}>{ing}</li>
                    ))}
                  </ul>
                  <p className="mt-3 text-xs font-semibold uppercase text-[var(--muted)]">Modo de preparo</p>
                  <ol className="mt-1 list-decimal pl-5 text-sm space-y-1">
                    {r.steps.map((st, si) => (
                      <li key={si}>{st}</li>
                    ))}
                  </ol>
                  {r.tip && <p className="mt-2 text-xs text-[var(--brand)]">Dica: {r.tip}</p>}
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Sticky sidebar with real-time targets */}
        <aside className="space-y-4 lg:sticky lg:top-6 lg:self-start">
          <div className="card p-5 space-y-4">
            <h2 className="font-heading text-xl">Resumo nutricional</h2>

            {[
              { label: "Energia", val: Math.round(summary.total.energyKcal), target: targetKcal, unit: "kcal" },
              { label: `Proteína (${summary.macroPct.protein}%)`, val: Math.round(summary.total.proteinG), target: targetProteinG, unit: "g" },
              { label: `Carboidrato (${summary.macroPct.carbs}%)`, val: Math.round(summary.total.carbsG), target: targetCarbsG, unit: "g" },
              { label: `Gordura (${summary.macroPct.fat}%)`, val: Math.round(summary.total.fatG), target: targetFatG, unit: "g" },
            ].map((row) => {
              const pct = row.target > 0 ? Math.min(130, Math.round((row.val / row.target) * 100)) : 0;
              return (
                <div key={row.label}>
                  <div className="flex justify-between text-xs">
                    <span>{row.label}</span>
                    <span className="font-semibold">
                      {row.val} / {Math.round(row.target)} {row.unit}
                    </span>
                  </div>
                  <div className="mt-1 h-2 overflow-hidden rounded-full bg-[var(--paper)]">
                    <div
                      className="h-full rounded-full"
                      style={{
                        width: `${Math.min(100, pct)}%`,
                        background: pct > 110 ? "var(--accent)" : "var(--brand)",
                      }}
                    />
                  </div>
                </div>
              );
            })}

            {summary.perKg && (
              <div className="rounded-xl bg-[var(--paper)] p-3 text-xs space-y-1">
                <p className="font-semibold">Relativo ao peso ({patientWeightKg} kg)</p>
                <p>
                  P: {summary.perKg.protein} g/kg · C: {summary.perKg.carbs} g/kg · G: {summary.perKg.fat} g/kg
                </p>
              </div>
            )}

            <div className="border-t pt-3 text-xs text-[var(--muted)] space-y-1">
              <p>Fibras: {Math.round(summary.total.fiberG)} g · Sódio: {Math.round(summary.total.sodiumMg)} mg</p>
              <p>Cálcio: {Math.round(summary.total.calciumMg)} mg · Ferro: {summary.total.ironMg.toFixed(1)} mg</p>
              <p>Potássio: {Math.round(summary.total.potassiumMg)} mg · Vit. C: {Math.round(summary.total.vitaminCMg)} mg</p>
            </div>
          </div>

          <div className="card p-5 space-y-2 text-xs">
            <p className="font-semibold">Metas do plano</p>
            <div className="grid grid-cols-2 gap-2">
              <label>
                Kcal
                <input type="number" className="input !py-1 mt-1" value={targetKcal} onChange={(e) => setTargetKcal(Number(e.target.value))} />
              </label>
              <label>
                Água (ml)
                <input type="number" className="input !py-1 mt-1" value={waterMl} onChange={(e) => setWaterMl(Number(e.target.value))} />
              </label>
              <label>
                Proteína (g)
                <input type="number" className="input !py-1 mt-1" value={targetProteinG} onChange={(e) => setTargetProteinG(Number(e.target.value))} />
              </label>
              <label>
                Carbo (g)
                <input type="number" className="input !py-1 mt-1" value={targetCarbsG} onChange={(e) => setTargetCarbsG(Number(e.target.value))} />
              </label>
              <label>
                Gordura (g)
                <input type="number" className="input !py-1 mt-1" value={targetFatG} onChange={(e) => setTargetFatG(Number(e.target.value))} />
              </label>
            </div>
          </div>
        </aside>
      </div>

      {subModal && (
        <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/45 backdrop-blur-[2px] sm:items-center sm:p-4">
          <div className="animate-sheet-up pb-safe card max-h-[85dvh] w-full max-w-lg overflow-y-auto rounded-t-[1.75rem] rounded-b-none p-5 sm:rounded-3xl sm:p-6">
            <div className="flex items-start justify-between">
              <div>
                <h3 className="font-heading text-xl">Substituições automáticas</h3>
                <p className="text-xs text-[var(--muted)]">Baseado em: {subModal.sourceName}</p>
              </div>
              <button type="button" className="text-lg" onClick={() => setSubModal(null)}>
                ×
              </button>
            </div>
            <div className="mt-4 space-y-2">
              {subModal.suggestions.map((s) => (
                <div key={s.foodId} className="flex items-center justify-between gap-2 rounded-xl border bg-white p-3 text-sm">
                  <div>
                    <p className="font-medium">{s.foodName}</p>
                    <p className="text-xs text-[var(--muted)]">
                      {s.measure ? `${s.measure.quantity} × ${s.measure.label} (${Math.round(s.grams)}g)` : `${Math.round(s.grams)}g`} ·
                      diferença {s.deltaPct > 0 ? "+" : ""}
                      {s.deltaPct}%
                    </p>
                  </div>
                  <button type="button" className="btn btn-primary !px-3 !py-1 text-xs" onClick={() => addSubstitution(s)}>
                    + Adicionar
                  </button>
                </div>
              ))}
              {subModal.suggestions.length === 0 && (
                <p className="text-sm text-[var(--muted)]">Sem equivalentes cadastrados neste grupo.</p>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
