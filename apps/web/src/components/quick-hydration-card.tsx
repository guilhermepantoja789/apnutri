"use client";

import { useState } from "react";
import { Droplets, Plus } from "lucide-react";
import { vibrateLight } from "@/lib/device";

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
    <div className="card p-4 sm:p-5 flex flex-col justify-between gap-3">
      <div className="flex items-start justify-between gap-2">
        <div className="flex items-center gap-2.5">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-sky-50 text-sky-600">
            <Droplets className="h-5 w-5" />
          </div>
          <div>
            <p className="text-xs font-medium text-[var(--muted)]">Água hoje</p>
            <p className="font-heading text-xl leading-tight text-[var(--ink)]">
              {(waterMl / 1000).toFixed(2)} L{" "}
              <span className="font-body text-xs font-normal text-[var(--muted)]">
                / {(safeGoal / 1000).toFixed(1)} L
              </span>
            </p>
          </div>
        </div>
        <span className="rounded-full bg-sky-50 px-2.5 py-0.5 text-xs font-bold text-sky-700">{pct}%</span>
      </div>

      <div className="h-2.5 w-full overflow-hidden rounded-full bg-[var(--paper)]">
        <div
          className="h-full rounded-full bg-gradient-to-r from-sky-500 to-cyan-400 transition-all duration-300"
          style={{ width: `${pct}%` }}
        />
      </div>

      <div className="grid grid-cols-2 gap-2">
        <button
          type="button"
          disabled={busy}
          onClick={() => addWater(250)}
          className="btn btn-sm border border-sky-200/80 bg-sky-50/70 text-sky-800 hover:bg-sky-100/80"
        >
          <Plus className="h-3.5 w-3.5" />
          250 ml
        </button>
        <button
          type="button"
          disabled={busy}
          onClick={() => addWater(500)}
          className="btn btn-sm border border-sky-200/80 bg-sky-50/70 text-sky-800 hover:bg-sky-100/80"
        >
          <Plus className="h-3.5 w-3.5" />
          500 ml
        </button>
      </div>
    </div>
  );
}
