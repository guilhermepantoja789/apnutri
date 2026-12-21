"use client";

import { useState } from "react";
import { Check, Droplets, Plus } from "lucide-react";
import { vibrateLight } from "@/lib/device";
import { ProgressRing } from "@/components/visual-rings";

export function QuickHydrationCard({
  initialWaterMl,
  goalMl,
}: {
  initialWaterMl: number;
  goalMl: number;
}) {
  const [waterMl, setWaterMl] = useState(initialWaterMl);
  const [busy, setBusy] = useState(false);

  const safeGoal = Math.max(500, goalMl);
  const pct = Math.min(100, Math.round((waterMl / safeGoal) * 100));
  const goalReached = waterMl >= safeGoal;
  const glasses = Math.floor(waterMl / 250);
  const goalGlasses = Math.max(1, Math.round(safeGoal / 250));

  async function addWater(amountMl: number) {
    if (busy) return;
    vibrateLight(14);
    setBusy(true);
    setWaterMl((prev) => prev + amountMl);
    try {
      const today = new Date().toISOString().slice(0, 10);
      await fetch("/api/diary", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ type: "hydration", amountMl, loggedAt: `${today}T12:00:00` }),
      });
    } catch {
      setWaterMl((prev) => Math.max(0, prev - amountMl));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="card relative overflow-hidden p-4 sm:p-5 flex flex-col justify-between gap-3.5">
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -right-10 -top-10 h-28 w-28 rounded-full bg-sky-400/12 blur-2xl"
      />

      <div className="relative flex items-center justify-between gap-3">
        <div className="min-w-0 space-y-1">
          <div className="flex items-center gap-1.5">
            <span className="inline-flex h-6 w-6 items-center justify-center rounded-lg bg-sky-100/90 text-sky-700">
              <Droplets className="h-3.5 w-3.5" />
            </span>
            <p className="text-xs font-semibold uppercase tracking-wider text-sky-800/80">Hidratação</p>
          </div>
          <p className="font-heading text-2xl leading-tight text-[var(--ink)] tabular-nums">
            {(waterMl / 1000).toFixed(2)} L{" "}
            <span className="font-body text-xs font-normal text-[var(--muted)]">
              / {(safeGoal / 1000).toFixed(1)} L
            </span>
          </p>
          <p className="text-xs text-[var(--muted)]">
            {goalReached ? (
              <span className="inline-flex items-center gap-1 font-semibold text-emerald-700">
                <Check className="h-3.5 w-3.5" /> Meta diária atingida!
              </span>
            ) : (
              `${glasses} de ${goalGlasses} copos (250 ml)`
            )}
          </p>
        </div>

        <ProgressRing
          valuePct={pct}
          size={68}
          strokeWidth={6.5}
          color={goalReached ? "#059669" : "#0284c7"}
          trackColor="rgba(2, 132, 199, 0.14)"
          ariaLabel={`Hidratação em ${pct}%`}
        >
          <span className="text-xs font-bold tabular-nums text-[var(--ink)]">{pct}%</span>
        </ProgressRing>
      </div>

      <div className="relative grid grid-cols-2 gap-2">
        <button
          type="button"
          disabled={busy}
          onClick={() => addWater(250)}
          className="btn btn-sm border border-sky-200/90 bg-sky-50/85 text-sky-900 hover:bg-sky-100/90"
        >
          <Plus className="h-3.5 w-3.5" />
          250 ml
        </button>
        <button
          type="button"
          disabled={busy}
          onClick={() => addWater(500)}
          className="btn btn-sm border border-sky-200/90 bg-sky-50/85 text-sky-900 hover:bg-sky-100/90"
        >
          <Plus className="h-3.5 w-3.5" />
          500 ml
        </button>
      </div>
    </div>
  );
}
