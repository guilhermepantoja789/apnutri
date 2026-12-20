"use client";

import { useState } from "react";
import { Check, Copy } from "lucide-react";
import { vibrateLight } from "@/lib/device";

export function PixCopyBox({ payload }: { payload: string }) {
  const [copied, setCopied] = useState(false);

  async function copy() {
    vibrateLight(14);
    try {
      await navigator.clipboard.writeText(payload);
      setCopied(true);
      setTimeout(() => setCopied(false), 3000);
    } catch {
      const ta = document.createElement("textarea");
      ta.value = payload;
      document.body.appendChild(ta);
      ta.select();
      document.execCommand("copy");
      document.body.removeChild(ta);
      setCopied(true);
      setTimeout(() => setCopied(false), 3000);
    }
  }

  return (
    <div className="space-y-2.5">
      <button type="button" onClick={copy} className="btn btn-primary w-full">
        {copied ? (
          <>
            <Check className="h-4 w-4" />
            <span>Código Pix copiado!</span>
          </>
        ) : (
          <>
            <Copy className="h-4 w-4" />
            <span>Copiar código Pix (Copia e Cola)</span>
          </>
        )}
      </button>
      <details className="rounded-2xl border border-[color-mix(in_oklab,var(--ink)_8%,transparent)] bg-[var(--paper)]/60 p-3 text-xs">
        <summary className="cursor-pointer font-semibold text-[var(--muted)]">Ver código completo</summary>
        <p className="mt-2 break-all font-mono text-[11px] text-[var(--ink)] select-all">{payload}</p>
      </details>
    </div>
  );
}
