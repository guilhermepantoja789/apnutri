"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { ChevronLeft, Eye, EyeOff, Loader2 } from "lucide-react";
import { authClient } from "@/lib/auth-client";
import { track } from "@/components/marketing-tags";
import { LegalLink } from "@/components/legal-link";
import { GoogleSignInButton } from "@/components/google-sign-in-button";
import { getGoogleAuthErrorMessage } from "@/lib/google-auth";
import { DEFAULT_PRIVACY_PATH, DEFAULT_TERMS_PATH } from "@/lib/legal";

export function SignupForm({
  clinicName = "Apnutri",
  logoUrl,
  privacyUrl,
  termsUrl,
  googleEnabled = false,
}: {
  clinicName?: string;
  logoUrl?: string | null;
  privacyUrl?: string;
  termsUrl?: string;
  googleEnabled?: boolean;
}) {
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [consent, setConsent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const oauthErr = getGoogleAuthErrorMessage(params.get("error"), params.get("error_description"));
    if (oauthErr) {
      setError(oauthErr);
    }
  }, []);

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    if (!consent) {
      setError("É preciso aceitar a Política de Privacidade e os Termos de Uso.");
      return;
    }
    setBusy(true);
    try {
      const res = await authClient.signUp.email({
        name,
        email,
        password,
        callbackURL: "/conta",
      });
      if (res.error) {
        setError(res.error.message || "Não foi possível cadastrar");
        return;
      }
      await fetch("/api/account/complete", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ phone, consent: true }),
      });
      track("sign_up", { method: "email" });
      window.location.href = "/conta";
    } catch {
      setError("Erro ao conectar ao servidor. Tente novamente.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="pt-safe pb-safe mx-auto flex min-h-dvh w-full max-w-md flex-col justify-between px-4 py-6 sm:justify-center sm:px-5">
      <div className="safe-top-shield !bg-[var(--paper)]" aria-hidden="true" />
      <div className="flex items-center justify-between pb-4 sm:pb-6">
        <Link
          href="/"
          className="inline-flex min-h-[40px] items-center gap-1 rounded-full pr-3 text-sm font-medium text-[var(--muted)] hover:text-[var(--ink)]"
        >
          <ChevronLeft className="h-4 w-4" />
          Início
        </Link>
        <div className="flex items-center gap-2">
          {logoUrl ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={logoUrl} alt="" className="h-7 w-7 rounded-lg object-cover" />
          ) : (
            <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-[var(--brand)] text-xs font-bold text-white">
              {clinicName.slice(0, 1).toUpperCase()}
            </span>
          )}
          <span className="font-heading text-base text-[var(--ink)]">{clinicName}</span>
        </div>
      </div>

      <div className="my-auto py-2">
        <h1 className="font-heading text-3xl text-[var(--ink)] sm:text-4xl">Criar conta</h1>
        <p className="mt-1 text-sm text-[var(--muted)]">Necessária para agendar e acompanhar suas consultas.</p>

        {googleEnabled && (
          <div className="mt-5 space-y-4">
            <GoogleSignInButton
              label="Continuar com Google"
              callbackURL="/conta"
              errorCallbackURL="/cadastro"
              newUserCallbackURL="/conta/dados?boasVindas=1"
              onError={(msg) => setError(msg)}
            />
            <div className="relative flex items-center justify-center">
              <span className="h-px w-full bg-[color-mix(in_oklab,var(--ink)_10%,transparent)]" />
              <span className="absolute bg-[var(--paper)] px-3 text-[11px] font-medium uppercase tracking-wider text-[var(--muted)]">
                ou cadastre com e-mail
              </span>
            </div>
          </div>
        )}

        <form onSubmit={onSubmit} className={googleEnabled ? "card space-y-3.5 p-5 sm:p-6" : "card mt-5 space-y-3.5 p-5 sm:p-6"}>
          <label className="block space-y-1.5">
            <span className="text-xs font-semibold text-[var(--ink)]">Nome completo</span>
            <input
              className="input"
              required
              autoComplete="name"
              placeholder="Seu nome"
              value={name}
              onChange={(e) => setName(e.target.value)}
            />
          </label>
          <label className="block space-y-1.5">
            <span className="text-xs font-semibold text-[var(--ink)]">E-mail</span>
            <input
              className="input"
              type="email"
              inputMode="email"
              autoComplete="email"
              required
              placeholder="seu@email.com"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
            />
          </label>
          <label className="block space-y-1.5">
            <span className="text-xs font-semibold text-[var(--ink)]">WhatsApp com DDI</span>
            <input
              className="input"
              type="tel"
              inputMode="tel"
              autoComplete="tel"
              placeholder="Ex.: 5511999999999"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
            />
          </label>
          <label className="block space-y-1.5">
            <span className="text-xs font-semibold text-[var(--ink)]">Senha (mínimo 8 caracteres)</span>
            <div className="relative">
              <input
                className="input !pr-11"
                type={showPassword ? "text" : "password"}
                autoComplete="new-password"
                required
                minLength={8}
                placeholder="Crie uma senha segura"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
              />
              <button
                type="button"
                onClick={() => setShowPassword((v) => !v)}
                className="absolute right-2 top-1/2 flex h-9 w-9 -translate-y-1/2 items-center justify-center rounded-full text-[var(--muted)]"
                aria-label={showPassword ? "Ocultar senha" : "Mostrar senha"}
              >
                {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
              </button>
            </div>
          </label>

          <label className="flex cursor-pointer items-start gap-2.5 rounded-2xl bg-[var(--paper)]/70 p-3 text-xs leading-relaxed text-[var(--muted)]">
            <input
              type="checkbox"
              checked={consent}
              onChange={(e) => setConsent(e.target.checked)}
              className="mt-0.5 h-4 w-4 shrink-0 accent-[var(--brand)]"
            />
            <span>
              Li e concordo com a{" "}
              <LegalLink href={privacyUrl} fallback={DEFAULT_PRIVACY_PATH} openInNewTab className="font-medium text-[var(--ink)] underline">
                Política de Privacidade
              </LegalLink>{" "}
              e os{" "}
              <LegalLink href={termsUrl} fallback={DEFAULT_TERMS_PATH} openInNewTab className="font-medium text-[var(--ink)] underline">
                Termos de Uso
              </LegalLink>
              , autorizando o tratamento dos meus dados de saúde e contato.
            </span>
          </label>

          {error && <p className="rounded-xl bg-rose-50 px-3 py-2 text-xs font-medium text-rose-800">{error}</p>}

          <button type="submit" className="btn btn-primary w-full" disabled={busy}>
            {busy ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" />
                Criando conta…
              </>
            ) : (
              "Cadastrar"
            )}
          </button>
        </form>

        <p className="mt-5 text-center text-sm text-[var(--muted)]">
          Já tem conta?{" "}
          <Link href="/entrar" className="font-semibold text-[var(--brand)] underline">
            Entrar
          </Link>
        </p>
      </div>
    </div>
  );
}
