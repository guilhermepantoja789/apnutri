"use client";

import { useId, useState } from "react";
import { TrendingDown, TrendingUp, Minus } from "lucide-react";
import { vibrateLight } from "@/lib/device";

export interface ChartPoint {
  label: string;
  value: number;
}

function buildSmoothCurvePath(coords: Array<{ x: number; y: number }>): string {
  if (coords.length === 0) return "";
  if (coords.length === 1) return `M ${coords[0].x.toFixed(1)} ${coords[0].y.toFixed(1)}`;
  if (coords.length === 2) {
    return `M ${coords[0].x.toFixed(1)} ${coords[0].y.toFixed(1)} L ${coords[1].x.toFixed(1)} ${coords[1].y.toFixed(1)}`;
  }

  let d = `M ${coords[0].x.toFixed(1)} ${coords[0].y.toFixed(1)}`;
  for (let i = 0; i < coords.length - 1; i++) {
    const p0 = coords[Math.max(0, i - 1)];
    const p1 = coords[i];
    const p2 = coords[i + 1];
    const p3 = coords[Math.min(coords.length - 1, i + 2)];

    const cp1x = p1.x + (p2.x - p0.x) / 6;
    const cp1y = p1.y + (p2.y - p0.y) / 6;
    const cp2x = p2.x - (p3.x - p1.x) / 6;
    const cp2y = p2.y - (p3.y - p1.y) / 6;

    d += ` C ${cp1x.toFixed(1)} ${cp1y.toFixed(1)}, ${cp2x.toFixed(1)} ${cp2y.toFixed(1)}, ${p2.x.toFixed(1)} ${p2.y.toFixed(1)}`;
  }
  return d;
}

export function SimpleLineChart({
  title,
  unit,
  points,
  color = "var(--brand)",
}: {
  title: string;
  unit: string;
  points: ChartPoint[];
  color?: string;
}) {
  const gradId = useId();
  const [selectedIdx, setSelectedIdx] = useState<number | null>(null);

  if (points.length === 0) {
    return (
      <div className="card flex flex-col justify-between gap-2 p-4 sm:p-5">
        <p className="text-sm font-semibold text-[var(--ink)]">{title}</p>
        <div className="flex h-24 items-center justify-center rounded-2xl border border-dashed border-[color-mix(in_oklab,var(--ink)_12%,transparent)] bg-[var(--paper)]/45 px-4 text-center">
          <p className="text-xs text-[var(--muted)]">
            Ainda sem medições registradas para este indicador.
          </p>
        </div>
      </div>
    );
  }

  const values = points.map((p) => p.value);
  const min = Math.min(...values);
  const max = Math.max(...values);
  const pad = max === min ? 1 : (max - min) * 0.2;
  const yMin = min - pad;
  const yMax = max + pad;
  const w = 360;
  const h = 156;
  const left = 14;
  const right = 14;
  const top = 18;
  const bottom = 26;

  const coords = points.map((p, i) => {
    const x = points.length === 1 ? w / 2 : left + (i / (points.length - 1)) * (w - left - right);
    const y = top + ((yMax - p.value) / (yMax - yMin)) * (h - top - bottom);
    return { x, y, ...p };
  });

  const linePath = buildSmoothCurvePath(coords);
  const baselineY = h - bottom;
  const areaPath =
    coords.length > 1
      ? `${linePath} L ${coords[coords.length - 1].x.toFixed(1)} ${baselineY} L ${coords[0].x.toFixed(1)} ${baselineY} Z`
      : "";

  const activeIdx = selectedIdx != null && selectedIdx < points.length ? selectedIdx : points.length - 1;
  const activePoint = points[activeIdx];
  const activeCoord = coords[activeIdx];
  const first = points[0];
  const diff = Math.round((points[points.length - 1].value - first.value) * 10) / 10;

  return (
    <div className="card p-4 sm:p-5">
      <div className="flex items-start justify-between gap-2">
        <div>
          <p className="text-sm font-semibold text-[var(--ink)]">{title}</p>
          <p className="text-[11px] text-[var(--muted)]">
            {activePoint.label}
            {points.length > 1 ? " · toque nos pontos" : ""}
          </p>
        </div>
        <div className="text-right">
          <p className="font-heading text-2xl leading-none text-[var(--ink)] tabular-nums">
            {activePoint.value}{" "}
            <span className="font-body text-xs font-medium text-[var(--muted)]">{unit}</span>
          </p>
          {points.length > 1 && (
            <span className="mt-1 inline-flex items-center gap-1 rounded-full bg-[var(--paper)] px-2 py-0.5 text-[10px] font-semibold text-[var(--ink)]/80 tabular-nums">
              {diff > 0 ? (
                <TrendingUp className="h-3 w-3 text-[var(--accent)]" />
              ) : diff < 0 ? (
                <TrendingDown className="h-3 w-3 text-[var(--brand)]" />
              ) : (
                <Minus className="h-3 w-3 text-[var(--muted)]" />
              )}
              {diff > 0 ? "+" : ""}
              {diff} {unit}
            </span>
          )}
        </div>
      </div>

      <svg viewBox={`0 0 ${w} ${h}`} className="mt-3 w-full overflow-visible select-none">
        <defs>
          <linearGradient id={gradId} x1="0" x2="0" y1="0" y2="1">
            <stop offset="0%" stopColor={color} stopOpacity="0.26" />
            <stop offset="100%" stopColor={color} stopOpacity="0.0" />
          </linearGradient>
        </defs>

        {/* Subtle horizontal guides */}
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

        {/* Vertical guide for selected point */}
        <line
          x1={activeCoord.x}
          x2={activeCoord.x}
          y1={activeCoord.y}
          y2={baselineY}
          stroke={color}
          strokeOpacity="0.32"
          strokeDasharray="2 3"
        />

        {areaPath && <path d={areaPath} fill={`url(#${gradId})`} />}
        <path
          d={linePath}
          fill="none"
          stroke={color}
          strokeWidth="2.8"
          strokeLinecap="round"
          strokeLinejoin="round"
        />

        {coords.map((c, idx) => {
          const isSelected = idx === activeIdx;
          return (
            <g
              key={idx}
              className="cursor-pointer"
              onClick={() => {
                vibrateLight(8);
                setSelectedIdx(idx);
              }}
            >
              <circle cx={c.x} cy={c.y} r="14" fill="transparent" />
              {isSelected && <circle cx={c.x} cy={c.y} r="8" fill={color} fillOpacity="0.18" />}
              <circle
                cx={c.x}
                cy={c.y}
                r={isSelected ? "4.6" : "3.2"}
                fill={isSelected ? color : "#fff"}
                stroke={color}
                strokeWidth="2.2"
              />
              {(idx === 0 || idx === coords.length - 1 || isSelected) && (
                <text
                  x={c.x}
                  y={h - 6}
                  textAnchor={idx === 0 ? "start" : idx === coords.length - 1 ? "end" : "middle"}
                  fontSize="9.5"
                  fontWeight={isSelected ? "700" : "500"}
                  fill="currentColor"
                  opacity={isSelected ? "0.95" : "0.6"}
                >
                  {c.label}
                </text>
              )}
            </g>
          );
        })}
      </svg>
    </div>
  );
}
