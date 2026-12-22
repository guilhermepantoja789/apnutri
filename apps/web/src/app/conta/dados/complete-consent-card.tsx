"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Loader2, ShieldCheck } from "lucide-react";
import { LegalLink } from "@/components/legal-link";
import { DEFAULT_PRIVACY_PATH, DEFAULT_TERMS_PATH } from "@/lib/legal";

export function CompleteConsentCard({
  initialPhone,
  privacyUrl,
  termsUrl,
  isWelcome = false,
}: {
  initialPhone?: string | null;
  privacyUrl?: string;
  termsUrl?: string;
  isWelcome?: boolean;
}) {
  const router = useRouter();
  const [phone, setPhone] = useState(initialPhone || "");
  const [consent, setConsent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [done, setDone] = useState(false);

  if (done) return null;

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    if (!consent) {
      setError("Confirme o aceite da Política de Privacidade e dos Termos de Uso para continuar.");
      return;
    }
    setBusy(true);
    try {
      const res = await fetch("/api/account/complete", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ phone: phone.trim() || undefined, consent: true }),
      });
      const data = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) {
        setError(data.error || "Não foi possível salvar seu consentimento.");
        return;
      }
      setDone(true);
      router.refresh();
    } catch {
      setError("Erro ao conectar ao servidor. Tente novamente.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <form
      onSubmit={onSubmit}
      className="card space-y-3.5 border border-[color-mix(in_oklab,var(--brand)_30%,transparent)] bg-[color-mix(in_oklab,var(--brand)_6%,var(--surface))] p-4 sm:p-5"
    >
      <div className="flex items-start gap-2.5">
        <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[color-mix(in_oklab,var(--brand)_14%,transparent)] text-[var(--brand)]">
          <ShieldCheck className="h-5 w-5" />
        </div>
        <div className="min-w-0 flex-1">
          <h2 className="font-heading break-words text-lg text-[var(--ink)]">
            {isWelcome ? "Boas-vindas! Conclua seu cadastro" : "Confirme seu consentimento LGPD"}
          </h2>
          <p className="text-xs text-[var(--muted)]">
            Registre sua autorização para tratamento dos dados de saúde e, se quiser, informe seu WhatsApp para
            lembretes de consulta.
          </p>
        </div>
      </div>

      {!initialPhone && (
        <label className="block space-y-1">
          <span className="text-xs font-semibold text-[var(--ink)]">WhatsApp com DDI (opcional)</span>
          <input
            className="input bg-white"
            type="tel"
            inputMode="tel"
            autoComplete="tel"
            placeholder="Ex.: 5511999999999"
            value={phone}
            onChange={(e) => setPhone(e.target.value)}
          />
        </label>
      )}

      <label className="flex cursor-pointer items-start gap-2.5 rounded-2xl bg-white/80 p-3 text-xs leading-relaxed text-[var(--muted)]">
        <input
          type="checkbox"
          checked={consent}
          onChange={(e) => setConsent(e.target.checked)}
          className="mt-0.5 h-4 w-4 shrink-0 accent-[var(--brand)]"
        />
        <span>
          Li e concordo com a{" "}
          <LegalLink
            href={privacyUrl}
            fallback={DEFAULT_PRIVACY_PATH}
            openInNewTab
            className="font-medium text-[var(--ink)] underline"
          >
            Política de Privacidade
          </LegalLink>{" "}
          e os{" "}
          <LegalLink
            href={termsUrl}
            fallback={DEFAULT_TERMS_PATH}
            openInNewTab
            className="font-medium text-[var(--ink)] underline"
          >
            Termos de Uso
          </LegalLink>
          , autorizando o tratamento dos meus dados de saúde e contato.
        </span>
      </label>

      {error && <p className="rounded-xl bg-rose-50 px-3 py-2 text-xs font-medium text-rose-800">{error}</p>}

      <button type="submit" className="btn btn-primary btn-sm" disabled={busy}>
        {busy ? (
          <>
            <Loader2 className="h-3.5 w-3.5 animate-spin" />
            Salvando…
          </>
        ) : (
          "Confirmar e salvar"
        )}
      </button>
    </form>
  );
}
