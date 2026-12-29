"use client";

import { useActionState, useState } from "react";
import { UserPlus, Pencil } from "lucide-react";
import { createBasicPatientByReception, updateBasicPatientByReception } from "@/app/admin/actions";
import { ActionFeedback, FormField, SubmitButton, type ActionState } from "@/components/admin/form-controls";
import { ResponsiveDialog } from "@/components/ui/responsive-dialog";

export interface PatientDirectoryProfessional {
  id: string;
  name: string;
}

export function RegisterBasicPatientModal({
  professionals,
  defaultNutritionistId,
}: {
  professionals: PatientDirectoryProfessional[];
  defaultNutritionistId: string | null;
}) {
  const [open, setOpen] = useState(false);
  const [state, action] = useActionState<ActionState, FormData>(createBasicPatientByReception, null);

  return (
    <>
      <button type="button" onClick={() => setOpen(true)} className="btn btn-primary btn-sm">
        <UserPlus className="h-4 w-4" />
        Novo paciente
      </button>

      <ResponsiveDialog
        open={open}
        onClose={() => setOpen(false)}
        size="md"
        title="Cadastro básico de paciente"
        description="Registre nome, e-mail, telefone e o nutricionista responsável pelo acompanhamento."
      >
        <form action={action} className="space-y-4">
          <ActionFeedback state={state} />

          <FormField label="Nome completo" required>
            <input className="input" name="name" placeholder="Ex.: Maria Clara Silva" required />
          </FormField>

          <div className="grid gap-3 sm:grid-cols-2">
            <FormField label="E-mail" required>
              <input className="input" name="email" type="email" inputMode="email" placeholder="paciente@exemplo.com" required />
            </FormField>
            <FormField label="WhatsApp / Telefone" hint="Opcional">
              <input className="input" name="phone" type="tel" inputMode="tel" placeholder="5511999999999" />
            </FormField>
          </div>

          {professionals.length > 0 && (
            <FormField label="Nutricionista responsável">
              <select
                className="input"
                name="primaryNutritionistId"
                defaultValue={defaultNutritionistId || professionals[0]?.id || ""}
              >
                {professionals.map((prof) => (
                  <option key={prof.id} value={prof.id}>
                    {prof.name}
                  </option>
                ))}
              </select>
            </FormField>
          )}

          <div className="flex items-center justify-end gap-2 border-t border-[color-mix(in_oklab,var(--ink)_8%,transparent)] pt-4">
            <button type="button" onClick={() => setOpen(false)} className="btn btn-ghost btn-sm">
              Fechar
            </button>
            <SubmitButton pendingLabel="Cadastrando…" size="sm">
              Cadastrar paciente
            </SubmitButton>
          </div>
        </form>
      </ResponsiveDialog>
    </>
  );
}

export function EditBasicPatientButton({
  patient,
  professionals,
}: {
  patient: {
    id: string;
    name: string;
    email: string;
    phone: string | null;
    primaryNutritionistId: string | null;
  };
  professionals: PatientDirectoryProfessional[];
}) {
  const [open, setOpen] = useState(false);

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="inline-flex items-center gap-1 rounded-xl border border-[color-mix(in_oklab,var(--ink)_10%,transparent)] bg-white px-3 py-1.5 text-xs font-semibold text-[var(--ink)] hover:bg-[var(--paper)]"
      >
        <Pencil className="h-3.5 w-3.5" />
        Editar cadastro
      </button>

      <ResponsiveDialog
        open={open}
        onClose={() => setOpen(false)}
        size="md"
        title="Atualizar cadastro básico"
        description="Edite dados de contato e o nutricionista responsável (sem acesso a informações clínicas)."
      >
        <form action={updateBasicPatientByReception} onSubmit={() => setOpen(false)} className="space-y-4">
          <input type="hidden" name="patientId" value={patient.id} />

          <FormField label="Nome completo" required>
            <input className="input" name="name" defaultValue={patient.name} required />
          </FormField>

          <div className="grid gap-3 sm:grid-cols-2">
            <FormField label="E-mail" required>
              <input className="input" name="email" type="email" defaultValue={patient.email} required />
            </FormField>
            <FormField label="WhatsApp / Telefone">
              <input className="input" name="phone" defaultValue={patient.phone || ""} placeholder="5511999999999" />
            </FormField>
          </div>

          {professionals.length > 0 && (
            <FormField label="Nutricionista responsável">
              <select
                className="input"
                name="primaryNutritionistId"
                defaultValue={patient.primaryNutritionistId || ""}
              >
                <option value="">Sem vínculo específico</option>
                {professionals.map((prof) => (
                  <option key={prof.id} value={prof.id}>
                    {prof.name}
                  </option>
                ))}
              </select>
            </FormField>
          )}

          <div className="flex items-center justify-end gap-2 pt-2">
            <button type="button" onClick={() => setOpen(false)} className="btn btn-ghost btn-sm">
              Cancelar
            </button>
            <button type="submit" className="btn btn-primary btn-sm">
              Salvar alterações
            </button>
          </div>
        </form>
      </ResponsiveDialog>
    </>
  );
}
