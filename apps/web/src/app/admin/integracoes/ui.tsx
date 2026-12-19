"use client";

import { useState } from "react";
import { Bot, Webhook, CheckCircle2, AlertCircle } from "lucide-react";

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
