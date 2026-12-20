"use client";

import Link from "next/link";
import { RefreshCw, UtensilsCrossed, WifiOff } from "lucide-react";

export default function OfflinePage() {
  return (
    <div className="pt-safe pb-safe mx-auto flex min-h-dvh max-w-md flex-col items-center justify-center px-5 py-10 text-center">
      <div className="safe-top-shield !bg-[var(--paper)]" aria-hidden="true" />
      <div className="card w-full p-7 space-y-5">
        <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-amber-50 text-amber-700">
          <WifiOff className="h-7 w-7" />
        </div>
        <div>
          <h1 className="font-heading text-3xl text-[var(--ink)]">Você está offline</h1>
          <p className="mt-2 text-sm leading-relaxed text-[var(--muted)]">
            Sem sinal de internet no momento. O app continua instalado e seu plano salvo em cache segue disponível.
          </p>
        </div>
        <div className="flex flex-col gap-2.5">
          <button
            type="button"
            onClick={() => window.location.reload()}
            className="btn btn-primary w-full"
          >
            <RefreshCw className="h-4 w-4" />
            Tentar novamente
          </button>
          <Link href="/conta/plano" className="btn btn-ghost w-full">
            <UtensilsCrossed className="h-4 w-4" />
            Abrir Meu Plano (cache)
          </Link>
        </div>
      </div>
    </div>
  );
}
