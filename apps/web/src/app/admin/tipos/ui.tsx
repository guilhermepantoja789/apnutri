"use client";

import { useState } from "react";
import { Pencil, Plus } from "lucide-react";
import { saveType } from "@/app/admin/actions";
import { ResponsiveDialog } from "@/components/ui/responsive-dialog";
import { FormField } from "@/components/admin/form-controls";

export interface AppointmentTypeDto {
  id: string;
  name: string;
  slug: string;
  description: string | null;
  durationMin: number;
  bufferMin: number;
  priceCents: number;
  modality: string;
  color: string;
  active: boolean;
}

export function AppointmentTypeDialogButton({
  type,
  label,
}: {
  type?: AppointmentTypeDto;
  label?: string;
}) {
  const [open, setOpen] = useState(false);
  const isEdit = Boolean(type);

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className={isEdit ? "btn btn-outline btn-sm" : "btn btn-primary btn-sm"}
      >
        {isEdit ? <Pencil className="h-3.5 w-3.5" /> : <Plus className="h-4 w-4" />}
        <span>{label || (isEdit ? "Editar" : "Novo tipo")}</span>
      </button>

      <ResponsiveDialog
        open={open}
        onClose={() => setOpen(false)}
        variant="drawer"
        size="md"
        title={isEdit ? `Editar ${type!.name}` : "Novo tipo de consulta"}
        description="Configure duração, intervalo, valor e disponibilidade na agenda pública."
      >
        <form action={saveType} onSubmit={() => setOpen(false)} className="space-y-4">
          {type && <input type="hidden" name="id" value={type.id} />}

          <FormField label="Nome" required>
            <input className="input" name="name" defaultValue={type?.name || ""} placeholder="Ex.: Primeira consulta" required />
          </FormField>

          <div className="grid gap-3 sm:grid-cols-2">
            <FormField label="Slug (identificador)" required>
              <input
                className="input font-mono text-xs"
                name="slug"
                defaultValue={type?.slug || ""}
                placeholder="primeira-consulta"
                required
              />
            </FormField>
            <FormField label="Modalidade">
              <select name="modality" className="input" defaultValue={type?.modality || "PRESENTIAL"}>
                <option value="PRESENTIAL">Presencial</option>
                <option value="ONLINE">Online</option>
              </select>
            </FormField>
          </div>

          <FormField label="Descrição exibida ao paciente">
            <textarea
              className="input min-h-20"
              name="description"
              defaultValue={type?.description || ""}
              placeholder="Explique brevemente o que está incluso neste atendimento…"
            />
          </FormField>

          <div className="grid grid-cols-3 gap-3">
            <FormField label="Duração (min)" required>
              <input className="input" name="durationMin" type="number" min={10} defaultValue={type?.durationMin ?? 60} required />
            </FormField>
            <FormField label="Intervalo (min)">
              <input className="input" name="bufferMin" type="number" min={0} defaultValue={type?.bufferMin ?? 10} />
            </FormField>
            <FormField label="Valor (R$)">
              <input
                className="input"
                name="price"
                type="number"
                step="0.01"
                min={0}
                defaultValue={type ? type.priceCents / 100 : 250}
              />
            </FormField>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl bg-[var(--paper)]/60 p-3">
            <label className="flex items-center gap-2 text-sm">
              <input
                type="checkbox"
                name="active"
                defaultChecked={type ? type.active : true}
                className="h-4 w-4 accent-[var(--brand)]"
              />
              Disponível para agendamento
            </label>
            <label className="flex items-center gap-2 text-xs text-[var(--muted)]">
              Cor:
              <input
                type="color"
                name="color"
                defaultValue={type?.color || "#3F6B4B"}
                className="h-7 w-8 cursor-pointer rounded border-0 bg-transparent"
              />
            </label>
          </div>

          <div className="flex items-center justify-end gap-2 border-t border-[color-mix(in_oklab,var(--ink)_8%,transparent)] pt-4">
            <button type="button" className="btn btn-ghost btn-sm" onClick={() => setOpen(false)}>
              Cancelar
            </button>
            <button type="submit" className="btn btn-primary btn-sm">
              {isEdit ? "Salvar alterações" : "Criar tipo"}
            </button>
          </div>
        </form>
      </ResponsiveDialog>
    </>
  );
}
