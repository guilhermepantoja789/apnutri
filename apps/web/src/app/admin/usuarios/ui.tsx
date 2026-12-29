"use client";

import { useActionState, useState } from "react";
import { UserPlus } from "lucide-react";
import { createAdminManagedUser } from "./actions";
import { ActionFeedback, FormField, SubmitButton, type ActionState } from "@/components/admin/form-controls";
import { ResponsiveDialog } from "@/components/ui/responsive-dialog";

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

      <ResponsiveDialog
        open={open}
        onClose={() => setOpen(false)}
        size="md"
        title="Cadastrar novo usuário"
        description="Crie uma conta de administrador, nutricionista, secretária ou paciente já pronta para login com e-mail e senha."
      >
        <form action={action} className="space-y-4">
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
                <option value="SECRETARY">Secretária (Recepção)</option>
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
      </ResponsiveDialog>
    </>
  );
}
