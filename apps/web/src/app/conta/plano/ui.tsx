"use client";

import { useEffect, useState } from "react";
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

  useEffect(() => {
    // Cache offline snapshot & restore supermarket checklist
    fetch("/api/patient/plan-snapshot").catch(() => null);
    try {
      const saved = localStorage.getItem(`apnutri_shop_${plan.id}`);
      if (saved) setCheckedShop(JSON.parse(saved));
    } catch {
      /* ignore */
    }
  }, [plan.id]);

  function toggleShop(foodId: string) {
    vibrateLight(12);
    setCheckedShop((prev) => {
      const next = { ...prev, [foodId]: !prev[foodId] };
      localStorage.setItem(`apnutri_shop_${plan.id}`, JSON.stringify(next));
      return next;
    });
  }

  async function logMealDone(meal: ViewerPlan["meals"][number]) {
    vibrateLight([20, 40, 20]);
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
    setToast(`"${meal.name}" registrada no seu Diário de hoje!`);
  }

  async function shareShoppingList() {
    const text = shopping
      .map((g) => `${g.category}:\n${g.items.map((i) => `- ${i.name} (${i.displayAmount})`).join("\n")}`)
      .join("\n\n");
    const status = await shareContent({ title: `Lista de compras — ${plan.title}`, text });
    setToast(status === "copied" ? "Lista copiada para a área de transferência!" : status === "shared" ? "Lista compartilhada!" : "");
  }

  async function toggleWakeLock() {
    if (wakeLock) {
      await wakeLock.release();
      setWakeLock(null);
      setToast("Bloqueio de tela restaurado.");
    } else {
      const lock = await requestWakeLock();
      if (lock) {
        setWakeLock(lock);
        setToast("Tela mantida acesa enquanto você cozinha!");
      } else {
        setToast("Seu navegador não suporta Wake Lock.");
      }
    }
  }

  return (
    <div className="space-y-5">
      <div className="card p-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="font-heading text-2xl">{plan.title}</h2>
            {summary && plan.meals.length > 0 && (
              <p className="mt-1 text-xs text-[var(--muted)]">
                {summary.kcal} kcal · P {summary.proteinG}g · C {summary.carbsG}g · G {summary.fatG}g · Fibras {summary.fiberG}g
                {plan.waterMl ? ` · Água ${(plan.waterMl / 1000).toFixed(1)}L` : ""}
              </p>
            )}
          </div>
          <a href={`/api/meal-plans/${plan.id}/pdf`} target="_blank" className="btn btn-primary !py-2 text-xs">
            Baixar PDF
          </a>
        </div>
        {plan.notes && <p className="mt-3 text-sm text-[var(--muted)]">{plan.notes}</p>}
      </div>

      {toast && <div className="card bg-emerald-50 p-3 text-xs font-medium text-emerald-900">{toast}</div>}

      {plan.meals.length > 0 ? (
        <>
          <div className="flex flex-wrap gap-2">
            <button className={`btn text-xs ${tab === "meals" ? "btn-primary" : "btn-ghost"}`} onClick={() => setTab("meals")}>
              Refeições ({plan.meals.length})
            </button>
            <button className={`btn text-xs ${tab === "shopping" ? "btn-primary" : "btn-ghost"}`} onClick={() => setTab("shopping")}>
              Lista de compras (offline)
            </button>
            <button className={`btn text-xs ${tab === "recipes" ? "btn-primary" : "btn-ghost"}`} onClick={() => setTab("recipes")}>
              Receitas ({plan.recipes.length})
            </button>
          </div>

          {tab === "meals" && (
            <div className="space-y-4">
              {plan.meals.map((meal) => (
                <article key={meal.id} className="card p-5 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2 border-b pb-2">
                    <div>
                      <h3 className="font-heading text-xl">{meal.name}</h3>
                      {meal.time && <p className="text-xs font-semibold text-[var(--accent)]">{meal.time}</p>}
                    </div>
                    <button
                      type="button"
                      disabled={doneMeals[meal.id]}
                      onClick={() => logMealDone(meal)}
                      className={`btn !px-3 !py-1.5 text-xs ${doneMeals[meal.id] ? "bg-emerald-100 text-emerald-900" : "btn-ghost"}`}
                    >
                      {doneMeals[meal.id] ? "✓ Feita hoje" : "Marcar como feita"}
                    </button>
                  </div>

                  <ul className="space-y-2.5">
                    {meal.items.map((it) => (
                      <li key={it.id} className="flex flex-wrap items-center justify-between gap-2 text-sm">
                        <div>
                          <p className="font-medium">{it.foodName}</p>
                          <p className="text-xs text-[var(--muted)]">
                            {it.measureLabel
                              ? `${it.quantity} × ${it.measureLabel} (${Math.round(it.grams)}g)`
                              : `${Math.round(it.grams)}g`}
                            {it.notes ? ` · ${it.notes}` : ""}
                          </p>
                        </div>
                        {it.substitutions.length > 0 && (
                          <button
                            type="button"
                            onClick={() => setSubItem(it)}
                            className="rounded-full bg-[var(--paper)] px-3 py-1 text-xs font-medium text-[var(--brand)]"
                          >
                            Ver trocas ({it.substitutions.length})
                          </button>
                        )}
                      </li>
                    ))}
                  </ul>
                  {meal.notes && <p className="text-xs text-[var(--muted)]">{meal.notes}</p>}
                </article>
              ))}
            </div>
          )}

          {tab === "shopping" && (
            <div className="card p-5 space-y-4">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <h3 className="font-heading text-xl">Lista de compras (7 dias)</h3>
                  <p className="text-xs text-[var(--muted)]">Salva localmente — funciona no mercado mesmo sem sinal.</p>
                </div>
                <button type="button" className="btn btn-primary !py-1.5 text-xs" onClick={shareShoppingList}>
                  Compartilhar
                </button>
              </div>
              {shopping.map((g) => (
                <div key={g.category}>
                  <p className="text-xs font-semibold uppercase tracking-wider text-[var(--accent)]">{g.category}</p>
                  <div className="mt-1 divide-y">
                    {g.items.map((it) => {
                      const done = Boolean(checkedShop[it.foodId]);
                      return (
                        <label key={it.foodId} className="flex cursor-pointer items-center justify-between gap-3 py-2 text-sm">
                          <span className="flex items-center gap-2">
                            <input type="checkbox" checked={done} onChange={() => toggleShop(it.foodId)} />
                            <span className={done ? "line-through opacity-50" : ""}>{it.name}</span>
                          </span>
                          <span className="text-xs font-semibold text-[var(--muted)]">{it.displayAmount}</span>
                        </label>
                      );
                    })}
                  </div>
                </div>
              ))}
            </div>
          )}

          {tab === "recipes" && (
            <div className="space-y-4">
              <div className="flex justify-end">
                <button type="button" className={`btn text-xs ${wakeLock ? "btn-primary" : "btn-ghost"}`} onClick={toggleWakeLock}>
                  {wakeLock ? "Tela acesa ativa ✓" : "Manter tela acesa (cozinha)"}
                </button>
              </div>
              {plan.recipes.length === 0 && (
                <div className="card p-6 text-sm text-[var(--muted)]">Nenhuma receita anexada a este plano ainda.</div>
              )}
              {plan.recipes.map((r, i) => (
                <article key={i} className="card p-5 space-y-2">
                  <div className="flex items-baseline justify-between">
                    <h3 className="font-heading text-xl">{r.title}</h3>
                    <span className="text-xs text-[var(--muted)]">{r.prepTimeMin} min</span>
                  </div>
                  <p className="text-xs font-semibold uppercase text-[var(--muted)]">Ingredientes</p>
                  <ul className="list-disc pl-5 text-sm">
                    {r.ingredients.map((ing, ii) => (
                      <li key={ii}>{ing}</li>
                    ))}
                  </ul>
                  <p className="pt-2 text-xs font-semibold uppercase text-[var(--muted)]">Preparo</p>
                  <ol className="list-decimal pl-5 text-sm space-y-1">
                    {r.steps.map((st, si) => (
                      <li key={si}>{st}</li>
                    ))}
                  </ol>
                  {r.tip && <p className="text-xs text-[var(--brand)]">Dica: {r.tip}</p>}
                </article>
              ))}
            </div>
          )}
        </>
      ) : (
        plan.bodyMd && (
          <article className="card p-6">
            <pre className="whitespace-pre-wrap font-body text-sm">{plan.bodyMd}</pre>
          </article>
        )
      )}

      {subItem && (
        <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/40 p-4 sm:items-center">
          <div className="card w-full max-w-md p-6">
            <div className="flex items-start justify-between">
              <div>
                <h3 className="font-heading text-xl">Opções de substituição</h3>
                <p className="text-xs text-[var(--muted)]">
                  No lugar de {subItem.foodName} (
                  {subItem.measureLabel ? `${subItem.quantity}× ${subItem.measureLabel}` : `${Math.round(subItem.grams)}g`})
                </p>
              </div>
              <button className="text-lg" onClick={() => setSubItem(null)}>
                ×
              </button>
            </div>
            <ul className="mt-4 space-y-2 text-sm">
              {subItem.substitutions.map((s) => (
                <li key={s.id} className="rounded-xl bg-[var(--paper)] p-3">
                  <p className="font-medium">{s.foodName}</p>
                  <p className="text-xs text-[var(--muted)]">
                    {s.measureLabel ? `${s.quantity} × ${s.measureLabel} (${Math.round(s.grams)}g)` : `${Math.round(s.grams)}g`}
                  </p>
                </li>
              ))}
            </ul>
          </div>
        </div>
      )}
    </div>
  );
}
