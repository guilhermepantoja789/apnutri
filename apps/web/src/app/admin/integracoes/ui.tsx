"use client";

import { useState } from "react";

export function IntegrationTestButtons() {
  const [result, setResult] = useState("");
  const [busy, setBusy] = useState(false);

  async function testAi() {
    setBusy(true);
    setResult("Testando conexão com IA…");
    try {
      const res = await fetch("/api/admin/ai/test", { method: "POST" });
      const data = await res.json();
      setResult(data.ok ? `IA OK (${data.provider} / ${data.model}): ${data.reply}` : `Erro IA: ${data.error}`);
    } finally {
      setBusy(false);
    }
  }

  async function testWebhook() {
    setBusy(true);
    setResult("Enfileirando evento test.ping para webhooks…");
    try {
      const res = await fetch("/api/admin/webhooks/test", { method: "POST" });
      setResult(res.ok ? "Evento test.ping enfileirado no worker!" : "Erro ao enfileirar webhook.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="card p-4 flex flex-wrap items-center gap-3">
      <button type="button" className="btn btn-primary text-sm" disabled={busy} onClick={testAi}>
        Testar IA (Gemini 3.8 Flash)
      </button>
      <button type="button" className="btn btn-ghost text-sm" disabled={busy} onClick={testWebhook}>
        Disparar webhook de teste (n8n)
      </button>
      {result && <p className="text-xs font-medium text-[var(--brand)]">{result}</p>}
    </div>
  );
}
