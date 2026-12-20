"use client";

import { useId, useState } from "react";
import { vibrateLight } from "@/lib/device";

export interface ChartPoint {
  label: string;
  value: number;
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
      <div className="card p-4 sm:p-5">
        <p className="text-sm font-semibold text-[var(--ink)]">{title}</p>
        <p className="mt-2 text-xs text-[var(--muted)]">Ainda sem medições registradas para este indicador.</p>
      </div>
    );
  }

  const values = points.map((p) => p.value);
  const min = Math.min(...values);
  const max = Math.max(...values);
  const pad = max === min ? 1 : (max - min) * 0.18;
  const yMin = min - pad;
  const yMax = max + pad;
  const w = 360;
  const h = 148;
  const left = 14;
  const right = 14;
  const top = 16;
  const bottom = 26;

  const coords = points.map((p, i) => {
    const x = points.length === 1 ? w / 2 : left + (i / (points.length - 1)) * (w - left - right);
    const y = top + ((yMax - p.value) / (yMax - yMin)) * (h - top - bottom);
    return { x, y, ...p };
  });

  const polyline = coords.map((c) => `${c.x.toFixed(1)},${c.y.toFixed(1)}`).join(" ");
  const baselineY = h - bottom;
  const areaPath =
    coords.length > 1
      ? `M ${coords[0].x.toFixed(1)} ${baselineY} L ${coords
          .map((c) => `${c.x.toFixed(1)} ${c.y.toFixed(1)}`)
          .join(" L ")} L ${coords[coords.length - 1].x.toFixed(1)} ${baselineY} Z`
      : "";

  const activeIdx = selectedIdx != null && selectedIdx < points.length ? selectedIdx : points.length - 1;
  const activePoint = points[activeIdx];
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
          <p className="font-heading text-2xl leading-none text-[var(--ink)]">
            {activePoint.value} <span className="font-body text-xs font-medium text-[var(--muted)]">{unit}</span>
          </p>
          {points.length > 1 && (
            <span className="mt-1 inline-block rounded-full bg-[var(--paper)] px-2 py-0.5 text-[10px] font-semibold text-[var(--muted)]">
              {diff > 0 ? "+" : ""}
              {diff} {unit}
            </span>
          )}
        </div>
      </div>

      <svg viewBox={`0 0 ${w} ${h}`} className="mt-3 w-full overflow-visible select-none">
        <defs>
          <linearGradient id={gradId} x1="0" x2="0" y1="0" y2="1">
            <stop offset="0%" stopColor={color} stopOpacity="0.22" />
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

        {areaPath && <path d={areaPath} fill={`url(#${gradId})`} />}
        <polyline fill="none" stroke={color} strokeWidth="2.75" strokeLinecap="round" strokeLinejoin="round" points={polyline} />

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
              {/* Generous invisible hit area for touch */}
              <circle cx={c.x} cy={c.y} r="14" fill="transparent" />
              {isSelected && <circle cx={c.x} cy={c.y} r="7.5" fill={color} fillOpacity="0.18" />}
              <circle
                cx={c.x}
                cy={c.y}
                r={isSelected ? "4.5" : "3.2"}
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
