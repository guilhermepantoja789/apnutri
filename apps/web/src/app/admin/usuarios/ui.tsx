"use client";

import { useActionState, useState } from "react";
import { UserPlus, X } from "lucide-react";
import { createAdminManagedUser } from "./actions";
import { ActionFeedback, FormField, SubmitButton, type ActionState } from "@/components/admin/form-controls";

export function CreateUserModal({ defaultOpen = false, defaultRole = "PATIENT" }: { defaultOpen?: boolean; defaultRole?: "ADMIN" | "PATIENT" }) {
  const [open, setOpen] = useState(defaultOpen);
  const [state, action] = useActionState<ActionState, FormData>(createAdminManagedUser, null);

  return (
    <>
      <button type="button" onClick={() => setOpen(true)} className="btn btn-primary btn-sm">
        <UserPlus className="h-4 w-4" />
        Novo usuário
      </button>

      {open && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div
            className="fixed inset-0 bg-black/40 backdrop-blur-[1px]"
            onClick={() => setOpen(false)}
            aria-hidden="true"
          />
          <div className="card relative z-10 w-full max-w-lg p-6 shadow-2xl">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h2 className="font-heading text-2xl">Cadastrar novo usuário</h2>
                <p className="text-xs text-[var(--muted)]">
                  Crie uma conta de administrador ou paciente já pronta para login com e-mail e senha.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setOpen(false)}
                className="rounded-lg p-1 text-[var(--muted)] hover:bg-[var(--paper)]"
                aria-label="Fechar"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <form action={action} className="mt-5 space-y-4">
              <ActionFeedback state={state} />

              <FormField label="Nome completo" required>
                <input className="input" name="name" placeholder="Ex.: Maria Clara Silva" required />
              </FormField>

              <div className="grid gap-3 sm:grid-cols-2">
                <FormField label="E-mail" required>
                  <input className="input" name="email" type="email" placeholder="nome@exemplo.com" required />
                </FormField>
                <FormField label="WhatsApp / Telefone" hint="Opcional (com DDI/DDD)">
                  <input className="input" name="phone" placeholder="5511999999999" />
                </FormField>
              </div>

              <div className="grid gap-3 sm:grid-cols-2">
                <FormField label="Senha inicial" required hint="Mínimo de 8 caracteres">
                  <input className="input" name="password" type="password" minLength={8} required />
                </FormField>
                <FormField label="Papel na aplicação" required>
                  <select className="input" name="role" defaultValue={defaultRole}>
                    <option value="PATIENT">Paciente</option>
                    <option value="ADMIN">Administrador</option>
                  </select>
                </FormField>
              </div>

              <label className="flex items-center gap-2 text-xs text-[var(--ink)]">
                <input type="checkbox" name="emailVerified" defaultChecked />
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
