"use client";

import { useState } from "react";
import { Bot, Webhook, CheckCircle2, AlertCircle, Plus } from "lucide-react";
import { saveWebhookEndpoint } from "@/app/admin/actions";
import { ResponsiveDialog } from "@/components/ui/responsive-dialog";
import { FormField } from "@/components/admin/form-controls";

export function IntegrationTestButtons() {
  const [result, setResult] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, setBusy] = useState<string | null>(null);

  async function testAi() {
    setBusy("ai");
    setResult(null);
    try {
      const res = await fetch("/api/admin/ai/test", { method: "POST" });
      const data = await res.json();
      setResult({
        ok: Boolean(data.ok),
        text: data.ok
          ? `IA operacional (${data.provider} / ${data.model}): ${data.reply}`
          : `Erro IA: ${data.error || "verifique AI_API_KEY / GEMINI_API_KEY no .env"}`,
      });
    } catch (err) {
      setResult({ ok: false, text: err instanceof Error ? err.message : "Erro ao testar IA." });
    } finally {
      setBusy(null);
    }
  }

  async function testWebhook() {
    setBusy("webhook");
    setResult(null);
    try {
      const res = await fetch("/api/admin/webhooks/test", { method: "POST" });
      setResult({
        ok: res.ok,
        text: res.ok
          ? "Evento test.ping enfileirado no worker para os webhooks ativos!"
          : "Erro ao enfileirar webhook de teste.",
      });
    } catch (err) {
      setResult({ ok: false, text: err instanceof Error ? err.message : "Erro ao testar webhooks." });
    } finally {
      setBusy(null);
    }
  }

  return (
    <div className="card space-y-3 p-4">
      <div className="flex flex-wrap items-center gap-2.5">
        <button type="button" className="btn btn-primary btn-sm" disabled={busy !== null} onClick={testAi}>
          <Bot className="h-4 w-4" />
          {busy === "ai" ? "Testando IA…" : "Testar conexão com IA"}
        </button>
        <button type="button" className="btn btn-ghost btn-sm" disabled={busy !== null} onClick={testWebhook}>
          <Webhook className="h-4 w-4" />
          {busy === "webhook" ? "Enviando…" : "Disparar webhook de teste (n8n)"}
        </button>
      </div>

      {result && (
        <div
          className={`flex items-start gap-2 rounded-xl border px-3 py-2 text-xs font-medium ${
            result.ok
              ? "border-emerald-200 bg-emerald-50 text-emerald-900"
              : "border-rose-200 bg-rose-50 text-rose-900"
          }`}
        >
          {result.ok ? (
            <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
          ) : (
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-600" />
          )}
          <span>{result.text}</span>
        </div>
      )}
    </div>
  );
}

export function AddWebhookButton() {
  const [open, setOpen] = useState(false);

  return (
    <>
      <button type="button" onClick={() => setOpen(true)} className="btn btn-primary btn-sm">
        <Plus className="h-4 w-4" />
        Adicionar webhook
      </button>

      <ResponsiveDialog
        open={open}
        onClose={() => setOpen(false)}
        size="md"
        title="Novo webhook de eventos"
        description="Envie eventos assinados via HMAC-SHA256 (X-Apnutri-Signature) para n8n, Make ou Zapier."
      >
        <form action={saveWebhookEndpoint} onSubmit={() => setOpen(false)} className="space-y-4">
          <FormField label="Nome" required>
            <input className="input" name="name" placeholder="Ex.: n8n Produção" required />
          </FormField>

          <FormField label="URL de destino" required>
            <input className="input" name="url" type="url" placeholder="https://n8n.seudominio.com/webhook/apnutri" required />
          </FormField>

          <FormField
            label="Eventos"
            hint="Separados por vírgula ou * para todos (appointment.created, payment.paid, mealplan.published…)"
          >
            <input className="input" name="events" defaultValue="*" />
          </FormField>

          <FormField label="Secret HMAC" hint="Deixe vazio para gerar automaticamente.">
            <input className="input font-mono text-xs" name="secret" placeholder="Opcional" />
          </FormField>

          <div className="flex items-center justify-end gap-2 pt-2">
            <button type="button" className="btn btn-ghost btn-sm" onClick={() => setOpen(false)}>
              Cancelar
            </button>
            <button type="submit" className="btn btn-primary btn-sm">
              Salvar webhook
            </button>
          </div>
        </form>
      </ResponsiveDialog>
    </>
  );
}
