"use client";

import { useEffect, useState } from "react";

export function ConsentBanner({ text }: { text: string }) {
  const [open, setOpen] = useState(false);
  useEffect(() => {
    setOpen(!localStorage.getItem("apnutri-consent"));
  }, []);
  if (!open) return null;

  function choose(value: "all" | "metrics" | "denied") {
    localStorage.setItem("apnutri-consent", value);
    setOpen(false);
    window.location.reload();
  }

  return (
    <div className="fixed inset-x-0 bottom-0 z-50 p-4">
      <div className="card mx-auto max-w-2xl p-5">
        <p className="text-sm leading-relaxed text-[var(--muted)]">
          {text ||
            "Usamos cookies e tags de medição (Google e Meta) para entender o que funciona. Você escolhe o que aceitar."}
        </p>
        <div className="mt-4 flex flex-wrap gap-2">
          <button className="btn btn-primary text-sm" onClick={() => choose("all")}>
            Aceitar tudo
          </button>
          <button className="btn btn-ghost text-sm" onClick={() => choose("metrics")}>
            Só métricas
          </button>
          <button className="btn text-sm" onClick={() => choose("denied")}>
            Recusar
          </button>
        </div>
      </div>
    </div>
  );
}
