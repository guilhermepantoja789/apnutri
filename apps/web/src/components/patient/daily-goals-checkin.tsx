"use client";

import { useState } from "react";
import Link from "next/link";
import { Check, Flame, Target, ChevronRight } from "lucide-react";
import { vibrateLight } from "@/lib/device";

export interface DailyGoalCheckInItem {
  id: string;
  title: string;
  target: string | null;
  frequency: string;
  icon: string | null;
  completedToday: boolean;
  currentStreak: number;
  longestStreak: number;
  last7DaysCount: number;
  last14DaysRate: number;
}

export function DailyGoalsCheckIn({
  initialGoals,
  todayYmd,
}: {
  initialGoals: DailyGoalCheckInItem[];
  todayYmd: string;
}) {
  const [goals, setGoals] = useState<DailyGoalCheckInItem[]>(initialGoals);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  if (goals.length === 0) return null;

  const completedCount = goals.filter((g) => g.completedToday).length;
  const pct = Math.round((completedCount / Math.max(1, goals.length)) * 100);
  const maxStreak = goals.reduce((acc, g) => Math.max(acc, g.currentStreak), 0);

  async function toggleGoal(goal: DailyGoalCheckInItem) {
    if (busyId === goal.id) return;
    vibrateLight(14);
    setError(null);
    setBusyId(goal.id);

    const nextCompleted = !goal.completedToday;
    const snapshot = goals;

    // Optimistic update for snappy PWA UX
    setGoals((prev) =>
      prev.map((g) =>
        g.id === goal.id
          ? {
              ...g,
              completedToday: nextCompleted,
              currentStreak: nextCompleted
                ? g.currentStreak + 1
                : Math.max(0, g.currentStreak - 1),
            }
          : g,
      ),
    );

    try {
      const res = await fetch("/api/habits/check-in", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          goalId: goal.id,
          date: todayYmd,
          completed: nextCompleted,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.streak) {
        setGoals(snapshot);
        setError(data.error || "Não foi possível salvar o check-in.");
        return;
      }

      setGoals((prev) =>
        prev.map((g) =>
          g.id === goal.id
            ? {
                ...g,
                completedToday: Boolean(data.checkIn?.completed),
                currentStreak: data.streak.currentStreak,
                longestStreak: data.streak.longestStreak,
                last7DaysCount: data.streak.last7DaysCount,
                last14DaysRate: data.streak.last14DaysRate,
              }
            : g,
        ),
      );
    } catch {
      setGoals(snapshot);
      setError("Erro de conexão ao registrar o check-in.");
    } finally {
      setBusyId(null);
    }
  }

  return (
    <section className="card space-y-3.5 p-4 sm:p-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <span className="inline-flex h-8 w-8 items-center justify-center rounded-xl bg-[color-mix(in_oklab,var(--brand)_12%,transparent)] text-[var(--brand)]">
            <Target className="h-4 w-4" />
          </span>
          <div>
            <h2 className="font-heading text-lg leading-tight text-[var(--ink)]">Metas de Hoje</h2>
            <p className="text-xs text-[var(--muted)] tabular-nums">
              {completedCount} de {goals.length} concluída(s) · {pct}%
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          {maxStreak > 0 && (
            <span className="inline-flex items-center gap-1 rounded-full border border-amber-200 bg-amber-50 px-2.5 py-1 text-xs font-bold text-amber-800 tabular-nums">
              <Flame className="h-3.5 w-3.5 text-amber-600" />
              {maxStreak} {maxStreak === 1 ? "dia" : "dias"}
            </span>
          )}
          <Link
            href="/conta/evolucao"
            className="inline-flex items-center gap-0.5 text-xs font-semibold text-[var(--brand)] hover:underline"
          >
            Histórico
            <ChevronRight className="h-3.5 w-3.5" />
          </Link>
        </div>
      </div>

      {/* Progress bar */}
      <div className="h-2 w-full overflow-hidden rounded-full bg-[var(--paper)]">
        <div
          className="h-full rounded-full bg-[var(--brand)] transition-all duration-300"
          style={{ width: `${pct}%` }}
        />
      </div>

      {error && (
        <p className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-medium text-rose-800">
          {error}
        </p>
      )}

      <ul className="space-y-2">
        {goals.map((goal) => {
          const isBusy = busyId === goal.id;
          return (
            <li key={goal.id}>
              <button
                type="button"
                disabled={isBusy}
                onClick={() => toggleGoal(goal)}
                className={`flex w-full items-center justify-between gap-3 rounded-2xl border px-3.5 py-3 text-left transition active:scale-[0.99] ${
                  goal.completedToday
                    ? "border-emerald-200 bg-emerald-50/70"
                    : "border-[color-mix(in_oklab,var(--ink)_8%,transparent)] bg-white hover:bg-[var(--paper)]/40"
                }`}
              >
                <div className="flex min-w-0 flex-1 items-center gap-3">
                  <span
                    className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-full border transition ${
                      goal.completedToday
                        ? "border-emerald-600 bg-emerald-600 text-white"
                        : "border-[color-mix(in_oklab,var(--ink)_22%,transparent)] bg-white text-transparent"
                    }`}
                  >
                    <Check className="h-4 w-4" />
                  </span>
                  <div className="min-w-0 flex-1">
                    <p
                      className={`truncate text-sm font-semibold ${
                        goal.completedToday ? "text-emerald-950 line-through decoration-emerald-600/50" : "text-[var(--ink)]"
                      }`}
                    >
                      {goal.icon ? `${goal.icon} ` : ""}
                      {goal.title}
                    </p>
                    {goal.target && (
                      <p className="truncate text-xs text-[var(--muted)]">{goal.target}</p>
                    )}
                  </div>
                </div>
                <span
                  className={`inline-flex shrink-0 items-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-bold tabular-nums ${
                    goal.currentStreak > 0
                      ? "bg-amber-50 text-amber-800 border border-amber-200/80"
                      : "bg-[var(--paper)] text-[var(--muted)]"
                  }`}
                  title={`Maior sequência: ${goal.longestStreak} dia(s) · ${goal.last14DaysRate}% nos últimos 14 dias`}
                >
                  <Flame className="h-3 w-3" />
                  {goal.currentStreak}d
                </span>
              </button>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
