"use client";

import { FoodThumbnail } from "@/components/food-thumbnail";

export function ProgressRing({
  valuePct,
  size = 76,
  strokeWidth = 7,
  color = "var(--brand)",
  trackColor = "color-mix(in oklab, var(--ink) 8%, transparent)",
  children,
  ariaLabel,
}: {
  valuePct: number;
  size?: number;
  strokeWidth?: number;
  color?: string;
  trackColor?: string;
  children?: React.ReactNode;
  ariaLabel?: string;
}) {
  const clamped = Math.max(0, Math.min(100, Math.round(valuePct)));
  const radius = (size - strokeWidth) / 2;
  const circumference = 2 * Math.PI * radius;
  const offset = circumference - (clamped / 100) * circumference;

  return (
    <div
      className="relative inline-flex shrink-0 items-center justify-center"
      style={{ width: size, height: size }}
      role={ariaLabel ? "img" : undefined}
      aria-label={ariaLabel}
    >
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} className="-rotate-90">
        <circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          fill="none"
          stroke={trackColor}
          strokeWidth={strokeWidth}
        />
        <circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          fill="none"
          stroke={color}
          strokeWidth={strokeWidth}
          strokeLinecap="round"
          strokeDasharray={circumference}
          strokeDashoffset={offset}
          className="transition-[stroke-dashoffset] duration-500 ease-out"
        />
      </svg>
      {children && (
        <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center text-center">
          {children}
        </div>
      )}
    </div>
  );
}

export interface CollageFoodItem {
  id: string;
  name: string;
  imagePath?: string | null;
  category?: string | null;
}

/**
 * Overlapping visual strip of real food photos (prioritizing items with real
 * images first) to give meal and plan cards immediate photographic stimulus.
 */
export function FoodCollageStrip({
  items,
  max = 4,
  size = "sm",
}: {
  items: CollageFoodItem[];
  max?: number;
  size?: "xs" | "sm" | "md";
}) {
  if (items.length === 0) return null;

  // Prioritize items that actually have a real photo so the strip looks rich
  const ordered = [...items].sort((a, b) => Number(Boolean(b.imagePath)) - Number(Boolean(a.imagePath)));
  const visible = ordered.slice(0, max);
  const remaining = Math.max(0, items.length - visible.length);

  const badgeSize =
    size === "xs"
      ? "h-7 min-w-7 text-[10px]"
      : size === "md"
        ? "h-12 min-w-12 text-xs"
        : "h-10 min-w-10 text-[11px]";

  return (
    <div className="flex items-center -space-x-2.5">
      {visible.map((item) => (
        <FoodThumbnail
          key={item.id}
          src={item.imagePath}
          alt={item.name}
          category={item.category}
          size={size}
          className="ring-2 ring-[var(--surface)]"
        />
      ))}
      {remaining > 0 && (
        <span
          className={`inline-flex shrink-0 items-center justify-center rounded-xl border border-[color-mix(in_oklab,var(--ink)_10%,transparent)] bg-[var(--paper)] px-1.5 font-bold text-[var(--muted)] ring-2 ring-[var(--surface)] ${badgeSize}`}
        >
          +{remaining}
        </span>
      )}
    </div>
  );
}

export function MacroSplitBar({
  proteinG,
  carbsG,
  fatG,
  className = "",
}: {
  proteinG: number;
  carbsG: number;
  fatG: number;
  className?: string;
}) {
  const pKcal = Math.max(0, proteinG * 4);
  const cKcal = Math.max(0, carbsG * 4);
  const fKcal = Math.max(0, fatG * 9);
  const total = pKcal + cKcal + fKcal;

  const pPct = total > 0 ? Math.round((pKcal / total) * 100) : 0;
  const cPct = total > 0 ? Math.round((cKcal / total) * 100) : 0;
  const fPct = total > 0 ? Math.max(0, 100 - pPct - cPct) : 0;

  return (
    <div className={`space-y-2 ${className}`}>
      <div className="flex h-2.5 w-full overflow-hidden rounded-full bg-[var(--paper)]">
        {total > 0 ? (
          <>
            <div className="h-full bg-emerald-500 transition-all duration-300" style={{ width: `${pPct}%` }} />
            <div className="h-full bg-amber-400 transition-all duration-300" style={{ width: `${cPct}%` }} />
            <div className="h-full bg-rose-400 transition-all duration-300" style={{ width: `${fPct}%` }} />
          </>
        ) : null}
      </div>
      <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] font-medium text-[var(--muted)]">
        <span className="inline-flex items-center gap-1.5">
          <span className="h-2 w-2 rounded-full bg-emerald-500" />
          Prot <strong className="text-[var(--ink)] tabular-nums">{Math.round(proteinG)}g</strong>
          {total > 0 && <span className="text-[10px]">({pPct}%)</span>}
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="h-2 w-2 rounded-full bg-amber-400" />
          Carb <strong className="text-[var(--ink)] tabular-nums">{Math.round(carbsG)}g</strong>
          {total > 0 && <span className="text-[10px]">({cPct}%)</span>}
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="h-2 w-2 rounded-full bg-rose-400" />
          Gord <strong className="text-[var(--ink)] tabular-nums">{Math.round(fatG)}g</strong>
          {total > 0 && <span className="text-[10px]">({fPct}%)</span>}
        </span>
      </div>
    </div>
  );
}
