"use client";

import { useState } from "react";
import { CalendarOff, Plus } from "lucide-react";
import { saveAvailability, saveBlock } from "@/app/admin/actions";
import { WEEKDAYS_FULL } from "@/lib/admin-labels";
import { ResponsiveDialog } from "@/components/ui/responsive-dialog";
import { FormField } from "@/components/admin/form-controls";

export function AddAvailabilityButton({ label = "Adicionar faixa" }: { label?: string }) {
  const [open, setOpen] = useState(false);

  return (
    <>
      <button type="button" onClick={() => setOpen(true)} className="btn btn-primary btn-sm">
        <Plus className="h-4 w-4" />
        {label}
      </button>

      <ResponsiveDialog
        open={open}
        onClose={() => setOpen(false)}
        size="sm"
        title="Adicionar faixa semanal"
        description="Escolha o dia da semana e o horário de início e término do atendimento."
      >
        <form action={saveAvailability} onSubmit={() => setOpen(false)} className="space-y-4">
          <FormField label="Dia da semana" required>
            <select name="weekday" className="input" defaultValue="1">
              {WEEKDAYS_FULL.map((d, i) => (
                <option key={d} value={i}>
                  {d}
                </option>
              ))}
            </select>
          </FormField>

          <div className="grid grid-cols-2 gap-3">
            <FormField label="Início" required>
              <input className="input" type="time" name="startTime" defaultValue="08:00" required />
            </FormField>
            <FormField label="Término" required>
              <input className="input" type="time" name="endTime" defaultValue="18:00" required />
            </FormField>
          </div>

          <div className="flex items-center justify-end gap-2 pt-2">
            <button type="button" className="btn btn-ghost btn-sm" onClick={() => setOpen(false)}>
              Cancelar
            </button>
            <button type="submit" className="btn btn-primary btn-sm">
              Salvar faixa
            </button>
          </div>
        </form>
      </ResponsiveDialog>
    </>
  );
}

export function AddBlockButton() {
  const [open, setOpen] = useState(false);

  return (
    <>
      <button type="button" onClick={() => setOpen(true)} className="btn btn-outline btn-sm">
        <CalendarOff className="h-4 w-4" />
        Bloquear período
      </button>

      <ResponsiveDialog
        open={open}
        onClose={() => setOpen(false)}
        size="md"
        title="Novo bloqueio pontual"
        description="Impede agendamentos em feriados, férias ou compromissos específicos."
      >
        <form action={saveBlock} onSubmit={() => setOpen(false)} className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-2">
            <FormField label="Início" required>
              <input className="input" type="datetime-local" name="start" required />
            </FormField>
            <FormField label="Término" required>
              <input className="input" type="datetime-local" name="end" required />
            </FormField>
          </div>

          <FormField label="Motivo" hint="Opcional">
            <input className="input" name="reason" placeholder="Ex.: Feriado, congresso, férias…" />
          </FormField>

          <div className="flex items-center justify-end gap-2 pt-2">
            <button type="button" className="btn btn-ghost btn-sm" onClick={() => setOpen(false)}>
              Cancelar
            </button>
            <button type="submit" className="btn btn-primary btn-sm">
              Bloquear período
            </button>
          </div>
        </form>
      </ResponsiveDialog>
    </>
  );
}
