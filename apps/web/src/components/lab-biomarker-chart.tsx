"use client";

import { useId, useState } from "react";
import {
  LAB_RESULT_STATUS_META,
  formatBiomarkerRange,
  resolveBiomarkerRanges,
  type BiomarkerRangeSpec,
  type LabResultStatus,
} from "@apnutri/nutrition";

export interface BiomarkerChartPoint {
  id: string;
  label: string;
  dateIso: string;
  value: number;
  status: LabResultStatus;
  labName?: string | null;
}

export function LabStatusBadge({ status, compact = false }: { status: LabResultStatus; compact?: boolean }) {
  const meta = LAB_RESULT_STATUS_META[status];
  const colorClass =
    status === "OPTIMAL"
      ? "bg-emerald-100 text-emerald-800 border-emerald-200"
      : status === "NORMAL"
        ? "bg-sky-100 text-sky-800 border-sky-200"
        : status === "LOW"
          ? "bg-amber-100 text-amber-900 border-amber-200"
          : "bg-rose-100 text-rose-800 border-rose-200";

  return (
    <span
      className={`inline-flex items-center rounded-full border font-semibold ${colorClass} ${
        compact ? "px-2 py-0.5 text-[10px]" : "px-2.5 py-0.5 text-[11px]"
      }`}
    >
      {compact ? meta.shortLabel : meta.label}
    </span>
  );
}

function statusStrokeColor(status: LabResultStatus): string {
  switch (status) {
    case "OPTIMAL":
      return "#059669";
    case "NORMAL":
      return "#0284c7";
    case "LOW":
      return "#d97706";
    case "HIGH":
      return "#e11d48";
  }
}

