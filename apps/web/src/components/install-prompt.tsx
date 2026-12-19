"use client";

import { useEffect, useState } from "react";

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
}

export function InstallPrompt({ name }: { name: string }) {
  const [deferred, setDeferred] = useState<BeforeInstallPromptEvent | null>(null);
  const [showAndroid, setShowAndroid] = useState(false);
  const [showIosHint, setShowIosHint] = useState(false);

  useEffect(() => {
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
  }, []);

  if (showAndroid && deferred) {
    return (
      <div className="fixed bottom-20 right-4 z-40 flex items-center gap-2">
        <button
          className="btn btn-primary text-sm shadow-lg"
          onClick={async () => {
            await deferred.prompt();
            setShowAndroid(false);
          }}
        >
          Instalar {name}
        </button>
        <button
          className="rounded-full bg-white px-2.5 py-1 text-xs shadow"
          onClick={() => {
            localStorage.setItem("apnutri_install_dismissed", "1");
            setShowAndroid(false);
          }}
        >
          ×
        </button>
      </div>
    );
  }

  if (showIosHint) {
    return (
      <div className="fixed inset-x-4 bottom-20 z-40 mx-auto max-w-md card p-4 text-xs shadow-xl">
        <div className="flex items-start justify-between gap-2">
          <div>
            <p className="font-semibold">Instale o {name} no iPhone</p>
            <p className="mt-1 text-[var(--muted)]">
              Toque em <strong>Compartilhar</strong> (ícone ↑) no Safari e depois em{" "}
              <strong>Adicionar à Tela de Início</strong> para acesso offline e notificações.
            </p>
          </div>
          <button
            className="text-base"
            onClick={() => {
              localStorage.setItem("apnutri_install_dismissed", "1");
              setShowIosHint(false);
            }}
          >
            ×
          </button>
        </div>
      </div>
    );
  }

  return null;
}
