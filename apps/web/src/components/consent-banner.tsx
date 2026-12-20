"use client";

import { useEffect, useState } from "react";
import { usePathname } from "next/navigation";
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
  const pathname = usePathname() || "/";
  const [open, setOpen] = useState(false);
  const [hasChoice, setHasChoice] = useState(false);

  const isClinicalOrAdmin = pathname.startsWith("/conta") || pathname.startsWith("/admin");

  useEffect(() => {
    const stored = localStorage.getItem("apnutri-consent");
    setHasChoice(Boolean(stored));
    setOpen(!stored);
  }, []);

  if (isClinicalOrAdmin) return null;

  function choose(value: "all" | "metrics" | "denied") {
    localStorage.setItem("apnutri-consent", value);
    window.dispatchEvent(new Event("apnutri-consent-updated"));
    setHasChoice(true);
    setOpen(false);
    window.location.reload();
  }

  if (!open) {
    if (!hasChoice) return null;
    return (
      <button
        type="button"
        onClick={() => setOpen(true)}
        aria-label="Gerenciar preferências de cookies"
        className="hide-on-keyboard fixed bottom-3 left-3 z-40 inline-flex items-center gap-1.5 rounded-full border border-[color-mix(in_oklab,var(--ink)_12%,transparent)] bg-[var(--surface)]/90 px-3 py-1.5 text-[11px] font-medium text-[var(--muted)] shadow-sm backdrop-blur transition hover:text-[var(--ink)]"
      >
        <Cookie className="h-3.5 w-3.5" />
        Cookies
      </button>
    );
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
                "Usamos cookies e tags de medição (Google e Meta) apenas nas páginas públicas. Você escolhe o que aceitar e pode revogar a qualquer momento."}{" "}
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
