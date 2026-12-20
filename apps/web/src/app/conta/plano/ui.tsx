"use client";

import { useEffect, useState } from "react";
import {
  FileDown,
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
} from "lucide-react";
import { requestWakeLock, shareContent, vibrateLight, type WakeLockSentinel } from "@/lib/device";

interface ViewerPlan {
  id: string;
  title: string;
  notes?: string | null;
  bodyMd?: string | null;
  filePath?: string | null;
  waterMl?: number | null;
  recipes: Array<{ title: string; prepTimeMin: number; ingredients: string[]; steps: string[]; tip?: string }>;
  meals: Array<{
    id: string;
    name: string;
    time?: string | null;
    notes?: string | null;
    items: Array<{
      id: string;
      foodId: string;
      foodName: string;
      measureId?: string | null;
      measureLabel?: string | null;
      quantity: number;
      grams: number;
      notes?: string | null;
      substitutions: Array<{
        id: string;
        foodName: string;
        measureLabel?: string | null;
        quantity: number;
        grams: number;
      }>;
    }>;
  }>;
}

interface ShoppingGroup {
  category: string;
  items: Array<{ foodId: string; name: string; displayAmount: string }>;
}

export function PatientPlanViewer({
  plan,
  summary,
  shopping,
}: {
  plan: ViewerPlan;
  summary: { kcal: number; proteinG: number; carbsG: number; fatG: number; fiberG: number } | null;
  shopping: ShoppingGroup[];
}) {
  const [tab, setTab] = useState<"meals" | "shopping" | "recipes">("meals");
  const [checkedShop, setCheckedShop] = useState<Record<string, boolean>>({});
  const [doneMeals, setDoneMeals] = useState<Record<string, boolean>>({});
  const [subItem, setSubItem] = useState<ViewerPlan["meals"][number]["items"][number] | null>(null);
  const [wakeLock, setWakeLock] = useState<WakeLockSentinel | null>(null);
  const [toast, setToast] = useState("");
  const [loggingMealId, setLoggingMealId] = useState<string | null>(null);

  useEffect(() => {
    fetch("/api/patient/plan-snapshot").catch(() => null);
    try {
      const saved = localStorage.getItem(`apnutri_shop_${plan.id}`);
      if (saved) setCheckedShop(JSON.parse(saved));
    } catch {
      /* ignore */
    }
  }, [plan.id]);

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
      localStorage.setItem(`apnutri_shop_${plan.id}`, JSON.stringify(next));
      return next;
    });
  }

  function clearShopChecks() {
    vibrateLight(12);
    setCheckedShop({});
    localStorage.removeItem(`apnutri_shop_${plan.id}`);
  }

  async function logMealDone(meal: ViewerPlan["meals"][number]) {
    if (loggingMealId) return;
    setLoggingMealId(meal.id);
    vibrateLight([18, 36, 18]);
    try {
      for (const it of meal.items) {
        await fetch("/api/diary", {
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
      }
      setDoneMeals((prev) => ({ ...prev, [meal.id]: true }));
      setToast(`"${meal.name}" registrada no Diário de hoje!`);
    } finally {
      setLoggingMealId(null);
    }
  }

  async function shareShoppingList() {
    const text = shopping
      .map((g) => `${g.category}:\n${g.items.map((i) => `- ${i.name} (${i.displayAmount})`).join("\n")}`)
      .join("\n\n");
    const status = await shareContent({ title: `Lista de compras — ${plan.title}`, text });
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

  const totalShopItems = shopping.reduce((acc, g) => acc + g.items.length, 0);
  const checkedShopCount = shopping.reduce(
    (acc, g) => acc + g.items.filter((i) => checkedShop[i.foodId]).length,
    0,
  );
  const shopPct = totalShopItems > 0 ? Math.round((checkedShopCount / totalShopItems) * 100) : 0;

  return (
    <div className="space-y-4">
      {/* Plan Header & Macros */}
      <div className="card p-4 sm:p-5 space-y-4">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <h2 className="font-heading text-2xl leading-tight text-[var(--ink)]">{plan.title}</h2>
            {plan.notes && <p className="mt-1 text-xs leading-relaxed text-[var(--muted)]">{plan.notes}</p>}
          </div>
          <a
            href={`/api/meal-plans/${plan.id}/pdf`}
            target="_blank"
            rel="noreferrer"
            className="btn btn-ghost btn-sm shrink-0"
            title="Baixar PDF do plano"
          >
            <FileDown className="h-4 w-4" />
            <span>PDF</span>
          </a>
        </div>

        {summary && plan.meals.length > 0 && (
          <div className="grid grid-cols-4 gap-2">
            {[
              { label: "Energia", value: `${summary.kcal}`, unit: "kcal" },
              { label: "Proteína", value: `${summary.proteinG}`, unit: "g" },
              { label: "Carbo", value: `${summary.carbsG}`, unit: "g" },
              { label: "Gordura", value: `${summary.fatG}`, unit: "g" },
            ].map((m) => (
              <div key={m.label} className="rounded-xl bg-[var(--paper)]/80 px-2.5 py-2 text-center">
                <p className="text-[10px] font-semibold uppercase tracking-wider text-[var(--muted)]">{m.label}</p>
                <p className="font-heading text-base leading-tight text-[var(--ink)] mt-0.5">
                  {m.value}
                  <span className="font-body text-[10px] font-medium text-[var(--muted)]"> {m.unit}</span>
                </p>
              </div>
            ))}
          </div>
        )}
      </div>

      {toast && (
        <div
          role="status"
          className="animate-fade-in flex items-center justify-between gap-2 rounded-2xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs font-semibold text-emerald-900"
        >
          <span>{toast}</span>
          <button type="button" onClick={() => setToast("")} aria-label="Fechar aviso">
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
              <UtensilsCrossed className="h-3.5 w-3.5" />
              <span>Refeições</span>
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
              <ShoppingCart className="h-3.5 w-3.5" />
              <span>Compras</span>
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
              <ChefHat className="h-3.5 w-3.5" />
              <span>Receitas</span>
            </button>
          </div>

          {tab === "meals" && (
            <div className="space-y-3.5">
              {plan.meals.map((meal) => {
                const isDone = Boolean(doneMeals[meal.id]);
                const isLogging = loggingMealId === meal.id;
                return (
                  <article key={meal.id} className="card overflow-hidden">
                    <div className="flex items-center justify-between gap-2 border-b border-[color-mix(in_oklab,var(--ink)_7%,transparent)] bg-[var(--paper)]/45 px-4 py-3">
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <h3 className="font-heading truncate text-lg text-[var(--ink)]">{meal.name}</h3>
                          {meal.time && (
                            <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-[var(--surface)] px-2 py-0.5 text-[11px] font-semibold text-[var(--accent)] border border-[color-mix(in_oklab,var(--ink)_8%,transparent)]">
                              <Clock className="h-3 w-3" />
                              {meal.time}
                            </span>
                          )}
                        </div>
                      </div>
                      <button
                        type="button"
                        disabled={isDone || isLogging}
                        onClick={() => logMealDone(meal)}
                        className={`btn btn-sm shrink-0 ${
                          isDone
                            ? "border border-emerald-200 bg-emerald-50 text-emerald-800"
                            : "btn-ghost"
                        }`}
                      >
                        <Check className="h-3.5 w-3.5" />
                        <span>{isDone ? "Feita" : isLogging ? "Salvando…" : "Marcar feita"}</span>
                      </button>
                    </div>

                    <ul className="divide-y divide-[color-mix(in_oklab,var(--ink)_6%,transparent)] px-4">
                      {meal.items.map((it) => (
                        <li key={it.id} className="flex items-center justify-between gap-3 py-3 text-sm">
                          <div className="min-w-0">
                            <p className="font-medium text-[var(--ink)] leading-snug">{it.foodName}</p>
                            <p className="mt-0.5 text-xs text-[var(--muted)]">
                              {it.measureLabel
                                ? `${it.quantity} × ${it.measureLabel} (${Math.round(it.grams)}g)`
                                : `${Math.round(it.grams)}g`}
                              {it.notes ? ` · ${it.notes}` : ""}
                            </p>
                          </div>
                          {it.substitutions.length > 0 && (
                            <button
                              type="button"
                              onClick={() => {
                                vibrateLight(10);
                                setSubItem(it);
                              }}
                              className="inline-flex shrink-0 items-center gap-1 rounded-full border border-[color-mix(in_oklab,var(--brand)_22%,transparent)] bg-[color-mix(in_oklab,var(--brand)_8%,transparent)] px-3 py-1.5 text-xs font-semibold text-[var(--brand)] active:scale-95"
                            >
                              <ArrowLeftRight className="h-3 w-3" />
                              Trocas ({it.substitutions.length})
                            </button>
                          )}
                        </li>
                      ))}
                    </ul>
                    {meal.notes && (
                      <div className="border-t border-[color-mix(in_oklab,var(--ink)_6%,transparent)] bg-[var(--paper)]/35 px-4 py-2.5 text-xs text-[var(--muted)]">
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
              <div className="flex items-start justify-between gap-3">
                <div>
                  <h3 className="font-heading text-xl">Lista de compras (7 dias)</h3>
                  <p className="text-xs text-[var(--muted)]">
                    Salva no aparelho — funciona no mercado mesmo sem sinal.
                  </p>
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

              {totalShopItems > 0 && (
                <div className="space-y-1.5">
                  <div className="flex justify-between text-xs font-semibold text-[var(--muted)]">
                    <span>
                      {checkedShopCount} de {totalShopItems} itens no carrinho
                    </span>
                    <span>{shopPct}%</span>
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
                {shopping.map((g) => (
                  <div key={g.category}>
                    <p className="mb-1 text-[11px] font-bold uppercase tracking-wider text-[var(--accent)]">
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
                            className="flex min-h-[48px] w-full items-center justify-between gap-3 py-2.5 text-left text-sm transition active:bg-[var(--paper)]/60"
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
                              <span className={`truncate ${done ? "line-through text-[var(--muted)]" : "text-[var(--ink)] font-medium"}`}>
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
              <div className="card flex items-center justify-between gap-3 p-3.5">
                <div className="flex items-center gap-2.5 min-w-0">
                  <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-amber-50 text-amber-600">
                    <Sun className="h-4 w-4" />
                  </div>
                  <div className="min-w-0">
                    <p className="text-xs font-semibold text-[var(--ink)]">Modo cozinha</p>
                    <p className="truncate text-[11px] text-[var(--muted)]">Mantém a tela acesa durante o preparo</p>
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
                  <article key={i} className="card p-4 sm:p-5 space-y-3">
                    <div className="flex items-start justify-between gap-2">
                      <h3 className="font-heading text-xl text-[var(--ink)]">{r.title}</h3>
                      <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-[var(--paper)] px-2.5 py-1 text-xs font-semibold text-[var(--muted)]">
                        <Clock className="h-3 w-3" />
                        {r.prepTimeMin} min
                      </span>
                    </div>
                    <div>
                      <p className="text-[11px] font-bold uppercase tracking-wider text-[var(--muted)]">Ingredientes</p>
                      <ul className="mt-1.5 space-y-1 pl-4 list-disc text-sm text-[var(--ink)]">
                        {r.ingredients.map((ing, ii) => (
                          <li key={ii}>{ing}</li>
                        ))}
                      </ul>
                    </div>
                    <div>
                      <p className="text-[11px] font-bold uppercase tracking-wider text-[var(--muted)]">Preparo</p>
                      <ol className="mt-1.5 space-y-1.5 pl-4 list-decimal text-sm text-[var(--ink)]">
                        {r.steps.map((st, si) => (
                          <li key={si}>{st}</li>
                        ))}
                      </ol>
                    </div>
                    {r.tip && (
                      <div className="rounded-xl bg-[color-mix(in_oklab,var(--brand)_8%,transparent)] px-3.5 py-2.5 text-xs font-medium text-[var(--brand)]">
                        Dica: {r.tip}
                      </div>
                    )}
                  </article>
                ))
              )}
            </div>
          )}
        </>
      ) : (
        plan.bodyMd && (
          <article className="card p-5">
            <pre className="whitespace-pre-wrap font-body text-sm leading-relaxed">{plan.bodyMd}</pre>
          </article>
        )
      )}

      {/* Native Bottom Sheet for Substitutions */}
      {subItem && (
        <div
          className="fixed inset-0 z-50 flex items-end justify-center sm:items-center sm:p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Opções de substituição"
        >
          <div
            className="fixed inset-0 bg-black/45 backdrop-blur-[2px] animate-fade-in"
            onClick={() => setSubItem(null)}
            aria-hidden="true"
          />
          <div className="animate-sheet-up pb-safe relative z-10 flex max-h-[82dvh] w-full max-w-md flex-col rounded-t-[1.75rem] bg-[var(--surface)] shadow-2xl sm:rounded-3xl">
            <div className="flex justify-center pt-2.5 pb-1 sm:hidden">
              <div className="h-1.5 w-11 rounded-full bg-[color-mix(in_oklab,var(--ink)_15%,transparent)]" />
            </div>
            <div className="flex items-start justify-between gap-3 border-b border-[color-mix(in_oklab,var(--ink)_7%,transparent)] px-5 py-3.5">
              <div className="min-w-0">
                <h3 className="font-heading text-xl text-[var(--ink)]">Opções de troca</h3>
                <p className="mt-0.5 text-xs text-[var(--muted)]">
                  No lugar de <strong className="text-[var(--ink)]">{subItem.foodName}</strong> (
                  {subItem.measureLabel
                    ? `${subItem.quantity}× ${subItem.measureLabel}`
                    : `${Math.round(subItem.grams)}g`}
                  )
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSubItem(null)}
                className="btn-icon bg-[var(--paper)] text-[var(--muted)]"
                aria-label="Fechar"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <ul className="pwa-scroll space-y-2.5 p-5">
              {subItem.substitutions.map((s) => (
                <li
                  key={s.id}
                  className="flex items-center justify-between gap-3 rounded-2xl border border-[color-mix(in_oklab,var(--ink)_7%,transparent)] bg-[var(--paper)]/70 p-3.5 text-sm"
                >
                  <div className="min-w-0">
                    <p className="font-semibold text-[var(--ink)]">{s.foodName}</p>
                    <p className="mt-0.5 text-xs text-[var(--muted)]">
                      {s.measureLabel
                        ? `${s.quantity} × ${s.measureLabel} (${Math.round(s.grams)}g)`
                        : `${Math.round(s.grams)}g`}
                    </p>
                  </div>
                  <ArrowLeftRight className="h-4 w-4 shrink-0 text-[var(--brand)]" />
                </li>
              ))}
            </ul>
          </div>
        </div>
      )}
    </div>
  );
}
