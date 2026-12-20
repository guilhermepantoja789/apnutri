"use client";

import { useEffect, useState } from "react";
import { Cookie } from "lucide-react";
import { LegalLink } from "@/components/legal-link";
import { DEFAULT_PRIVACY_PATH, DEFAULT_TERMS_PATH } from "@/lib/legal";

export function ConsentBanner({
  text,
  privacyUrl,
  termsUrl,
}: {
  text: string;
  privacyUrl?: string;
  termsUrl?: string;
}) {
  const [open, setOpen] = useState(false);

  useEffect(() => {
    setOpen(!localStorage.getItem("apnutri-consent"));
  }, []);

  if (!open) return null;

  function choose(value: "all" | "metrics" | "denied") {
    localStorage.setItem("apnutri-consent", value);
    window.dispatchEvent(new Event("apnutri-consent-updated"));
    setOpen(false);
    window.location.reload();
  }

  return (
    <div className="hide-on-keyboard fixed inset-x-0 bottom-0 z-50 px-3 pb-[calc(0.75rem+env(safe-area-inset-bottom,0px))] sm:p-4">
      <div className="card animate-sheet-up mx-auto max-w-xl p-4 shadow-2xl sm:p-5">
        <div className="flex items-start gap-3">
          <div className="hidden h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[color-mix(in_oklab,var(--brand)_12%,transparent)] text-[var(--brand)] sm:flex">
            <Cookie className="h-4 w-4" />
          </div>
          <div className="min-w-0 flex-1">
            <p className="text-xs leading-relaxed text-[var(--muted)] sm:text-sm">
              {text ||
                "Usamos cookies e tags de medição (Google e Meta) para entender o que funciona. Você escolhe o que aceitar."}{" "}
              Consulte nossa{" "}
              <LegalLink href={privacyUrl} fallback={DEFAULT_PRIVACY_PATH} className="font-medium text-[var(--ink)] underline">
                Política de Privacidade
              </LegalLink>{" "}
              e{" "}
              <LegalLink href={termsUrl} fallback={DEFAULT_TERMS_PATH} className="font-medium text-[var(--ink)] underline">
                Termos de Uso
              </LegalLink>
              .
            </p>
            <div className="mt-3 grid grid-cols-3 gap-2 sm:flex sm:flex-wrap">
              <button type="button" className="btn btn-primary btn-sm col-span-3 sm:col-span-1" onClick={() => choose("all")}>
                Aceitar tudo
              </button>
              <button type="button" className="btn btn-ghost btn-sm col-span-2 sm:col-span-1" onClick={() => choose("metrics")}>
                Só métricas
              </button>
              <button type="button" className="btn btn-outline btn-sm col-span-1" onClick={() => choose("denied")}>
                Recusar
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
