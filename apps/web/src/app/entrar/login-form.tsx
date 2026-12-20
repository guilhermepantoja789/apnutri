"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { ChevronLeft, Eye, EyeOff, Loader2, Mail, MessageCircle, ShieldCheck } from "lucide-react";
import { authClient } from "@/lib/auth-client";
import { track } from "@/components/marketing-tags";
import { LegalLink } from "@/components/legal-link";
import { GoogleSignInButton } from "@/components/google-sign-in-button";
import { getGoogleAuthErrorMessage } from "@/lib/google-auth";
import { DEFAULT_PRIVACY_PATH, DEFAULT_TERMS_PATH } from "@/lib/legal";
import { vibrateLight } from "@/lib/device";

export function LoginForm({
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
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [phone, setPhone] = useState("");
  const [code, setCode] = useState("");
  const [otpSent, setOtpSent] = useState(false);
  const [needs2fa, setNeeds2fa] = useState(false);
  const [useBackupCode, setUseBackupCode] = useState(false);
  const [totpCode, setTotpCode] = useState("");
  const [trustDevice, setTrustDevice] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [mode, setMode] = useState<"email" | "whatsapp">("email");

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    if (params.get("disabled") === "1") {
      setError("Esta conta está desativada. Entre em contato com a clínica para reativar o acesso.");
      return;
    }
    const oauthErr = getGoogleAuthErrorMessage(params.get("error"), params.get("error_description"));
    if (oauthErr) {
      setError(oauthErr);
    }
  }, []);

  async function emailLogin(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    setBusy(true);
    try {
      const res = await authClient.signIn.email({ email, password, callbackURL: "/conta" });
      if (res.error) {
        setError(res.error.message || "Não foi possível entrar");
      } else if ((res.data as { twoFactorRedirect?: boolean } | null)?.twoFactorRedirect) {
        setNeeds2fa(true);
        setTotpCode("");
      } else {
        window.location.href = "/conta";
      }
    } catch {
      setError("Erro ao conectar ao servidor. Tente novamente.");
    } finally {
      setBusy(false);
    }
  }

  async function verifyTwoFactor(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    const cleaned = totpCode.trim();
    if (!cleaned) {
      setError(useBackupCode ? "Informe um código de recuperação." : "Informe o código de 6 dígitos do autenticador.");
      return;
    }
    setBusy(true);
    try {
      const res = useBackupCode
        ? await authClient.twoFactor.verifyBackupCode({ code: cleaned, trustDevice })
        : await authClient.twoFactor.verifyTotp({ code: cleaned, trustDevice });
      if (res.error) {
        setError(res.error.message || "Código inválido. Verifique e tente novamente.");
      } else {
        window.location.href = "/conta";
      }
    } catch {
      setError("Erro ao validar a autenticação em dois fatores. Tente novamente.");
    } finally {
      setBusy(false);
    }
  }

  async function sendOtp(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    setBusy(true);
    try {
      const res = await fetch("/api/auth/whatsapp/start", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ phone }),
      });
      const data = await res.json();
      if (!res.ok) setError(data.error || "Falha ao enviar código");
      else setOtpSent(true);
    } finally {
      setBusy(false);
    }
  }

  async function verifyOtp(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    setBusy(true);
    try {
      const res = await fetch("/api/auth/whatsapp/verify", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ phone, code }),
      });
      const data = await res.json();
      if (!res.ok) setError(data.error || "Código inválido");
      else {
        track("login", { method: "whatsapp" });
        window.location.href = data.redirect || "/conta";
      }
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
        <h1 className="font-heading text-3xl text-[var(--ink)] sm:text-4xl">Entrar</h1>
        <p className="mt-1 text-sm text-[var(--muted)]">Acesse seu plano alimentar, consultas e mensagens.</p>

        {!needs2fa && googleEnabled && (
          <div className="mt-5 space-y-4">
            <GoogleSignInButton
              label="Entrar com Google"
              callbackURL="/conta"
              errorCallbackURL="/entrar"
              newUserCallbackURL="/conta/dados?boasVindas=1"
              onError={(msg) => setError(msg)}
            />
            <div className="relative flex items-center justify-center">
              <span className="h-px w-full bg-[color-mix(in_oklab,var(--ink)_10%,transparent)]" />
              <span className="absolute bg-[var(--paper)] px-3 text-[11px] font-medium uppercase tracking-wider text-[var(--muted)]">
                ou
              </span>
            </div>
          </div>
        )}

        {!needs2fa && (
          <div className={googleEnabled ? "segmented" : "segmented mt-5"} role="tablist" aria-label="Método de acesso">
            <button
              type="button"
              role="tab"
              aria-selected={mode === "email"}
              data-active={mode === "email"}
              className="segmented-item"
              onClick={() => {
                vibrateLight(8);
                setMode("email");
                setError("");
              }}
            >
              <Mail className="h-4 w-4" />
              <span>E-mail</span>
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={mode === "whatsapp"}
              data-active={mode === "whatsapp"}
              className="segmented-item"
              onClick={() => {
                vibrateLight(8);
                setMode("whatsapp");
                setError("");
              }}
            >
              <MessageCircle className="h-4 w-4" />
              <span>WhatsApp</span>
            </button>
          </div>
        )}

        {needs2fa ? (
          <form onSubmit={verifyTwoFactor} className="card mt-5 space-y-4 p-5 sm:p-6">
            <div className="flex items-center gap-2.5">
              <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[color-mix(in_oklab,var(--brand)_12%,transparent)] text-[var(--brand)]">
                <ShieldCheck className="h-5 w-5" />
              </div>
              <div>
                <p className="text-sm font-semibold text-[var(--ink)]">Verificação em dois fatores</p>
                <p className="text-xs text-[var(--muted)]">
                  {useBackupCode
                    ? "Digite um código de recuperação salvo."
                    : "Informe o código de 6 dígitos do autenticador."}
                </p>
              </div>
            </div>
            <input
              className="input text-center font-mono text-lg tracking-[0.25em]"
              required
              autoFocus
              inputMode={useBackupCode ? "text" : "numeric"}
              autoComplete="one-time-code"
              placeholder={useBackupCode ? "Código de recuperação" : "000000"}
              value={totpCode}
              onChange={(e) => setTotpCode(e.target.value)}
            />
            <label className="flex min-h-[38px] items-center gap-2.5 text-xs text-[var(--muted)]">
              <input
                type="checkbox"
                checked={trustDevice}
                onChange={(e) => setTrustDevice(e.target.checked)}
                className="h-4 w-4 accent-[var(--brand)]"
              />
              Confiar neste dispositivo por 30 dias
            </label>
            {error && <p className="rounded-xl bg-rose-50 px-3 py-2 text-xs font-medium text-rose-800">{error}</p>}
            <button type="submit" className="btn btn-primary w-full" disabled={busy}>
              {busy ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  Validando…
                </>
              ) : (
                "Confirmar código"
              )}
            </button>
            <div className="flex items-center justify-between pt-1 text-xs text-[var(--muted)]">
              <button
                type="button"
                className="underline"
                onClick={() => {
                  setUseBackupCode((v) => !v);
                  setTotpCode("");
                  setError("");
                }}
              >
                {useBackupCode ? "Usar autenticador" : "Código de recuperação"}
              </button>
              <button
                type="button"
                className="underline"
                onClick={() => {
                  setNeeds2fa(false);
                  setUseBackupCode(false);
                  setTotpCode("");
                  setError("");
                }}
              >
                Voltar
              </button>
            </div>
          </form>
        ) : mode === "email" ? (
          <form onSubmit={emailLogin} className="card mt-5 space-y-3.5 p-5 sm:p-6">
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
              <span className="text-xs font-semibold text-[var(--ink)]">Senha</span>
              <div className="relative">
                <input
                  className="input !pr-11"
                  type={showPassword ? "text" : "password"}
                  autoComplete="current-password"
                  required
                  placeholder="••••••••"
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
            {error && <p className="rounded-xl bg-rose-50 px-3 py-2 text-xs font-medium text-rose-800">{error}</p>}
            <button type="submit" className="btn btn-primary w-full" disabled={busy}>
              {busy ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  Entrando…
                </>
              ) : (
                "Entrar"
              )}
            </button>
          </form>
        ) : (
          <form onSubmit={otpSent ? verifyOtp : sendOtp} className="card mt-5 space-y-3.5 p-5 sm:p-6">
            <label className="block space-y-1.5">
              <span className="text-xs font-semibold text-[var(--ink)]">WhatsApp com DDI</span>
              <input
                className="input"
                type="tel"
                inputMode="tel"
                autoComplete="tel"
                required
                placeholder="Ex.: 5511999999999"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
              />
            </label>
            {otpSent && (
              <label className="block space-y-1.5">
                <span className="text-xs font-semibold text-[var(--ink)]">Código de 6 dígitos</span>
                <input
                  className="input text-center font-mono text-lg tracking-[0.25em]"
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  required
                  placeholder="000000"
                  value={code}
                  onChange={(e) => setCode(e.target.value)}
                />
              </label>
            )}
            {error && <p className="rounded-xl bg-rose-50 px-3 py-2 text-xs font-medium text-rose-800">{error}</p>}
            <button type="submit" className="btn btn-primary w-full" disabled={busy}>
              {busy ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  Aguarde…
                </>
              ) : otpSent ? (
                "Validar código"
              ) : (
                "Enviar código no WhatsApp"
              )}
            </button>
          </form>
        )}

        <p className="mt-5 text-center text-sm text-[var(--muted)]">
          Novo por aqui?{" "}
          <Link href="/cadastro" className="font-semibold text-[var(--brand)] underline">
            Criar conta
          </Link>
        </p>
      </div>

      <p className="pt-4 text-center text-[11px] leading-relaxed text-[var(--muted)]">
        Ao entrar, você concorda com nossa{" "}
        <LegalLink href={privacyUrl} fallback={DEFAULT_PRIVACY_PATH} className="underline hover:text-[var(--ink)]">
          Política de Privacidade
        </LegalLink>{" "}
        e nossos{" "}
        <LegalLink href={termsUrl} fallback={DEFAULT_TERMS_PATH} className="underline hover:text-[var(--ink)]">
          Termos de Uso
        </LegalLink>
        .
      </p>
    </div>
  );
}
