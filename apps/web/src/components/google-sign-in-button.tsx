"use client";

import { useState } from "react";
import { Loader2 } from "lucide-react";
import { authClient } from "@/lib/auth-client";
import { vibrateLight } from "@/lib/device";

export function GoogleLogo({ className = "h-4 w-4" }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 24 24" aria-hidden="true">
      <path
        fill="#4285F4"
        d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17z"
      />
      <path
        fill="#34A853"
        d="M12 24c3.3 0 6.08-1.09 8.1-2.96l-3.88-3.05c-1.1.74-2.51 1.18-4.22 1.18-3.25 0-6.01-2.19-7-5.14H.99v3.14C3.02 21.19 7.2 24 12 24z"
      />
      <path
        fill="#FBBC05"
        d="M5 14.03c-.25-.74-.39-1.53-.39-2.03s.14-1.29.39-2.03V6.83H.99C.36 8.09 0 9.5 0 11s.36 2.91.99 4.17l4.01-3.14z"
      />
      <path
        fill="#EA4335"
        d="M12 4.75c1.79 0 3.4.61 4.67 1.82l3.5-3.5C18.08 1.19 15.3 0 12 0 7.2 0 3.02 2.81.99 6.83L5 9.97c.99-2.95 3.75-5.22 7-5.22z"
      />
    </svg>
  );
}

export function GoogleSignInButton({
  label = "Continuar com Google",
  callbackURL = "/conta",
  errorCallbackURL = "/entrar",
  newUserCallbackURL = "/conta/dados?boasVindas=1",
  disabled = false,
  onError,
  onBeforeRedirect,
  className = "",
}: {
  label?: string;
  callbackURL?: string;
  errorCallbackURL?: string;
  newUserCallbackURL?: string;
  disabled?: boolean;
  onError?: (message: string) => void;
  onBeforeRedirect?: () => boolean | void;
  className?: string;
}) {
  const [busy, setBusy] = useState(false);

  async function handleClick() {
    if (busy || disabled) return;
    if (onBeforeRedirect && onBeforeRedirect() === false) return;
    vibrateLight(8);
    setBusy(true);
    try {
      const res = await authClient.signIn.social({
        provider: "google",
        callbackURL,
        errorCallbackURL,
        newUserCallbackURL,
      });
      if (res?.error) {
        onError?.(res.error.message || "Não foi possível iniciar o login com Google.");
        setBusy(false);
      }
    } catch {
      onError?.("Erro ao conectar com o Google. Tente novamente.");
      setBusy(false);
    }
  }

  return (
    <button
      type="button"
      onClick={handleClick}
      disabled={busy || disabled}
      className={`btn btn-outline w-full justify-center gap-2.5 bg-white text-[var(--ink)] hover:bg-[var(--paper)]/70 disabled:opacity-60 ${className}`}
    >
      {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <GoogleLogo className="h-4 w-4 shrink-0" />}
      <span>{busy ? "Redirecionando…" : label}</span>
    </button>
  );
}
