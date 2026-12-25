"use client";

import { useEffect, useState } from "react";
import { usePathname } from "next/navigation";
import { Download, PlusSquare, Share, Smartphone, X } from "lucide-react";

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
}

export function InstallPrompt({ name, logoUrl }: { name: string; logoUrl?: string | null }) {
  const pathname = usePathname() || "/";
  const isHiddenRoute =
    pathname.startsWith("/admin") ||
    pathname.startsWith("/entrar") ||
    pathname.startsWith("/cadastro") ||
    pathname.startsWith("/conta/chat");
  const isPatientRoute = pathname.startsWith("/conta");

  const [deferred, setDeferred] = useState<BeforeInstallPromptEvent | null>(null);
  const [showAndroid, setShowAndroid] = useState(false);
  const [showIosHint, setShowIosHint] = useState(false);
  const [hasConsentDecision, setHasConsentDecision] = useState(false);

  useEffect(() => {
    setHasConsentDecision(Boolean(localStorage.getItem("apnutri-consent")));
    const onStorage = () => setHasConsentDecision(Boolean(localStorage.getItem("apnutri-consent")));
    window.addEventListener("apnutri-consent-updated", onStorage);
    return () => window.removeEventListener("apnutri-consent-updated", onStorage);
  }, []);

  useEffect(() => {
    if (isHiddenRoute) return;

    const isStandalone =
      window.matchMedia("(display-mode: standalone)").matches ||
      (window.navigator as Navigator & { standalone?: boolean }).standalone === true;
    if (isStandalone) return;

    const dismissed = localStorage.getItem("apnutri_install_dismissed");
    if (dismissed) return;

    const ua = navigator.userAgent.toLowerCase();
    const isIos = /iphone|ipad|ipod/.test(ua) && !("beforeinstallprompt" in window);
    if (isIos) {
      setShowIosHint(true);
    }

    const handler = (e: Event) => {
      e.preventDefault();
      setDeferred(e as BeforeInstallPromptEvent);
      setShowAndroid(true);
    };
    window.addEventListener("beforeinstallprompt", handler);
    return () => window.removeEventListener("beforeinstallprompt", handler);
  }, [isHiddenRoute]);

  if (isHiddenRoute || !hasConsentDecision) return null;

  function dismiss() {
    localStorage.setItem("apnutri_install_dismissed", "1");
    setShowAndroid(false);
    setShowIosHint(false);
  }

  // Sit cleanly above the bottom tab bar on /conta/*, or above safe-area bottom on public pages
  const bottomOffsetClass = isPatientRoute
    ? "bottom-[calc(4.75rem+env(safe-area-inset-bottom,0px))] md:bottom-5"
    : "bottom-[calc(5.25rem+env(safe-area-inset-bottom,0px))] sm:bottom-5";

  if (showAndroid && deferred) {
    return (
      <div className={`hide-on-keyboard fixed inset-x-3 ${bottomOffsetClass} z-40 mx-auto max-w-md animate-sheet-up md:left-auto md:right-5`}>
        <div className="card flex items-center gap-3 p-3.5 shadow-xl">
          {logoUrl ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={logoUrl} alt="" className="h-10 w-10 shrink-0 rounded-xl object-cover shadow-sm" />
          ) : (
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[color-mix(in_oklab,var(--brand)_12%,transparent)] text-[var(--brand)]">
              <Smartphone className="h-5 w-5" />
            </div>
          )}
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-semibold text-[var(--ink)]">Instalar {name}</p>
            <p className="truncate text-xs text-[var(--muted)]">Acesso em tela cheia e modo offline</p>
          </div>
          <button
            type="button"
            className="btn btn-primary btn-sm shrink-0"
            onClick={async () => {
              await deferred.prompt();
              setShowAndroid(false);
            }}
          >
            <Download className="h-3.5 w-3.5" />
            Instalar
          </button>
          <button
            type="button"
            onClick={dismiss}
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-[var(--muted)] hover:bg-[var(--paper)]"
            aria-label="Dispensar aviso de instalação"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      </div>
    );
  }

  if (showIosHint) {
    return (
      <div className={`hide-on-keyboard fixed inset-x-3 ${bottomOffsetClass} z-40 mx-auto max-w-md animate-sheet-up`}>
        <div className="card p-4 shadow-xl">
          <div className="flex items-start justify-between gap-3">
            <div className="flex min-w-0 flex-1 items-start gap-3">
              {logoUrl ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={logoUrl} alt="" className="h-10 w-10 shrink-0 rounded-xl object-cover shadow-sm" />
              ) : (
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[color-mix(in_oklab,var(--brand)_12%,transparent)] text-[var(--brand)]">
                  <Smartphone className="h-5 w-5" />
                </div>
              )}
              <div className="min-w-0 flex-1 text-xs leading-relaxed">
                <p className="break-words text-sm font-semibold text-[var(--ink)]">Instale o {name} no iPhone</p>
                <p className="mt-1 text-[var(--muted)]">
                  Toque em{" "}
                  <span className="inline-flex items-center gap-0.5 rounded bg-[var(--paper)] px-1.5 py-0.5 font-semibold text-[var(--ink)]">
                    <Share className="h-3 w-3" /> Compartilhar
                  </span>{" "}
                  no Safari e depois em{" "}
                  <span className="inline-flex items-center gap-0.5 rounded bg-[var(--paper)] px-1.5 py-0.5 font-semibold text-[var(--ink)]">
                    <PlusSquare className="h-3 w-3" /> Tela de Início
                  </span>
                  .
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={dismiss}
              className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-[var(--muted)] hover:bg-[var(--paper)]"
              aria-label="Fechar dica de instalação"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>
      </div>
    );
  }

  return null;
}
