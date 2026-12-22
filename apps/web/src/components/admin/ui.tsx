import Link from "next/link";
import type { ReactNode } from "react";
import type { BadgeTone } from "@/lib/admin-labels";
import { AlertCircle, CheckCircle2, Info, AlertTriangle, ChevronRight } from "lucide-react";

const TONE_CLASSES: Record<BadgeTone, string> = {
  success: "bg-emerald-50 text-emerald-800 border-emerald-200/80",
  warning: "bg-amber-50 text-amber-900 border-amber-200/80",
  danger: "bg-rose-50 text-rose-800 border-rose-200/80",
  info: "bg-sky-50 text-sky-800 border-sky-200/80",
  neutral: "bg-stone-100 text-stone-700 border-stone-200/80",
};

const DOT_CLASSES: Record<BadgeTone, string> = {
  success: "bg-emerald-500",
  warning: "bg-amber-500",
  danger: "bg-rose-500",
  info: "bg-sky-500",
  neutral: "bg-stone-400",
};

export function StatusBadge({
  tone = "neutral",
  dot = false,
  children,
  className = "",
}: {
  tone?: BadgeTone;
  dot?: boolean;
  children: ReactNode;
  className?: string;
}) {
  return (
    <span
      className={`inline-flex max-w-full items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-medium leading-5 break-words ${TONE_CLASSES[tone]} ${className}`}
    >
      {dot && <span className={`h-1.5 w-1.5 shrink-0 rounded-full ${DOT_CLASSES[tone]}`} />}
      {children}
    </span>
  );
}

