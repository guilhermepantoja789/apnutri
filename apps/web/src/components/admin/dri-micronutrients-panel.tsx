"use client";

import { useMemo, useState } from "react";
import { AlertTriangle, CheckCircle2, Info, ShieldAlert, Sparkles } from "lucide-react";
import {
  evaluateMicronutrients,
  type DriSex,
  type MicronutrientTotals,
} from "@apnutri/nutrition";

export interface DriMicronutrientsPanelProps {
  micronutrients: MicronutrientTotals;
  patientSex?: DriSex | null;
  patientAgeYears?: number | null;
  patientName?: string | null;
  isTemplate?: boolean;
}

function formatVal(val: number): string {
  if (val >= 100) return Math.round(val).toLocaleString("pt-BR");
  if (val >= 10) return (Math.round(val * 10) / 10).toLocaleString("pt-BR");
  return (Math.round(val * 100) / 100).toLocaleString("pt-BR");
}

export function DriMicronutrientsPanel({
  micronutrients,
  patientSex,
  patientAgeYears,
  patientName,
  isTemplate = false,
}: DriMicronutrientsPanelProps) {
  const [sexOverride, setSexOverride] = useState<DriSex | null>(null);
  const [ageOverride, setAgeOverride] = useState<number | null>(null);
  const [filterStatus, setFilterStatus] = useState<"all" | "attention" | "adequate">("all");

  const effectiveSex: DriSex = sexOverride ?? patientSex ?? "FEMALE";
  const effectiveAge: number = ageOverride ?? patientAgeYears ?? 30;
  const usingFallback =
    (!patientSex && !sexOverride) || (patientAgeYears == null && ageOverride == null);

  const evaluation = useMemo(
    () => evaluateMicronutrients(micronutrients, effectiveSex, effectiveAge),
    [micronutrients, effectiveSex, effectiveAge],
  );

  const visibleItems = useMemo(() => {
    if (filterStatus === "attention") {
      return evaluation.items.filter((i) => i.status === "above_ul" || i.status === "low");
    }
    if (filterStatus === "adequate") {
      return evaluation.items.filter((i) => i.status === "adequate");
    }
    return evaluation.items;
  }, [evaluation.items, filterStatus]);

  const ulAlerts = useMemo(
    () => evaluation.items.filter((i) => i.status === "above_ul"),
    [evaluation.items],
  );

  return (
    <div className="space-y-4">
      {/* Header & Reference Profile Bar */}
      <div className="card space-y-4 p-4 sm:p-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0 flex-1 space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="font-heading text-2xl text-[var(--ink)]">
                Painel de Micronutrientes (DRI / RDA / UL)
              </h2>
              <span className="rounded-full bg-[color-mix(in_oklab,var(--brand)_12%,transparent)] px-2.5 py-0.5 text-[11px] font-bold text-[var(--brand)]">
                IOM / NASEM · Faixa {evaluation.profile.bracket} anos
              </span>
            </div>
            <p className="text-xs text-[var(--muted)]">
              {isTemplate
                ? "Simule sexo biológico e idade para avaliar a densidade nutricional do template em tempo real."
                : `Referências ajustadas para ${patientName || "o paciente"} (${effectiveSex === "MALE" ? "Masculino" : "Feminino"}, ${effectiveAge} anos). Atualização automática conforme os alimentos do plano.`}
            </p>
          </div>

          {/* Reference Sex / Age Controls */}
          <div className="flex flex-wrap items-center gap-2 rounded-2xl border border-[color-mix(in_oklab,var(--ink)_10%,transparent)] bg-[var(--paper)]/65 px-3 py-2 text-xs">
            <label className="flex items-center gap-1.5">
              <span className="text-[11px] font-semibold text-[var(--muted)]">Sexo:</span>
              <select
                aria-label="Sexo biológico de referência DRI"
                className="rounded-lg border border-[color-mix(in_oklab,var(--ink)_12%,transparent)] bg-white px-2 py-1 text-xs font-semibold text-[var(--ink)]"
                value={effectiveSex}
                onChange={(e) => setSexOverride(e.target.value as DriSex)}
              >
                <option value="FEMALE">Feminino</option>
                <option value="MALE">Masculino</option>
              </select>
            </label>
            <label className="flex items-center gap-1.5">
              <span className="text-[11px] font-semibold text-[var(--muted)]">Idade:</span>
              <input
                type="number"
                aria-label="Idade de referência DRI"
                min={1}
                max={110}
                className="w-16 rounded-lg border border-[color-mix(in_oklab,var(--ink)_12%,transparent)] bg-white px-2 py-1 text-xs font-semibold tabular-nums text-[var(--ink)]"
                value={effectiveAge}
                onChange={(e) => {
                  const n = Math.max(1, Math.min(110, Math.trunc(Number(e.target.value) || 30)));
                  setAgeOverride(n);
                }}
              />
              <span className="text-[11px] text-[var(--muted)]">anos</span>
            </label>
          </div>
        </div>

        {usingFallback && !isTemplate && (
          <div className="flex items-center gap-2 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900">
            <Info className="h-4 w-4 shrink-0" />
            <span>
              Sexo biológico ou data de nascimento não cadastrados no perfil do paciente — exibindo referência padrão (Feminino, 30 anos). Você pode ajustar acima.
            </span>
          </div>
        )}

        {/* Summary Counters */}
        <div className="grid grid-cols-3 gap-2.5">
          <div className="rounded-2xl border border-emerald-200 bg-emerald-50/75 px-3.5 py-2.5">
            <p className="text-[10px] font-bold uppercase tracking-wider text-emerald-800">Adequados (≥80%)</p>
            <p className="font-heading mt-0.5 text-2xl tabular-nums text-emerald-900">
              {evaluation.summary.adequateCount}
              <span className="font-body ml-1 text-xs font-medium text-emerald-700">
                / {evaluation.summary.totalCount}
              </span>
            </p>
          </div>
          <div className="rounded-2xl border border-amber-200 bg-amber-50/75 px-3.5 py-2.5">
            <p className="text-[10px] font-bold uppercase tracking-wider text-amber-800">Abaixo da DRI</p>
            <p className="font-heading mt-0.5 text-2xl tabular-nums text-amber-900">
              {evaluation.summary.lowCount}
            </p>
          </div>
          <div
            className={`rounded-2xl border px-3.5 py-2.5 ${
              evaluation.summary.aboveUlCount > 0
                ? "border-rose-300 bg-rose-50"
                : "border-[color-mix(in_oklab,var(--ink)_10%,transparent)] bg-[var(--paper)]/55"
            }`}
          >
            <p
              className={`text-[10px] font-bold uppercase tracking-wider ${
                evaluation.summary.aboveUlCount > 0 ? "text-rose-800" : "text-[var(--muted)]"
              }`}
            >
              Acima da UL
            </p>
            <p
              className={`font-heading mt-0.5 text-2xl tabular-nums ${
                evaluation.summary.aboveUlCount > 0 ? "text-rose-900" : "text-[var(--ink)]"
              }`}
            >
              {evaluation.summary.aboveUlCount}
            </p>
          </div>
        </div>

        {/* Explicit UL Alert Banner */}
        {ulAlerts.length > 0 && (
          <div
            role="alert"
            className="flex items-start gap-2.5 rounded-2xl border border-rose-300 bg-rose-50 px-4 py-3 text-xs text-rose-950"
          >
            <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-rose-700" />
            <div className="space-y-0.5">
              <p className="font-bold">Alerta de Limite Superior Tolerável (UL excedida)</p>
              <p className="leading-relaxed">
                {ulAlerts
                  .map(
                    (a) =>
                      `${a.label}: ${formatVal(a.intake)} ${a.unit} (UL: ${formatVal(a.ul!)} ${a.unit})`,
                  )
                  .join(" · ")}
              </p>
            </div>
          </div>
        )}

        {/* Filter Chips */}
        <div className="flex flex-wrap items-center gap-1.5">
          {(
            [
              ["all", `Todos (${evaluation.summary.totalCount})`],
              [
                "attention",
                `Atenção (${evaluation.summary.lowCount + evaluation.summary.aboveUlCount})`,
              ],
              ["adequate", `Adequados (${evaluation.summary.adequateCount})`],
            ] as const
          ).map(([key, label]) => (
            <button
              key={key}
              type="button"
              onClick={() => setFilterStatus(key)}
              className={`rounded-full px-3 py-1 text-xs font-semibold transition ${
                filterStatus === key
                  ? "bg-[var(--brand)] text-white"
                  : "bg-[var(--paper)] text-[var(--muted)] hover:text-[var(--ink)]"
              }`}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      {/* Nutrient Progress Cards */}
      <div className="grid gap-3 sm:grid-cols-2">
        {visibleItems.map((item) => {
          const barWidth = Math.min(100, Math.max(0, item.adequacyPct));
          const isAboveUl = item.status === "above_ul";
          const isAdequate = item.status === "adequate";
          const barColor = isAboveUl
            ? "#BE123C"
            : isAdequate
              ? "#2E7D57"
              : item.adequacyPct >= 50
                ? "#D97706"
                : "#DC2626";

          return (
            <div
              key={item.key}
              className={`card space-y-2.5 p-4 ${
                isAboveUl ? "border-rose-300 bg-rose-50/35" : ""
              }`}
            >
              <div className="flex items-start justify-between gap-2">
                <div>
                  <div className="flex items-center gap-1.5">
                    <h3 className="text-sm font-bold text-[var(--ink)]">{item.label}</h3>
                    <span className="rounded bg-[var(--paper)] px-1.5 py-0.5 text-[10px] font-semibold text-[var(--muted)]">
                      {item.referenceKind}
                    </span>
                  </div>
                  <p className="mt-0.5 text-xs tabular-nums text-[var(--muted)]">
                    <strong className="text-[var(--ink)]">
                      {formatVal(item.intake)} {item.unit}
                    </strong>{" "}
                    / {formatVal(item.rdaOrAi)} {item.unit}
                  </p>
                </div>

                <span
                  className={`inline-flex shrink-0 items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-bold tabular-nums ${
                    isAboveUl
                      ? "bg-rose-100 text-rose-800"
                      : isAdequate
                        ? "bg-emerald-100 text-emerald-800"
                        : "bg-amber-100 text-amber-800"
                  }`}
                >
                  {isAboveUl ? (
                    <>
                      <AlertTriangle className="h-3 w-3" />
                      Acima da UL
                    </>
                  ) : isAdequate ? (
                    <>
                      <CheckCircle2 className="h-3 w-3" />
                      {item.adequacyPct}% · Adequado
                    </>
                  ) : (
                    <>{item.adequacyPct}% · Abaixo</>
                  )}
                </span>
              </div>

              <div className="h-2.5 w-full overflow-hidden rounded-full bg-[var(--paper)]">
                <div
                  className="h-full rounded-full transition-all duration-300"
                  style={{ width: `${barWidth}%`, backgroundColor: barColor }}
                />
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] tabular-nums text-[var(--muted)]">
                <span>
                  {item.ear !== undefined ? `EAR: ${formatVal(item.ear)} ${item.unit}` : `${item.referenceKind}: ${formatVal(item.rdaOrAi)} ${item.unit}`}
                </span>
                {item.ul !== undefined ? (
                  <span className={isAboveUl ? "font-bold text-rose-700" : ""}>
                    UL: {formatVal(item.ul)} {item.unit}
                    {item.ulPct !== undefined ? ` (${item.ulPct}%)` : ""}
                  </span>
                ) : (
                  <span>UL: não estabelecida</span>
                )}
              </div>
            </div>
          );
        })}
      </div>

      <p className="flex items-center gap-1.5 px-1 text-[11px] text-[var(--muted)]">
        <Sparkles className="h-3.5 w-3.5 shrink-0 text-[var(--brand)]" />
        <span>
          Nota clínica: valores calculados sobre os itens quantitativos cadastrados na base TACO/IBGE/USDA. Itens em modo Lista de Equivalentes ou Qualitativo não somam micronutrientes individuais (exceto fibras estimadas).
        </span>
      </p>
    </div>
  );
}
