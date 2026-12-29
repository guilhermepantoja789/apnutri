"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import {
  Activity,
  ChevronDown,
  ChevronUp,
  ClipboardList,
  ExternalLink,
  Minus,
  TrendingDown,
  TrendingUp,
} from "lucide-react";
import {
  compareQuestionnaireScores,
  type QuestionnaireScoreSummary,
  type QuestionnaireTone,
} from "@apnutri/nutrition";

export interface PatientQuestionnaireResponseDto {
  id: string;
  formId: string;
  formTitle: string;
  templateKey: string | null;
  submittedAt: string;
  submittedAtLabel: string;
  answers: Record<string, string>;
  scoreSummary: QuestionnaireScoreSummary | null;
}

const TONE_BADGE_CLASS: Record<QuestionnaireTone, string> = {
  emerald: "border-emerald-200 bg-emerald-50 text-emerald-800",
  sky: "border-sky-200 bg-sky-50 text-sky-800",
  amber: "border-amber-200 bg-amber-50 text-amber-900",
  rose: "border-rose-200 bg-rose-50 text-rose-800",
};

const TONE_BAR_CLASS: Record<QuestionnaireTone, string> = {
  emerald: "bg-emerald-500",
  sky: "bg-sky-500",
  amber: "bg-amber-500",
  rose: "bg-rose-500",
};

function ScoreEvolutionSvg({
  points,
  maxScore,
  unitLabel,
  color = "var(--brand)",
}: {
  points: Array<{ id: string; label: string; value: number; bandLabel: string }>;
  maxScore: number;
  unitLabel: string;
  color?: string;
}) {
  if (points.length < 2) return null;

  const w = 360;
  const h = 124;
  const left = 24;
  const right = 24;
  const top = 18;
  const bottom = 26;

  const values = points.map((p) => p.value);
  const minVal = Math.min(0, ...values);
  const maxVal = Math.max(maxScore, ...values, 1);
  const span = Math.max(1, maxVal - minVal);

  const coords = points.map((p, idx) => {
    const x =
      points.length === 1
        ? w / 2
        : left + (idx / (points.length - 1)) * (w - left - right);
    const y = top + ((maxVal - p.value) / span) * (h - top - bottom);
    return { ...p, x, y };
  });

  const polyline = coords.map((c) => `${c.x.toFixed(1)},${c.y.toFixed(1)}`).join(" ");
  const baselineY = h - bottom;
  const areaPath = `M ${coords[0].x.toFixed(1)} ${baselineY} ${coords
    .map((c) => `L ${c.x.toFixed(1)} ${c.y.toFixed(1)}`)
    .join(" ")} L ${coords[coords.length - 1].x.toFixed(1)} ${baselineY} Z`;

  return (
    <svg
      viewBox={`0 0 ${w} ${h}`}
      className="h-32 w-full overflow-visible"
      role="img"
      aria-label="Gráfico de evolução do escore entre consultas"
    >
      {[0, 0.5, 1].map((t) => {
        const gy = top + t * (h - top - bottom);
        return (
          <line
            key={t}
            x1={left}
            x2={w - right}
            y1={gy}
            y2={gy}
            stroke="currentColor"
            strokeOpacity="0.08"
            strokeDasharray="3 4"
          />
        );
      })}
      <path d={areaPath} fill={color} fillOpacity="0.12" />
      <polyline
        fill="none"
        stroke={color}
        strokeWidth="2.5"
        strokeLinecap="round"
        strokeLinejoin="round"
        points={polyline}
      />
      {coords.map((c, idx) => (
        <g key={c.id}>
          <circle
            cx={c.x}
            cy={c.y}
            r={idx === coords.length - 1 ? 4.8 : 3.4}
            fill={idx === coords.length - 1 ? color : "#fff"}
            stroke={color}
            strokeWidth="2.2"
          />
          <text
            x={c.x}
            y={c.y - 8}
            textAnchor="middle"
            fontSize="10"
            fontWeight="700"
            fill="currentColor"
          >
            {unitLabel === "Tipo" ? `T${c.value}` : `${c.value}`}
          </text>
          <text
            x={c.x}
            y={h - 6}
            textAnchor={idx === 0 ? "start" : idx === coords.length - 1 ? "end" : "middle"}
            fontSize="9.5"
            fill="currentColor"
            opacity="0.65"
          >
            {c.label}
          </text>
        </g>
      ))}
    </svg>
  );
}

