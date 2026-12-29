"use client";

import { useState } from "react";
import { Bell, Clock, Moon, Plus, Sparkles, Trash2 } from "lucide-react";
import {
  PATIENT_REMINDER_KIND_VALUES,
  REMINDER_KIND_META,
  REMINDER_PRESETS,
  type PatientReminderKindKey,
  type ReminderPreset,
} from "@/lib/behavioral-diary";

export interface PatientReminderDto {
  id: string;
  patientId: string;
  kind: PatientReminderKindKey;
  label: string;
  times: string[];
  intervalMin: number | null;
  windowStart: string | null;
  windowEnd: string | null;
  quietStart: string | null;
  quietEnd: string | null;
  active: boolean;
  lastSentAt: string | null;
}

export function RemindersManager({
  initialReminders,
  timezone,
  patientId,
  title = "Lembretes Push (Água, Suplementos & Hábitos)",
  subtitle,
}: {
  initialReminders: PatientReminderDto[];
  timezone: string;
  patientId?: string;
  title?: string;
  subtitle?: string;
}) {
  const [reminders, setReminders] = useState<PatientReminderDto[]>(initialReminders);
  const [showForm, setShowForm] = useState(false);
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<{ tone: "ok" | "err"; text: string } | null>(null);

  // Form state
  const [kind, setKind] = useState<PatientReminderKindKey>("HYDRATION");
  const [label, setLabel] = useState("");
  const [scheduleMode, setScheduleMode] = useState<"times" | "interval">("interval");
  const [timesInput, setTimesInput] = useState("08:00, 14:00, 20:00");
  const [intervalMin, setIntervalMin] = useState("120");
  const [windowStart, setWindowStart] = useState("08:00");
  const [windowEnd, setWindowEnd] = useState("20:00");
  const [quietStart, setQuietStart] = useState("22:00");
  const [quietEnd, setQuietEnd] = useState("07:00");

  async function createReminder(payload: {
    kind: PatientReminderKindKey;
    label: string;
    times: string[];
    intervalMin: number | null;
    windowStart: string | null;
    windowEnd: string | null;
    quietStart: string | null;
    quietEnd: string | null;
  }) {
    setBusy(true);
    setFeedback(null);
    try {
      const res = await fetch("/api/reminders", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...(patientId ? { patientId } : {}),
          ...payload,
          active: true,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.reminder) {
        setFeedback({ tone: "err", text: data.error || "Não foi possível salvar o lembrete." });
        return false;
      }
      setReminders((prev) => [data.reminder, ...prev]);
      setFeedback({ tone: "ok", text: `Lembrete "${data.reminder.label}" ativado!` });
      return true;
    } catch {
      setFeedback({ tone: "err", text: "Erro de conexão ao criar lembrete." });
      return false;
    } finally {
      setBusy(false);
    }
  }

  async function handlePresetClick(preset: ReminderPreset) {
    await createReminder({
      kind: preset.kind,
      label: preset.label,
      times: preset.times,
      intervalMin: preset.intervalMin,
      windowStart: preset.windowStart,
      windowEnd: preset.windowEnd,
      quietStart: preset.quietStart,
      quietEnd: preset.quietEnd,
    });
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    const parsedTimes =
      scheduleMode === "times"
        ? timesInput
            .split(/[,\s;]+/)
            .map((t) => t.trim())
            .filter(Boolean)
        : [];
    const parsedInterval = scheduleMode === "interval" ? Number(intervalMin) || 120 : null;

    const ok = await createReminder({
      kind,
      label: label.trim() || REMINDER_KIND_META[kind].defaultTitle,
      times: parsedTimes,
      intervalMin: parsedInterval,
      windowStart: scheduleMode === "interval" ? windowStart || null : null,
      windowEnd: scheduleMode === "interval" ? windowEnd || null : null,
      quietStart: quietStart || null,
      quietEnd: quietEnd || null,
    });
    if (ok) {
      setLabel("");
      setShowForm(false);
    }
  }

  async function toggleActive(item: PatientReminderDto) {
    setBusy(true);
    setFeedback(null);
    const nextActive = !item.active;
    setReminders((prev) => prev.map((r) => (r.id === item.id ? { ...r, active: nextActive } : r)));
    try {
      const res = await fetch(`/api/reminders/${item.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ active: nextActive }),
      });
      if (!res.ok) {
        setReminders((prev) => prev.map((r) => (r.id === item.id ? { ...r, active: item.active } : r)));
        setFeedback({ tone: "err", text: "Não foi possível atualizar o lembrete." });
      }
    } finally {
      setBusy(false);
    }
  }

  async function removeReminder(item: PatientReminderDto) {
    setBusy(true);
    setFeedback(null);
    const snapshot = reminders;
    setReminders((prev) => prev.filter((r) => r.id !== item.id));
    try {
      const res = await fetch(`/api/reminders/${item.id}`, { method: "DELETE" });
      if (!res.ok) {
        setReminders(snapshot);
        setFeedback({ tone: "err", text: "Não foi possível remover o lembrete." });
      } else {
        setFeedback({ tone: "ok", text: `Lembrete "${item.label}" removido.` });
      }
    } finally {
      setBusy(false);
    }
  }

  return (
    <section id="lembretes" className="card space-y-4 p-4 sm:p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex min-w-0 flex-1 items-start gap-2.5">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[color-mix(in_oklab,var(--brand)_12%,transparent)] text-[var(--brand)]">
            <Bell className="h-5 w-5" />
          </div>
          <div className="min-w-0">
            <h2 className="font-heading text-xl leading-snug text-[var(--ink)]">{title}</h2>
            <p className="text-xs text-[var(--muted)]">
              {subtitle || `Notificações Web Push respeitando seu fuso (${timezone}) e horário de silêncio noturno.`}
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => setShowForm((v) => !v)}
          className="btn btn-primary btn-sm shrink-0"
        >
          <Plus className="h-3.5 w-3.5" />
          {showForm ? "Fechar" : "Novo lembrete"}
        </button>
      </div>

      {/* Quick Presets */}
      <div className="space-y-2">
        <p className="inline-flex items-center gap-1 text-[11px] font-bold uppercase tracking-wider text-[var(--muted)]">
          <Sparkles className="h-3 w-3 text-[var(--brand)]" />
          Atalhos rápidos (1 clique)
        </p>
        <div className="flex flex-wrap gap-1.5">
          {REMINDER_PRESETS.map((preset) => {
            const meta = REMINDER_KIND_META[preset.kind];
            return (
              <button
                key={preset.id}
                type="button"
                disabled={busy}
                onClick={() => handlePresetClick(preset)}
                title={preset.description}
                className="inline-flex items-center gap-1.5 rounded-full border border-[color-mix(in_oklab,var(--ink)_10%,transparent)] bg-[var(--paper)]/70 px-3 py-1.5 text-xs font-semibold text-[var(--ink)] transition hover:border-[var(--brand)] hover:bg-[color-mix(in_oklab,var(--brand)_8%,white)] active:scale-95"
              >
                <span>{meta.emoji}</span>
                <span>{preset.title}</span>
              </button>
            );
          })}
        </div>
      </div>

      {feedback && (
        <div
          role="status"
          className={`rounded-xl border px-3 py-2 text-xs font-medium ${
            feedback.tone === "err"
              ? "border-rose-200 bg-rose-50 text-rose-800"
              : "border-emerald-200 bg-emerald-50 text-emerald-900"
          }`}
        >
          {feedback.text}
        </div>
      )}

      {/* Custom Reminder Form */}
      {showForm && (
        <form
          onSubmit={handleSubmit}
          className="space-y-3 rounded-2xl border border-[color-mix(in_oklab,var(--ink)_10%,transparent)] bg-[var(--paper)]/50 p-3.5 sm:p-4"
        >
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="block space-y-1 text-xs font-semibold text-[var(--ink)]">
              <span>Tipo</span>
              <select
                className="input bg-white"
                value={kind}
                onChange={(e) => {
                  const next = e.target.value as PatientReminderKindKey;
                  setKind(next);
                  setScheduleMode(next === "HYDRATION" ? "interval" : "times");
                }}
              >
                {PATIENT_REMINDER_KIND_VALUES.map((k) => (
                  <option key={k} value={k}>
                    {REMINDER_KIND_META[k].emoji} {REMINDER_KIND_META[k].label}
                  </option>
                ))}
              </select>
            </label>
            <label className="block space-y-1 text-xs font-semibold text-[var(--ink)]">
              <span>Descrição do aviso</span>
              <input
                className="input bg-white"
                required
                maxLength={80}
                value={label}
                onChange={(e) => setLabel(e.target.value)}
                placeholder="Ex.: Creatina 5g após o almoço"
              />
            </label>
          </div>

          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => setScheduleMode("times")}
              className={`rounded-full px-3 py-1 text-xs font-semibold transition ${
                scheduleMode === "times"
                  ? "bg-[var(--brand)] text-white"
                  : "bg-white text-[var(--muted)] border border-[color-mix(in_oklab,var(--ink)_10%,transparent)]"
              }`}
            >
              Horários fixos
            </button>
            <button
              type="button"
              onClick={() => setScheduleMode("interval")}
              className={`rounded-full px-3 py-1 text-xs font-semibold transition ${
                scheduleMode === "interval"
                  ? "bg-[var(--brand)] text-white"
                  : "bg-white text-[var(--muted)] border border-[color-mix(in_oklab,var(--ink)_10%,transparent)]"
              }`}
            >
              A cada X minutos (janela)
            </button>
          </div>

          {scheduleMode === "times" ? (
            <label className="block space-y-1 text-xs font-semibold text-[var(--ink)]">
              <span>Horários (HH:mm separados por vírgula)</span>
              <input
                className="input bg-white"
                value={timesInput}
                onChange={(e) => setTimesInput(e.target.value)}
                placeholder="08:00, 12:30, 21:00"
              />
            </label>
          ) : (
            <div className="grid grid-cols-3 gap-2.5">
              <label className="block space-y-1 text-xs font-semibold text-[var(--ink)]">
                <span>Intervalo (min)</span>
                <input
                  type="number"
                  min={15}
                  max={720}
                  step={15}
                  className="input bg-white"
                  value={intervalMin}
                  onChange={(e) => setIntervalMin(e.target.value)}
                />
              </label>
              <label className="block space-y-1 text-xs font-semibold text-[var(--ink)]">
                <span>Das</span>
                <input
                  type="time"
                  className="input bg-white"
                  value={windowStart}
                  onChange={(e) => setWindowStart(e.target.value)}
                />
              </label>
              <label className="block space-y-1 text-xs font-semibold text-[var(--ink)]">
                <span>Até</span>
                <input
                  type="time"
                  className="input bg-white"
                  value={windowEnd}
                  onChange={(e) => setWindowEnd(e.target.value)}
                />
              </label>
            </div>
          )}

          <div className="grid grid-cols-2 gap-2.5 border-t border-[color-mix(in_oklab,var(--ink)_7%,transparent)] pt-3">
            <label className="block space-y-1 text-xs font-semibold text-[var(--ink)]">
              <span className="inline-flex items-center gap-1">
                <Moon className="h-3 w-3 text-[var(--muted)]" />
                Silêncio início
              </span>
              <input
                type="time"
                className="input bg-white"
                value={quietStart}
                onChange={(e) => setQuietStart(e.target.value)}
              />
            </label>
            <label className="block space-y-1 text-xs font-semibold text-[var(--ink)]">
              <span className="inline-flex items-center gap-1">
                <Moon className="h-3 w-3 text-[var(--muted)]" />
                Silêncio fim
              </span>
              <input
                type="time"
                className="input bg-white"
                value={quietEnd}
                onChange={(e) => setQuietEnd(e.target.value)}
              />
            </label>
          </div>

          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setShowForm(false)} className="btn btn-ghost btn-sm">
              Cancelar
            </button>
            <button type="submit" disabled={busy} className="btn btn-primary btn-sm">
              {busy ? "Salvando…" : "Salvar lembrete"}
            </button>
          </div>
        </form>
      )}

      {/* List */}
      {reminders.length === 0 ? (
        <p className="rounded-xl bg-[var(--paper)]/60 px-3.5 py-4 text-center text-xs text-[var(--muted)]">
          Nenhum lembrete configurado ainda. Use um atalho acima ou crie um personalizado.
        </p>
      ) : (
        <ul className="divide-y divide-[color-mix(in_oklab,var(--ink)_7%,transparent)]">
          {reminders.map((item) => {
            const meta = REMINDER_KIND_META[item.kind] || REMINDER_KIND_META.HABIT;
            return (
              <li
                key={item.id}
                className={`flex flex-wrap items-center justify-between gap-3 py-3 first:pt-0 last:pb-0 ${
                  item.active ? "" : "opacity-60"
                }`}
              >
                <div className="min-w-0 flex-1 space-y-1">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span
                      className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-semibold ${meta.badgeClass}`}
                    >
                      {meta.emoji} {meta.label}
                    </span>
                    <span className="truncate text-sm font-semibold text-[var(--ink)]">{item.label}</span>
                  </div>
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5 text-[11px] text-[var(--muted)]">
                    <span className="inline-flex items-center gap-1">
                      <Clock className="h-3 w-3" />
                      {item.times.length > 0
                        ? item.times.join(", ")
                        : item.intervalMin
                          ? `A cada ${item.intervalMin} min (${item.windowStart || "08:00"}–${item.windowEnd || "20:00"})`
                          : "Sem agenda"}
                    </span>
                    {item.quietStart && item.quietEnd && (
                      <span className="inline-flex items-center gap-1">
                        <Moon className="h-3 w-3" />
                        Silêncio {item.quietStart}–{item.quietEnd}
                      </span>
                    )}
                  </div>
                </div>

                <div className="flex shrink-0 items-center gap-2">
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => toggleActive(item)}
                    className={`rounded-full px-3 py-1 text-xs font-semibold transition ${
                      item.active
                        ? "bg-emerald-100 text-emerald-800 hover:bg-emerald-200"
                        : "bg-[var(--paper)] text-[var(--muted)] hover:text-[var(--ink)]"
                    }`}
                  >
                    {item.active ? "Ativo" : "Pausado"}
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => removeReminder(item)}
                    aria-label={`Remover lembrete ${item.label}`}
                    className="inline-flex h-8 w-8 items-center justify-center rounded-full text-[var(--muted)] transition hover:bg-rose-50 hover:text-rose-700"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
