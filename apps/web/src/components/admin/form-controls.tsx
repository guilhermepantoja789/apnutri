"use client";

import { useFormStatus } from "react-dom";
import { Loader2, CheckCircle2, AlertCircle } from "lucide-react";
import type { ReactNode } from "react";

export type ActionState = {
  ok: boolean;
  message: string;
} | null;

export function SubmitButton({
  children,
  pendingLabel = "Salvando…",
  variant = "primary",
  size = "default",
  className = "",
  disabled,
}: {
  children: ReactNode;
  pendingLabel?: string;
  variant?: "primary" | "ghost" | "danger";
  size?: "default" | "sm";
  className?: string;
  disabled?: boolean;
}) {
  const { pending } = useFormStatus();
  const variantClass =
    variant === "danger" ? "btn-danger" : variant === "ghost" ? "btn-ghost" : "btn-primary";
  const sizeClass = size === "sm" ? "btn-sm" : "";

  return (
    <button
      type="submit"
      disabled={pending || disabled}
      className={`btn ${variantClass} ${sizeClass} disabled:cursor-not-allowed disabled:opacity-60 ${className}`}
    >
      {pending ? (
        <>
          <Loader2 className="h-4 w-4 animate-spin" />
          <span>{pendingLabel}</span>
        </>
      ) : (
        children
      )}
    </button>
  );
}

export function ActionFeedback({ state, className = "" }: { state: ActionState; className?: string }) {
  if (!state?.message) return null;
  return (
    <div
      role="status"
      className={`flex items-start gap-2.5 rounded-xl border px-3.5 py-2.5 text-xs font-medium ${
        state.ok
          ? "border-emerald-200 bg-emerald-50 text-emerald-900"
          : "border-rose-200 bg-rose-50 text-rose-900"
      } ${className}`}
    >
      {state.ok ? (
        <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
      ) : (
        <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-600" />
      )}
      <span className="min-w-0 flex-1 break-words [overflow-wrap:anywhere] leading-relaxed">{state.message}</span>
    </div>
  );
}

export function FormField({
  label,
  hint,
  required,
  children,
  className = "",
}: {
  label: string;
  hint?: string;
  required?: boolean;
  children: ReactNode;
  className?: string;
}) {
  return (
    <label className={`block space-y-1.5 ${className}`}>
      <span className="block text-xs font-semibold text-[var(--ink)]">
        {label}
        {required && <span className="ml-0.5 text-rose-600">*</span>}
      </span>
      {children}
      {hint && <span className="block text-[11px] leading-snug text-[var(--muted)]">{hint}</span>}
    </label>
  );
}
