"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Loader2, Link2, Unlink } from "lucide-react";
import { authClient } from "@/lib/auth-client";
import { GoogleLogo } from "@/components/google-sign-in-button";
import { getGoogleAuthErrorMessage } from "@/lib/google-auth";

export function GoogleAccountCard({
  linked,
  googleAccountId,
  hasPassword,
  canLink,
}: {
  linked: boolean;
  googleAccountId: string | null;
  hasPassword: boolean;
  canLink: boolean;
}) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ tone: "ok" | "err"; text: string } | null>(null);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    if (params.get("google") === "vinculado") {
      setMessage({ tone: "ok", text: "Conta Google vinculada com sucesso!" });
      return;
    }
    const oauthErr = getGoogleAuthErrorMessage(params.get("error"), params.get("error_description"));
    if (oauthErr) {
      setMessage({ tone: "err", text: oauthErr });
    }
  }, []);

  async function handleLink() {
    setBusy(true);
    setMessage(null);
    try {
      const res = await authClient.linkSocial({
        provider: "google",
        callbackURL: "/conta/dados?google=vinculado",
        errorCallbackURL: "/conta/dados",
      });
      if (res?.error) {
        setMessage({
          tone: "err",
          text: res.error.message || "Não foi possível vincular sua conta Google.",
        });
        setBusy(false);
      }
    } catch {
      setMessage({ tone: "err", text: "Erro ao conectar com o Google. Tente novamente." });
      setBusy(false);
    }
  }

  async function handleUnlink() {
    if (!hasPassword || !googleAccountId) return;
    setBusy(true);
    setMessage(null);
    try {
      const res = await authClient.unlinkAccount({ accountId: googleAccountId });
      if (res?.error) {
        const friendly = getGoogleAuthErrorMessage(res.error.code, res.error.message);
        setMessage({
          tone: "err",
          text: friendly || res.error.message || "Não foi possível desvincular sua conta Google.",
        });
      } else {
        setMessage({ tone: "ok", text: "Conta Google desvinculada com sucesso." });
        router.refresh();
      }
    } catch {
      setMessage({ tone: "err", text: "Erro ao desvincular conta Google. Tente novamente." });
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="card p-4 sm:p-5 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex min-w-0 flex-1 items-center gap-3">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-[color-mix(in_oklab,var(--ink)_10%,transparent)] bg-white">
            <GoogleLogo className="h-5 w-5" />
          </div>
          <div className="min-w-0">
            <h2 className="font-heading text-lg">Login com Google</h2>
            <p className="text-xs text-[var(--muted)]">
              {linked
                ? hasPassword
                  ? "Sua conta Google está vinculada. Você pode entrar com Google ou com e-mail e senha."
                  : "Conectada. Sua conta usa apenas login com Google no momento."
                : "Vincule sua conta Google (mesmo e-mail) para entrar com um toque."}
            </p>
          </div>
        </div>

        {linked ? (
          hasPassword ? (
            <button
              type="button"
              onClick={handleUnlink}
              disabled={busy}
              className="btn btn-ghost btn-sm !text-rose-700"
            >
              {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Unlink className="h-3.5 w-3.5" />}
              Desvincular
            </button>
          ) : (
            <span className="rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-1 text-[11px] font-semibold text-emerald-800">
              Vinculada
            </span>
          )
        ) : (
          canLink && (
            <button type="button" onClick={handleLink} disabled={busy} className="btn btn-outline btn-sm bg-white">
              {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Link2 className="h-3.5 w-3.5" />}
              Vincular Google
            </button>
          )
        )}
      </div>

      {message && (
        <p
          className={`rounded-xl px-3 py-2 text-xs font-medium ${
            message.tone === "ok" ? "bg-emerald-50 text-emerald-900" : "bg-rose-50 text-rose-800"
          }`}
        >
          {message.text}
        </p>
      )}
    </div>
  );
}
