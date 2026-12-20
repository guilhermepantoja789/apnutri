"use client";

import { useState } from "react";
import { AlertTriangle, Trash2, X } from "lucide-react";
import { deleteMyAccount } from "@/app/conta/actions";

export function DeleteAccountButton() {
  const [open, setOpen] = useState(false);

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="btn btn-sm border border-rose-200 bg-rose-50 text-rose-800 hover:bg-rose-100"
      >
        <Trash2 className="h-4 w-4" />
        Excluir minha conta (LGPD)
      </button>

      {open && (
        <div
          className="fixed inset-0 z-50 flex items-end justify-center sm:items-center sm:p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Confirmar exclusão de conta"
        >
          <div
            className="fixed inset-0 bg-black/45 backdrop-blur-[2px] animate-fade-in"
            onClick={() => setOpen(false)}
            aria-hidden="true"
          />
          <div className="animate-sheet-up pb-safe relative z-10 w-full max-w-md rounded-t-[1.75rem] bg-[var(--surface)] p-5 shadow-2xl sm:rounded-3xl sm:p-6">
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-3">
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-rose-100 text-rose-700">
                  <AlertTriangle className="h-5 w-5" />
                </div>
                <div>
                  <h3 className="font-heading text-xl text-[var(--ink)]">Excluir sua conta?</h3>
                  <p className="text-xs text-[var(--muted)]">Ação permanente conforme LGPD</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setOpen(false)}
                className="btn-icon bg-[var(--paper)] text-[var(--muted)]"
                aria-label="Fechar"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <p className="mt-4 text-sm leading-relaxed text-[var(--muted)]">
              Sua sessão será encerrada imediatamente e seus identificadores pessoais (nome, e-mail e WhatsApp) serão
              anonimizados. Se desejar, faça a exportação dos seus dados em JSON antes de confirmar.
            </p>

            <div className="mt-5 grid grid-cols-2 gap-2">
              <button type="button" onClick={() => setOpen(false)} className="btn btn-outline btn-sm">
                Cancelar
              </button>
              <form action={deleteMyAccount}>
                <button type="submit" className="btn btn-danger btn-sm w-full">
                  Confirmar exclusão
                </button>
              </form>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