export function BiomarkerTrendChart({
  name,
  acronym,
  unit,
  rangesSpec,
  sex,
  points,
}: {
  name: string;
  acronym: string;
  unit: string;
  rangesSpec: BiomarkerRangeSpec;
  sex?: string | null;
  points: BiomarkerChartPoint[];
}) {
  const gradId = useId();
  const [selectedIdx, setSelectedIdx] = useState<number | null>(null);
  const ranges = resolveBiomarkerRanges(rangesSpec, sex);

  if (points.length === 0) {
    return (
      <div className="rounded-2xl border border-dashed border-[color-mix(in_oklab,var(--ink)_14%,transparent)] bg-[var(--paper)]/45 p-5 text-center text-xs text-[var(--muted)]">
        Sem resultados lançados para {name} ({acronym}).
      </div>
    );
  }

  const values = points.map((p) => p.value);
  const allYCandidates: number[] = [...values];
  if (ranges.refMin !== null) allYCandidates.push(ranges.refMin);
  if (ranges.refMax !== null) allYCandidates.push(ranges.refMax);
  if (ranges.optMin !== null) allYCandidates.push(ranges.optMin);
  if (ranges.optMax !== null) allYCandidates.push(ranges.optMax);

  const rawMin = Math.min(...allYCandidates);
  const rawMax = Math.max(...allYCandidates);
  const span = rawMax === rawMin ? Math.max(1, Math.abs(rawMax) * 0.25) : rawMax - rawMin;
  const yMin = Math.max(0, rawMin - span * 0.16);
  const yMax = rawMax + span * 0.16;

  const w = 520;
  const h = 190;
  const left = 44;
  const right = 18;
  const top = 16;
  const bottom = 28;
  const plotH = h - top - bottom;
  const plotW = w - left - right;

  const toY = (val: number) => {
    const clamped = Math.min(yMax, Math.max(yMin, val));
    return top + ((yMax - clamped) / Math.max(0.0001, yMax - yMin)) * plotH;
  };

  const coords = points.map((p, idx) => {
    const x = points.length === 1 ? left + plotW / 2 : left + (idx / (points.length - 1)) * plotW;
    const y = toY(p.value);
    return { ...p, x, y };
  });

  const activeIdx = selectedIdx != null && selectedIdx < coords.length ? selectedIdx : coords.length - 1;
  const activePoint = coords[activeIdx];

  // Optimal band rectangle (when at least one optimal bound exists)
  const hasOpt = ranges.optMin !== null || ranges.optMax !== null;
  const optTopVal = ranges.optMax !== null ? ranges.optMax : yMax;
  const optBotVal = ranges.optMin !== null ? ranges.optMin : yMin;
  const optTopY = toY(optTopVal);
  const optBotY = toY(optBotVal);
  const optHeight = Math.max(0, optBotY - optTopY);

  const lineD = coords
    .map((c, idx) => `${idx === 0 ? "M" : "L"} ${c.x.toFixed(1)} ${c.y.toFixed(1)}`)
    .join(" ");

  const yTicks = [yMax, yMin + (yMax - yMin) * 0.5, yMin];

  return (
    <div className="space-y-3 rounded-2xl border border-[color-mix(in_oklab,var(--ink)_9%,transparent)] bg-white p-4">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <h4 className="font-heading text-lg leading-tight text-[var(--ink)]">{name}</h4>
            <span className="rounded-full bg-[var(--paper)] px-2 py-0.5 text-[11px] font-semibold text-[var(--muted)]">
              {acronym}
            </span>
          </div>
          <p className="mt-1 text-[11px] text-[var(--muted)]">
            Ref. lab: <strong className="text-[var(--ink)]">{formatBiomarkerRange(ranges.refMin, ranges.refMax, unit)}</strong>
            {" · "}
            Zona ótima: <strong className="text-emerald-700">{formatBiomarkerRange(ranges.optMin, ranges.optMax, unit)}</strong>
          </p>
        </div>

        <div className="text-right">
          <div className="flex items-baseline justify-end gap-1.5">
            <span className="font-heading text-2xl tabular-nums text-[var(--ink)]">
              {activePoint.value}
            </span>
            <span className="text-xs font-medium text-[var(--muted)]">{unit}</span>
          </div>
          <div className="mt-1 flex items-center justify-end gap-1.5">
            <span className="text-[11px] text-[var(--muted)]">
              {activePoint.label}
              {activePoint.labName ? ` · ${activePoint.labName}` : ""}
            </span>
            <LabStatusBadge status={activePoint.status} compact />
          </div>
        </div>
      </div>

      <svg viewBox={`0 0 ${w} ${h}`} className="w-full overflow-visible select-none" role="img" aria-label={`Evolução de ${name}`}>
        <defs>
          <linearGradient id={gradId} x1="0" x2="0" y1="0" y2="1">
            <stop offset="0%" stopColor="#10b981" stopOpacity="0.22" />
            <stop offset="100%" stopColor="#10b981" stopOpacity="0.08" />
          </linearGradient>
        </defs>

        {/* Horizontal grid + Y labels */}
        {yTicks.map((val, i) => {
          const gy = toY(val);
          return (
            <g key={i}>
              <line
                x1={left}
                x2={w - right}
                y1={gy}
                y2={gy}
                stroke="currentColor"
                strokeOpacity="0.08"
                strokeDasharray="3 4"
              />
              <text
                x={left - 6}
                y={gy + 3}
                textAnchor="end"
                fontSize="9"
                fill="currentColor"
                opacity="0.55"
              >
                {Math.round(val * 10) / 10}
              </text>
            </g>
          );
        })}

        {/* Shaded Optimal Zone */}
        {hasOpt && optHeight > 1 && (
          <g>
            <rect
              x={left}
              y={optTopY}
              width={plotW}
              height={optHeight}
              rx="4"
              fill={`url(#${gradId})`}
              stroke="#10b981"
              strokeOpacity="0.35"
              strokeWidth="1"
            />
            <text
              x={w - right - 4}
              y={optTopY + 11}
              textAnchor="end"
              fontSize="8.5"
              fontWeight="600"
              fill="#047857"
            >
              Zona ótima
            </text>
          </g>
        )}

        {/* Laboratory Reference Min / Max dashed lines */}
        {ranges.refMin !== null && (
          <line
            x1={left}
            x2={w - right}
            y1={toY(ranges.refMin)}
            y2={toY(ranges.refMin)}
            stroke="#d97706"
            strokeOpacity="0.55"
            strokeDasharray="4 4"
            strokeWidth="1.2"
          />
        )}
        {ranges.refMax !== null && (
          <line
            x1={left}
            x2={w - right}
            y1={toY(ranges.refMax)}
            y2={toY(ranges.refMax)}
            stroke="#e11d48"
            strokeOpacity="0.55"
            strokeDasharray="4 4"
            strokeWidth="1.2"
          />
        )}

        {/* Trend polyline */}
        {coords.length > 1 && (
          <path
            d={lineD}
            fill="none"
            stroke="var(--brand)"
            strokeWidth="2.4"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        )}

        {/* Interactive points */}
        {coords.map((c, idx) => {
          const isSelected = idx === activeIdx;
          const ptColor = statusStrokeColor(c.status);
          return (
            <g
              key={c.id}
              className="cursor-pointer"
              onClick={() => setSelectedIdx(idx)}
            >
              <circle cx={c.x} cy={c.y} r="13" fill="transparent" />
              {isSelected && <circle cx={c.x} cy={c.y} r="8" fill={ptColor} fillOpacity="0.2" />}
              <circle
                cx={c.x}
                cy={c.y}
                r={isSelected ? "4.8" : "3.6"}
                fill={isSelected ? ptColor : "#ffffff"}
                stroke={ptColor}
                strokeWidth="2.2"
              />
              <text
                x={c.x}
                y={h - 6}
                textAnchor={
                  coords.length === 1
                    ? "middle"
                    : idx === 0
                      ? "start"
                      : idx === coords.length - 1
                        ? "end"
                        : "middle"
                }
                fontSize="9"
                fontWeight={isSelected ? "700" : "500"}
                fill="currentColor"
                opacity={isSelected ? "0.95" : "0.6"}
              >
                {c.label}
              </text>
            </g>
          );
        })}
      </svg>
    </div>
  );
}
