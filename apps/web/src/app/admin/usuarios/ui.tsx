"use client";

import { useActionState, useState } from "react";
import { UserPlus, X } from "lucide-react";
import { createAdminManagedUser } from "./actions";
import { ActionFeedback, FormField, SubmitButton, type ActionState } from "@/components/admin/form-controls";

import type { AppRole } from "@/lib/admin-labels";

export function CreateUserModal({
  defaultOpen = false,
  defaultRole = "PATIENT",
}: {
  defaultOpen?: boolean;
  defaultRole?: AppRole;
}) {
  const [open, setOpen] = useState(defaultOpen);
  const [state, action] = useActionState<ActionState, FormData>(createAdminManagedUser, null);

  return (
    <>
      <button type="button" onClick={() => setOpen(true)} className="btn btn-primary btn-sm">
        <UserPlus className="h-4 w-4" />
        Novo usuário
      </button>

      {open && (
        <div
          className="fixed inset-0 z-50 flex items-end justify-center sm:items-center sm:p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Cadastrar novo usuário"
        >
          <div
            className="fixed inset-0 bg-black/45 backdrop-blur-[2px] animate-fade-in"
            onClick={() => setOpen(false)}
            aria-hidden="true"
          />
          <div className="animate-sheet-up pb-safe relative z-10 flex max-h-[90dvh] w-full max-w-lg flex-col rounded-t-[1.75rem] bg-[var(--surface)] shadow-2xl sm:rounded-3xl">
            <div className="flex justify-center pt-2.5 pb-1 sm:hidden">
              <div className="h-1.5 w-11 rounded-full bg-[color-mix(in_oklab,var(--ink)_15%,transparent)]" />
            </div>

            <div className="flex items-start justify-between gap-3 border-b border-[color-mix(in_oklab,var(--ink)_8%,transparent)] px-5 py-4 sm:px-6">
              <div>
                <h2 className="font-heading text-2xl">Cadastrar novo usuário</h2>
                <p className="text-xs text-[var(--muted)]">
                  Crie uma conta de administrador, nutricionista ou paciente já pronta para login com e-mail e senha.
                </p>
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

            <form action={action} className="pwa-scroll space-y-4 px-5 py-5 sm:px-6">
              <ActionFeedback state={state} />

              <FormField label="Nome completo" required>
                <input className="input" name="name" placeholder="Ex.: Maria Clara Silva" required />
              </FormField>

              <div className="grid gap-3 sm:grid-cols-2">
                <FormField label="E-mail" required>
                  <input className="input" name="email" type="email" inputMode="email" placeholder="nome@exemplo.com" required />
                </FormField>
                <FormField label="WhatsApp / Telefone" hint="Opcional (com DDI/DDD)">
                  <input className="input" name="phone" type="tel" inputMode="tel" placeholder="5511999999999" />
                </FormField>
              </div>

              <div className="grid gap-3 sm:grid-cols-2">
                <FormField label="Senha inicial" required hint="Mínimo de 8 caracteres">
                  <input className="input" name="password" type="password" minLength={8} required />
                </FormField>
                <FormField label="Papel na aplicação" required>
                  <select className="input" name="role" defaultValue={defaultRole}>
                    <option value="PATIENT">Paciente</option>
                    <option value="NUTRITIONIST">Nutricionista</option>
                    <option value="ADMIN">Administrador</option>
                  </select>
                </FormField>
              </div>

              <label className="flex min-h-[40px] items-center gap-2.5 text-xs text-[var(--ink)]">
                <input type="checkbox" name="emailVerified" defaultChecked className="h-4 w-4 accent-[var(--brand)]" />
                Marcar e-mail como verificado
              </label>

              <div className="flex items-center justify-end gap-2 border-t border-[color-mix(in_oklab,var(--ink)_8%,transparent)] pt-4">
                <button type="button" onClick={() => setOpen(false)} className="btn btn-ghost btn-sm">
                  Fechar
                </button>
                <SubmitButton pendingLabel="Criando…" size="sm">
                  Criar usuário
                </SubmitButton>
              </div>
            </form>
          </div>
        </div>
      )}
    </>
  );
}
