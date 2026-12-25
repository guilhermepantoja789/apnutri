"use client";

import { useEffect, useId, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { X } from "lucide-react";

export type DialogSize = "sm" | "md" | "lg" | "xl" | "2xl";

const MODAL_SIZE_CLASS: Record<DialogSize, string> = {
  sm: "sm:max-w-sm",
  md: "sm:max-w-lg",
  lg: "sm:max-w-2xl",
  xl: "sm:max-w-3xl",
  "2xl": "sm:max-w-4xl",
};

const DRAWER_SIZE_CLASS: Record<DialogSize, string> = {
  sm: "sm:max-w-sm",
  md: "sm:max-w-md",
  lg: "sm:max-w-xl",
  xl: "sm:max-w-2xl",
  "2xl": "sm:max-w-3xl",
};

export interface ResponsiveDialogProps {
  open: boolean;
  onClose: () => void;
  title: string;
  description?: string;
  headerBadge?: ReactNode;
  variant?: "modal" | "drawer";
  size?: DialogSize;
  footer?: ReactNode;
  children: ReactNode;
  bodyClassName?: string;
}

export function ResponsiveDialog({
  open,
  onClose,
  title,
  description,
  headerBadge,
  variant = "modal",
  size = "md",
  footer,
  children,
  bodyClassName = "",
}: ResponsiveDialogProps) {
  const titleId = useId();
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    setMounted(true);
  }, []);

  useEffect(() => {
    if (!open) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener("keydown", onKey);
    };
  }, [open, onClose]);

  if (!open || !mounted) return null;

  const isDrawer = variant === "drawer";

  return createPortal(
    <div
      className={`fixed inset-0 z-50 flex ${
        isDrawer ? "items-end justify-center sm:items-stretch sm:justify-end" : "items-end justify-center sm:items-center sm:p-4"
      }`}
      role="dialog"
      aria-modal="true"
      aria-labelledby={titleId}
    >
      <div
        className="fixed inset-0 bg-black/45 backdrop-blur-[2px] animate-fade-in"
        onClick={onClose}
        aria-hidden="true"
      />
      <div
        className={`relative z-10 flex min-w-0 w-full flex-col overflow-hidden bg-[var(--surface)] shadow-2xl ${
          isDrawer
            ? `animate-sheet-up pb-safe max-h-[92dvh] rounded-t-[1.75rem] sm:h-dvh sm:max-h-dvh sm:rounded-none sm:border-l sm:border-[color-mix(in_oklab,var(--ink)_10%,transparent)] ${DRAWER_SIZE_CLASS[size]}`
            : `animate-sheet-up pb-safe max-h-[90dvh] rounded-t-[1.75rem] sm:rounded-3xl ${MODAL_SIZE_CLASS[size]}`
        }`}
      >
        <div className="flex justify-center pt-2.5 pb-1 sm:hidden">
          <div className="h-1.5 w-11 rounded-full bg-[color-mix(in_oklab,var(--ink)_15%,transparent)]" />
        </div>

        <div className="flex shrink-0 items-start justify-between gap-3 border-b border-[color-mix(in_oklab,var(--ink)_8%,transparent)] px-4 py-3.5 sm:px-6 sm:py-4">
          <div className="min-w-0 flex-1 space-y-0.5">
            <div className="flex flex-wrap items-center gap-2">
              <h2
                id={titleId}
                className="font-heading break-words [overflow-wrap:anywhere] text-xl leading-tight text-[var(--ink)] sm:text-2xl"
              >
                {title}
              </h2>
              {headerBadge}
            </div>
            {description && (
              <p className="break-words [overflow-wrap:anywhere] text-xs leading-relaxed text-[var(--muted)]">
                {description}
              </p>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            className="btn-icon h-9 w-9 shrink-0 bg-[var(--paper)] text-[var(--muted)] hover:text-[var(--ink)]"
            aria-label="Fechar"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className={`pwa-scroll min-w-0 flex-1 px-4 py-4 sm:px-6 sm:py-5 ${bodyClassName}`}>{children}</div>

        {footer && (
          <div className="shrink-0 flex flex-wrap items-center justify-end gap-2 border-t border-[color-mix(in_oklab,var(--ink)_8%,transparent)] bg-[var(--surface)] px-4 py-3 sm:px-6 sm:py-3.5">
            {footer}
          </div>
        )}
      </div>
    </div>,
    document.body,
  );
}
