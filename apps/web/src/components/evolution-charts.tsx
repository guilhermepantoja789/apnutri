"use client";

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
  if (points.length === 0) {
    return (
      <div className="card p-5">
        <p className="text-sm font-semibold">{title}</p>
        <p className="mt-2 text-xs text-[var(--muted)]">Ainda sem dados suficientes.</p>
      </div>
    );
  }

  const values = points.map((p) => p.value);
  const min = Math.min(...values);
  const max = Math.max(...values);
  const pad = max === min ? 1 : (max - min) * 0.15;
  const yMin = min - pad;
  const yMax = max + pad;
  const w = 360;
  const h = 130;
  const left = 12;
  const right = 12;
  const top = 14;
  const bottom = 22;

  const coords = points.map((p, i) => {
    const x = points.length === 1 ? w / 2 : left + (i / (points.length - 1)) * (w - left - right);
    const y = top + ((yMax - p.value) / (yMax - yMin)) * (h - top - bottom);
    return { x, y, ...p };
  });

  const polyline = coords.map((c) => `${c.x.toFixed(1)},${c.y.toFixed(1)}`).join(" ");
  const latest = points[points.length - 1];
  const first = points[0];
  const diff = Math.round((latest.value - first.value) * 10) / 10;

  return (
    <div className="card p-5">
      <div className="flex items-baseline justify-between gap-2">
        <p className="text-sm font-semibold">{title}</p>
        <div className="text-right">
          <span className="font-heading text-xl">
            {latest.value} {unit}
          </span>
          {points.length > 1 && (
            <span className="ml-2 text-xs text-[var(--muted)]">
              ({diff > 0 ? "+" : ""}
              {diff} {unit})
            </span>
          )}
        </div>
      </div>

      <svg viewBox={`0 0 ${w} ${h}`} className="mt-3 w-full overflow-visible">
        <polyline fill="none" stroke={color} strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" points={polyline} />
        {coords.map((c, idx) => (
          <g key={idx}>
            <circle cx={c.x} cy={c.y} r="3.5" fill={color} />
            {(idx === 0 || idx === coords.length - 1) && (
              <text x={c.x} y={h - 4} textAnchor={idx === 0 ? "start" : "end"} fontSize="9" fill="currentColor" opacity="0.65">
                {c.label}
              </text>
            )}
          </g>
        ))}
      </svg>
    </div>
  );
}