export function PatientQuestionnaires({
  responses,
}: {
  responses: PatientQuestionnaireResponseDto[];
}) {
  const [expandedGroupKey, setExpandedGroupKey] = useState<string | null>(null);

  const scoredGroups = useMemo(() => {
    const map = new Map<
      string,
      {
        groupKey: string;
        title: string;
        templateKey: string;
        responses: PatientQuestionnaireResponseDto[];
      }
    >();

    for (const r of responses) {
      if (!r.scoreSummary) continue;
      const groupKey = r.scoreSummary.templateKey || r.formId;
      const existing = map.get(groupKey);
      if (existing) {
        existing.responses.push(r);
      } else {
        map.set(groupKey, {
          groupKey,
          title: r.formTitle || r.scoreSummary.templateTitle,
          templateKey: r.scoreSummary.templateKey,
          responses: [r],
        });
      }
    }

    return Array.from(map.values()).map((group) => {
      const evolution = compareQuestionnaireScores(
        group.responses.map((r) => ({
          id: r.id,
          submittedAt: r.submittedAt,
          scoreSummary: r.scoreSummary!,
        })),
      );
      // Sort descending so index 0 is latest
      const descending = [...group.responses].sort(
        (a, b) => new Date(b.submittedAt).getTime() - new Date(a.submittedAt).getTime(),
      );
      return {
        ...group,
        responses: descending,
        latest: descending[0],
        evolution,
      };
    });
  }, [responses]);

  if (scoredGroups.length === 0) {
    return (
      <div className="card p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-[color-mix(in_oklab,var(--brand)_12%,transparent)] text-[var(--brand)]">
              <ClipboardList className="h-4.5 w-4.5" />
            </div>
            <div>
              <h2 className="font-heading text-2xl">Questionários Clínicos & Escores</h2>
              <p className="text-xs text-[var(--muted)]">
                QRM, Risco de Disbiose, Escala de Bristol e QFA Simplificado.
              </p>
            </div>
          </div>
          <Link href="/admin/anamnese" className="btn btn-ghost btn-sm">
            <ExternalLink className="h-3.5 w-3.5" />
            Gerenciar / enviar questionários
          </Link>
        </div>
        <p className="mt-3 text-sm text-[var(--muted)]">
          Este paciente ainda não respondeu nenhum questionário clínico com escore automático.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="font-heading text-2xl">Questionários Clínicos & Escores</h2>
          <p className="text-xs text-[var(--muted)]">
            Classificação automática, subescores por domínio e comparação entre consultas.
          </p>
        </div>
        <Link href="/admin/anamnese" className="btn btn-ghost btn-sm">
          <ExternalLink className="h-3.5 w-3.5" />
          Biblioteca clínica
        </Link>
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        {scoredGroups.map((group) => {
          const latestSummary = group.latest.scoreSummary!;
          const { evolution } = group;
          const isExpanded = expandedGroupKey === group.groupKey;
          const domainDeltaMap = new Map(
            evolution.domainDeltas.map((d) => [d.domain, d.delta]),
          );

          const deltaBadge =
            evolution.count >= 2 && evolution.deltaFromPrevious !== null
              ? (() => {
                  const delta = evolution.deltaFromPrevious;
                  const sign = delta > 0 ? "+" : "";
                  const unit = latestSummary.unitLabel === "Tipo" ? "" : ` ${latestSummary.unitLabel}`;
                  const label =
                    evolution.trend === "improved"
                      ? "Melhora"
                      : evolution.trend === "worsened"
                        ? "Atenção"
                        : "Estável";
                  const cls =
                    evolution.trend === "improved"
                      ? "border-emerald-200 bg-emerald-50 text-emerald-800"
                      : evolution.trend === "worsened"
                        ? "border-rose-200 bg-rose-50 text-rose-800"
                        : "border-slate-200 bg-slate-50 text-slate-700";

                  return (
                    <span
                      className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[11px] font-semibold tabular-nums ${cls}`}
                    >
                      {evolution.trend === "improved" ? (
                        <TrendingDown className="h-3 w-3" />
                      ) : evolution.trend === "worsened" ? (
                        <TrendingUp className="h-3 w-3" />
                      ) : (
                        <Minus className="h-3 w-3" />
                      )}
                      {evolution.previousScore} → {evolution.latestScore}
                      {unit} ({sign}
                      {delta}
                      {unit} · {label})
                    </span>
                  );
                })()
              : null;

          const chartPoints = evolution.points.map((pt) => ({
            id: pt.id,
            label: new Date(pt.submittedAt).toLocaleDateString("pt-BR", {
              day: "2-digit",
              month: "2-digit",
            }),
            value: pt.totalScore,
            bandLabel: pt.bandLabel,
          }));

          return (
            <div key={group.groupKey} className="card flex flex-col gap-4 p-5">
              {/* Header */}
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2">
                    <span className="rounded-md bg-[var(--paper)] px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-[var(--brand)]">
                      {group.templateKey}
                    </span>
                    <span className="text-xs text-[var(--muted)]">
                      Último envio: {group.latest.submittedAtLabel}
                    </span>
                  </div>
                  <h3 className="mt-1 font-heading text-xl leading-snug text-[var(--ink)]">
                    {group.title}
                  </h3>
                </div>
                <div className="text-right">
                  <p className="font-heading text-3xl leading-none text-[var(--ink)] tabular-nums">
                    {latestSummary.unitLabel === "Tipo"
                      ? `Tipo ${latestSummary.totalScore}`
                      : latestSummary.totalScore}
                    {latestSummary.unitLabel !== "Tipo" && (
                      <span className="font-body text-xs font-medium text-[var(--muted)]">
                        {" "}
                        / {latestSummary.maxScore} {latestSummary.unitLabel}
                      </span>
                    )}
                  </p>
                </div>
              </div>

              {/* Classification & Delta badges */}
              <div className="flex flex-wrap items-center gap-2">
                <span
                  className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-semibold ${
                    TONE_BADGE_CLASS[latestSummary.classification.tone]
                  }`}
                >
                  <Activity className="h-3.5 w-3.5" />
                  {latestSummary.classification.label}
                </span>
                {deltaBadge}
              </div>

              <p className="rounded-xl bg-[var(--paper)]/60 px-3 py-2 text-xs leading-relaxed text-[var(--ink)]/85">
                {latestSummary.classification.clinicalSummary}
              </p>

              {/* Evolution Chart when >= 2 consultations */}
              {evolution.count >= 2 && (
                <div className="rounded-2xl border border-[color-mix(in_oklab,var(--ink)_8%,transparent)] bg-white p-3.5">
                  <div className="mb-1 flex items-center justify-between text-[11px] font-semibold text-[var(--muted)]">
                    <span>Evolução entre consultas ({evolution.count} envios)</span>
                    {evolution.deltaFromFirst !== null && (
                      <span className="tabular-nums text-[var(--ink)]">
                        Total: {evolution.firstScore} → {evolution.latestScore} (
                        {evolution.deltaFromFirst > 0 ? "+" : ""}
                        {evolution.deltaFromFirst})
                      </span>
                    )}
                  </div>
                  <ScoreEvolutionSvg
                    points={chartPoints}
                    maxScore={latestSummary.maxScore}
                    unitLabel={latestSummary.unitLabel}
                  />
                </div>
              )}

              {/* Domain Subscores */}
              <div className="space-y-2">
                <p className="text-xs font-semibold text-[var(--muted)]">
                  Subescores por domínio
                </p>
                <div className="space-y-2">
                  {latestSummary.subscores.map((sub) => {
                    const domDelta = domainDeltaMap.get(sub.domain);
                    const pct = Math.max(0, Math.min(100, sub.percentage));
                    return (
                      <div key={sub.domain} className="space-y-1">
                        <div className="flex items-center justify-between gap-2 text-xs">
                          <span className="font-medium text-[var(--ink)]">{sub.label}</span>
                          <span className="tabular-nums text-[var(--muted)]">
                            <strong className="text-[var(--ink)]">
                              {sub.score}/{sub.maxScore}
                            </strong>{" "}
                            ({pct}%)
                            {domDelta !== undefined && domDelta !== 0 && (
                              <span className="ml-1.5 text-[10px] font-semibold">
                                ({domDelta > 0 ? "+" : ""}
                                {domDelta})
                              </span>
                            )}
                          </span>
                        </div>
                        <div className="h-2 w-full overflow-hidden rounded-full bg-[var(--paper)]">
                          <div
                            className={`h-full rounded-full transition-all ${
                              TONE_BAR_CLASS[latestSummary.classification.tone]
                            }`}
                            style={{ width: `${pct}%` }}
                          />
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Expandable consultation history */}
              <div className="border-t border-[color-mix(in_oklab,var(--ink)_8%,transparent)] pt-2">
                <button
                  type="button"
                  onClick={() => setExpandedGroupKey(isExpanded ? null : group.groupKey)}
                  className="flex w-full items-center justify-between text-xs font-semibold text-[var(--brand)] hover:underline"
                >
                  <span>
                    Histórico de envios ({group.responses.length})
                  </span>
                  {isExpanded ? (
                    <ChevronUp className="h-4 w-4" />
                  ) : (
                    <ChevronDown className="h-4 w-4" />
                  )}
                </button>
                {isExpanded && (
                  <ul className="mt-2.5 space-y-2 text-xs">
                    {group.responses.map((item) => (
                      <li
                        key={item.id}
                        className="flex items-center justify-between gap-2 rounded-xl border bg-white px-3 py-2"
                      >
                        <div>
                          <p className="font-semibold text-[var(--ink)]">
                            {item.submittedAtLabel}
                          </p>
                          <p className="text-[11px] text-[var(--muted)]">
                            {item.scoreSummary?.classification.label}
                          </p>
                        </div>
                        <span className="font-bold tabular-nums text-[var(--ink)]">
                          {item.scoreSummary?.unitLabel === "Tipo"
                            ? `Tipo ${item.scoreSummary.totalScore}`
                            : `${item.scoreSummary?.totalScore}/${item.scoreSummary?.maxScore} ${item.scoreSummary?.unitLabel}`}
                        </span>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
