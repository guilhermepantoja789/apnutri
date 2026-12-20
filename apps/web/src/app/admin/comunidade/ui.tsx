"use client";

import { useState } from "react";
import { Plus } from "lucide-react";
import { saveChallenge } from "@/app/admin/actions";
import { ResponsiveDialog } from "@/components/ui/responsive-dialog";
import { FormField } from "@/components/admin/form-controls";

export function NewChallengeButton() {
  const [open, setOpen] = useState(false);

  return (
    <>
      <button type="button" onClick={() => setOpen(true)} className="btn btn-primary btn-sm">
        <Plus className="h-4 w-4" />
        Novo desafio
      </button>

      <ResponsiveDialog
        open={open}
        onClose={() => setOpen(false)}
        size="md"
        title="Novo desafio coletivo"
        description="Pacientes podem aderir e acompanhar o progresso diretamente pelo app."
      >
        <form action={saveChallenge} onSubmit={() => setOpen(false)} className="space-y-4">
          <FormField label="Título" required>
            <input className="input" name="title" placeholder="Ex.: 14 dias de constância nas refeições" required />
          </FormField>

          <FormField label="Tipo de desafio">
            <select className="input" name="kind" defaultValue="HYDRATION">
              <option value="HYDRATION">Hidratação</option>
              <option value="ADHERENCE">Constância no plano</option>
              <option value="RECIPE">Receitas saudáveis</option>
              <option value="CUSTOM">Personalizado</option>
            </select>
          </FormField>

          <div className="grid grid-cols-3 gap-3">
            <FormField label="Meta">
              <input className="input" type="number" name="targetValue" defaultValue="7" />
            </FormField>
            <FormField label="Unidade">
              <input className="input" name="unit" defaultValue="dias" placeholder="dias, litros…" />
            </FormField>
            <FormField label="Duração (dias)">
              <input className="input" type="number" name="durationDays" defaultValue="14" />
            </FormField>
          </div>

          <FormField label="Descrição e regras" required>
            <textarea className="input min-h-24" name="description" placeholder="Descreva como participar…" required />
          </FormField>

          <div className="flex items-center justify-end gap-2 pt-2">
            <button type="button" className="btn btn-ghost btn-sm" onClick={() => setOpen(false)}>
              Cancelar
            </button>
            <button type="submit" className="btn btn-primary btn-sm">
              Criar desafio
            </button>
          </div>
        </form>
      </ResponsiveDialog>
    </>
  );
}