export function PageHeader({
  title,
  description,
  breadcrumbs,
  badge,
  actions,
}: {
  title: string;
  description?: string;
  breadcrumbs?: Array<{ label: string; href?: string }>;
  badge?: ReactNode;
  actions?: ReactNode;
}) {
  return (
    <div className="mb-6 flex flex-col gap-3 border-b border-[color-mix(in_oklab,var(--ink)_8%,transparent)] pb-5 sm:flex-row sm:items-end sm:justify-between">
      <div className="min-w-0 space-y-1">
        {breadcrumbs && breadcrumbs.length > 0 && (
          <nav className="mb-1.5 flex flex-wrap items-center gap-1 text-xs text-[var(--muted)]" aria-label="Breadcrumb">
            {breadcrumbs.map((b, idx) => (
              <span key={`${b.label}-${idx}`} className="inline-flex items-center gap-1">
                {idx > 0 && <ChevronRight className="h-3 w-3 opacity-60" />}
                {b.href ? (
                  <Link href={b.href} className="hover:text-[var(--ink)] hover:underline">
                    {b.label}
                  </Link>
                ) : (
                  <span className="font-medium text-[var(--ink)]">{b.label}</span>
                )}
              </span>
            ))}
          </nav>
        )}
        <div className="flex flex-wrap items-center gap-2.5">
          <h1 className="font-heading break-words [overflow-wrap:anywhere] text-3xl tracking-tight sm:text-4xl">{title}</h1>
          {badge}
        </div>
        {description && <p className="max-w-3xl break-words text-sm text-[var(--muted)]">{description}</p>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2 shrink-0">{actions}</div>}
    </div>
  );
}

export function StatCard({
  label,
  value,
  hint,
  icon,
  href,
  tone,
}: {
  label: string;
  value: ReactNode;
  hint?: string;
  icon?: ReactNode;
  href?: string;
  tone?: "default" | "brand" | "warning" | "danger";
}) {
  const accentRing =
    tone === "warning"
      ? "border-amber-200/90"
      : tone === "danger"
        ? "border-rose-200/90"
        : tone === "brand"
          ? "border-[color-mix(in_oklab,var(--brand)_28%,transparent)]"
          : "";

  const content = (
    <div
      className={`card flex h-full flex-col justify-between p-4 transition ${accentRing} ${
        href ? "hover:-translate-y-0.5 hover:border-[color-mix(in_oklab,var(--brand)_40%,transparent)]" : ""
      }`}
    >
      <div className="flex items-start justify-between gap-2">
        <p className="text-xs font-medium text-[var(--muted)]">{label}</p>
        {icon && (
          <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-[color-mix(in_oklab,var(--brand)_10%,transparent)] text-[var(--brand)]">
            {icon}
          </div>
        )}
      </div>
      <div className="mt-3">
        <p className="font-heading text-3xl leading-none">{value}</p>
        {hint && <p className="mt-1.5 text-xs text-[var(--muted)]">{hint}</p>}
      </div>
    </div>
  );

  if (href) {
    return (
      <Link href={href} className="block focus:outline-none">
        {content}
      </Link>
    );
  }
  return content;
}

export function SectionCard({
  title,
  description,
  actions,
  children,
  className = "",
  bodyClassName = "",
}: {
  title?: string;
  description?: string;
  actions?: ReactNode;
  children: ReactNode;
  className?: string;
  bodyClassName?: string;
}) {
  return (
    <section className={`card overflow-hidden ${className}`}>
      {(title || description || actions) && (
        <div className="flex flex-wrap items-start justify-between gap-3 border-b border-[color-mix(in_oklab,var(--ink)_7%,transparent)] px-4 py-3.5 sm:px-5 sm:py-4">
          <div className="min-w-0 flex-1 space-y-0.5">
            {title && <h2 className="font-heading break-words [overflow-wrap:anywhere] text-xl">{title}</h2>}
            {description && <p className="break-words text-xs leading-relaxed text-[var(--muted)]">{description}</p>}
          </div>
          {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
        </div>
      )}
      <div className={`p-4 sm:p-5 ${bodyClassName}`}>{children}</div>
    </section>
  );
}

export function EmptyState({
  icon,
  title,
  description,
  hint,
  action,
  secondaryAction,
  compact = false,
}: {
  icon?: ReactNode;
  title: string;
  description: string;
  hint?: string;
  action?: { label: string; href: string } | ReactNode;
  secondaryAction?: { label: string; href: string } | ReactNode;
  compact?: boolean;
}) {
  function renderAction(item: { label: string; href: string } | ReactNode, variant: "primary" | "ghost") {
    if (!item) return null;
    if (typeof item === "object" && item !== null && "href" in item && "label" in item) {
      return (
        <Link href={item.href} className={`btn ${variant === "primary" ? "btn-primary" : "btn-ghost"} btn-sm`}>
          {item.label}
        </Link>
      );
    }
    return item;
  }

  return (
    <div
      className={`flex flex-col items-center justify-center rounded-2xl border border-dashed border-[color-mix(in_oklab,var(--ink)_16%,transparent)] bg-[color-mix(in_oklab,var(--surface)_65%,var(--paper))] text-center ${
        compact ? "px-5 py-7" : "px-6 py-12"
      }`}
    >
      {icon && (
        <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-2xl bg-[color-mix(in_oklab,var(--brand)_12%,transparent)] text-[var(--brand)]">
          {icon}
        </div>
      )}
      <h3 className="font-heading text-xl text-[var(--ink)]">{title}</h3>
      <p className="mt-1.5 max-w-md text-sm text-[var(--muted)]">{description}</p>
      {hint && (
        <p className="mt-2 max-w-md rounded-xl bg-white/70 px-3 py-1.5 text-xs text-[var(--muted)]">
          {hint}
        </p>
      )}
      {(action || secondaryAction) && (
        <div className="mt-5 flex flex-wrap items-center justify-center gap-2">
          {renderAction(action, "primary")}
          {renderAction(secondaryAction, "ghost")}
        </div>
      )}
    </div>
  );
}

export function InlineNotice({
  tone = "info",
  title,
  children,
  className = "",
}: {
  tone?: "success" | "warning" | "danger" | "info";
  title?: string;
  children: ReactNode;
  className?: string;
}) {
  const styles = {
    success: "border-emerald-200 bg-emerald-50/90 text-emerald-950",
    warning: "border-amber-200 bg-amber-50/90 text-amber-950",
    danger: "border-rose-200 bg-rose-50/90 text-rose-950",
    info: "border-sky-200 bg-sky-50/90 text-sky-950",
  }[tone];

  const Icon = {
    success: CheckCircle2,
    warning: AlertTriangle,
    danger: AlertCircle,
    info: Info,
  }[tone];

  return (
    <div className={`flex items-start gap-3 rounded-2xl border p-4 text-sm ${styles} ${className}`} role="status">
      <Icon className="mt-0.5 h-4 w-4 shrink-0" />
      <div className="min-w-0 flex-1 space-y-0.5">
        {title && <p className="break-words font-semibold">{title}</p>}
        <div className="break-words [overflow-wrap:anywhere] text-xs leading-relaxed opacity-90">{children}</div>
      </div>
    </div>
  );
}
