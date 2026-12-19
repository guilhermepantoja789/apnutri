"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import QRCode from "qrcode";
import { ShieldCheck, ShieldAlert, Copy, Check } from "lucide-react";
import { authClient } from "@/lib/auth-client";
import { FormField } from "@/components/admin/form-controls";
import { InlineNotice, SectionCard, StatusBadge } from "@/components/admin/ui";

export default function SegurancaClient({
  twoFactorEnabled,
  email,
}: {
  twoFactorEnabled: boolean;
  email: string;
}) {
  const router = useRouter();
  const [password, setPassword] = useState("");
  const [uri, setUri] = useState("");
  const [qrUrl, setQrUrl] = useState("");
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<{ ok: boolean; text: string } | null>(null);
  const [copied, setCopied] = useState(false);

  async function enable() {
    if (!password) {
      setFeedback({ ok: false, text: "Informe sua senha atual para gerar o QR Code." });
      return;
    }
    setBusy(true);
    setFeedback(null);
    try {
      const res = await authClient.twoFactor.enable({ password });
      if (res.error) {
        setFeedback({ ok: false, text: res.error.message || "Não foi possível gerar o 2FA." });
      } else {
        const totpURI = (res.data as { totpURI?: string })?.totpURI || "";
        setUri(totpURI);
        if (totpURI) {
          const dataUrl = await QRCode.toDataURL(totpURI, { margin: 1, width: 220 });
          setQrUrl(dataUrl);
        }
        setFeedback({
          ok: true,
          text: "Escaneie o QR Code no seu aplicativo autenticador (Google Authenticator, Authy, 1Password) e informe o código de 6 dígitos abaixo.",
        });
      }
    } finally {
      setBusy(false);
    }
  }

  async function verify() {
    if (!code.trim()) {
      setFeedback({ ok: false, text: "Digite o código de 6 dígitos gerado pelo aplicativo." });
      return;
    }
    setBusy(true);
    setFeedback(null);
    try {
      const res = await authClient.twoFactor.verifyTotp({ code: code.trim() });
      if (res.error) {
        setFeedback({ ok: false, text: res.error.message || "Código inválido. Tente novamente." });
      } else {
        setUri("");
        setQrUrl("");
        setCode("");
        setPassword("");
        setFeedback({ ok: true, text: "2FA ativado com sucesso na sua conta!" });
        router.refresh();
      }
    } finally {
      setBusy(false);
    }
  }

  async function disable() {
    if (!password) {
      setFeedback({ ok: false, text: "Informe sua senha atual para desativar o 2FA." });
      return;
    }
    setBusy(true);
    setFeedback(null);
    try {
      const res = await authClient.twoFactor.disable({ password });
      if (res.error) {
        setFeedback({ ok: false, text: res.error.message || "Não foi possível desativar o 2FA." });
      } else {
        setPassword("");
        setFeedback({ ok: true, text: "2FA desativado nesta conta." });
        router.refresh();
      }
    } finally {
      setBusy(false);
    }
  }

  async function copyUri() {
    if (!uri) return;
    await navigator.clipboard.writeText(uri);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  }

  return (
    <div className="grid gap-6 lg:grid-cols-[1fr_340px]">
      <SectionCard
        title="Autenticação em Dois Fatores (2FA TOTP)"
        description={`Conta atual: ${email}`}
        actions={
          <StatusBadge tone={twoFactorEnabled ? "success" : "warning"} dot>
            {twoFactorEnabled ? "2FA Ativo" : "2FA Desativado"}
          </StatusBadge>
        }
      >
        <div className="space-y-5">
          {feedback && (
            <InlineNotice tone={feedback.ok ? "success" : "danger"}>{feedback.text}</InlineNotice>
          )}

          {twoFactorEnabled ? (
            <div className="space-y-4">
              <div className="flex items-start gap-3 rounded-2xl border border-emerald-200 bg-emerald-50/70 p-4 text-emerald-950">
                <ShieldCheck className="mt-0.5 h-5 w-5 shrink-0 text-emerald-600" />
                <div className="space-y-1 text-xs">
                  <p className="text-sm font-semibold">Sua conta está protegida com 2FA</p>
                  <p>
                    Um código temporário será solicitado ao entrar no painel administrativo. Para desativar, confirme
                    sua senha abaixo.
                  </p>
                </div>
              </div>

              <FormField label="Confirme sua senha para desativar o 2FA">
                <input
                  className="input max-w-md"
                  type="password"
                  placeholder="Sua senha atual"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                />
              </FormField>

              <button type="button" onClick={disable} disabled={busy} className="btn btn-danger btn-sm">
                {busy ? "Desativando…" : "Desativar 2FA"}
              </button>
            </div>
          ) : (
            <div className="space-y-5">
              <div className="space-y-3 rounded-2xl border border-[color-mix(in_oklab,var(--ink)_8%,transparent)] bg-[var(--paper)]/50 p-4">
                <p className="text-xs font-bold uppercase tracking-wider text-[var(--muted)]">Passo 1 · Gerar chave</p>
                <FormField label="Confirme sua senha atual">
                  <input
                    className="input max-w-md"
                    type="password"
                    placeholder="Digite sua senha"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                  />
                </FormField>
                <button type="button" onClick={enable} disabled={busy} className="btn btn-primary btn-sm">
                  {busy ? "Gerando…" : "Gerar QR Code 2FA"}
                </button>
              </div>

              {uri && (
                <div className="space-y-4 rounded-2xl border border-[color-mix(in_oklab,var(--brand)_25%,transparent)] bg-white p-4">
                  <p className="text-xs font-bold uppercase tracking-wider text-[var(--brand)]">
                    Passo 2 · Escanear e confirmar
                  </p>
                  <div className="flex flex-col items-start gap-4 sm:flex-row sm:items-center">
                    {qrUrl && (
                      <div className="rounded-xl border bg-white p-2 shadow-sm">
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img src={qrUrl} alt="QR Code TOTP 2FA" className="h-44 w-44" />
                      </div>
                    )}
                    <div className="min-w-0 flex-1 space-y-2">
                      <p className="text-xs text-[var(--muted)]">
                        Abra o Google Authenticator, Authy ou 1Password e leia o QR Code ao lado. Se preferir, copie a
                        URI abaixo:
                      </p>
                      <div className="rounded-xl bg-[var(--paper)] p-2 font-mono text-[11px] break-all">{uri}</div>
                      <button type="button" onClick={copyUri} className="btn btn-ghost btn-sm">
                        {copied ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                        {copied ? "URI copiada" : "Copiar URI"}
                      </button>
                    </div>
                  </div>

                  <div className="flex flex-col gap-2 pt-2 sm:flex-row sm:items-end">
                    <FormField label="Código de 6 dígitos" className="max-w-xs flex-1">
                      <input
                        className="input font-mono text-base tracking-widest"
                        placeholder="000000"
                        maxLength={8}
                        value={code}
                        onChange={(e) => setCode(e.target.value)}
                      />
                    </FormField>
                    <button type="button" onClick={verify} disabled={busy} className="btn btn-primary btn-sm">
                      {busy ? "Validando…" : "Confirmar e ativar 2FA"}
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      </SectionCard>

      <SectionCard title="Boas Práticas de Segurança" description="Camadas recomendadas para produção.">
        <div className="space-y-3 text-xs text-[var(--muted)]">
          <div className="flex items-start gap-2.5 rounded-xl bg-[var(--paper)]/70 p-3">
            <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-[var(--brand)]" />
            <p>
              <strong className="text-[var(--ink)]">2FA obrigatório para admins:</strong> protege prontuários, medidas
              e dados sensíveis de saúde (LGPD).
            </p>
          </div>
          <div className="flex items-start gap-2.5 rounded-xl bg-[var(--paper)]/70 p-3">
            <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
            <p>
              <strong className="text-[var(--ink)]">Cloudflare Access:</strong> em produção, você pode adicionar uma
              política Zero Trust na rota <code>/admin</code> como camada extra.
            </p>
          </div>
        </div>
      </SectionCard>
    </div>
  );
}
