"use client";

import { useState } from "react";
import { CalendarPlus, CalendarClock } from "lucide-react";
import { createReceptionAppointment, rescheduleReceptionAppointment } from "@/app/admin/actions";
import { ResponsiveDialog } from "@/components/ui/responsive-dialog";
import { FormField } from "@/components/admin/form-controls";

export interface AgendaPatientOption {
  id: string;
  name: string;
  email: string;
}

export interface AgendaTypeOption {
  id: string;
  name: string;
  durationMin: number;
}

export interface AgendaProfessionalOption {
  id: string;
  name: string;
}

export function NewAppointmentModal({
  patients,
  types,
  professionals,
  defaultNutritionistId,
  canSelectProfessional,
}: {
  patients: AgendaPatientOption[];
  types: AgendaTypeOption[];
  professionals: AgendaProfessionalOption[];
  defaultNutritionistId: string | null;
  canSelectProfessional: boolean;
}) {
  const [open, setOpen] = useState(false);

  return (
    <>
      <button type="button" onClick={() => setOpen(true)} className="btn btn-primary btn-sm">
        <CalendarPlus className="h-4 w-4" />
        Nova consulta
      </button>

      <ResponsiveDialog
        open={open}
        onClose={() => setOpen(false)}
        size="md"
        title="Agendar nova consulta"
        description="Crie um agendamento diretamente pela recepção ou agenda clínica."
      >
        <form action={createReceptionAppointment} onSubmit={() => setOpen(false)} className="space-y-4">
          <FormField label="Paciente" required>
            <select name="patientId" className="input" required defaultValue="">
              <option value="" disabled>
                Selecione o paciente…
              </option>
              {patients.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name} ({p.email})
                </option>
              ))}
            </select>
          </FormField>

          <div className="grid gap-3 sm:grid-cols-2">
            <FormField label="Tipo de consulta" required>
              <select name="typeId" className="input" required defaultValue={types[0]?.id || ""}>
                {types.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.name} ({t.durationMin} min)
                  </option>
                ))}
              </select>
            </FormField>

            {canSelectProfessional && professionals.length > 0 ? (
              <FormField label="Profissional" required>
                <select
                  name="nutritionistId"
                  className="input"
                  defaultValue={defaultNutritionistId || professionals[0]?.id || ""}
                >
                  {professionals.map((prof) => (
                    <option key={prof.id} value={prof.id}>
                      {prof.name}
                    </option>
                  ))}
                </select>
              </FormField>
            ) : (
              defaultNutritionistId && (
                <input type="hidden" name="nutritionistId" value={defaultNutritionistId} />
              )
            )}
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <FormField label="Data e horário" required>
              <input className="input" type="datetime-local" name="start" required />
            </FormField>

            <FormField label="Status inicial" required>
              <select name="status" className="input" defaultValue="SCHEDULED">
                <option value="SCHEDULED">Agendada</option>
                <option value="CONFIRMED">Confirmada</option>
                <option value="REQUESTED">Solicitada</option>
              </select>
            </FormField>
          </div>

          <FormField label="Observações operacionais" hint="Opcional (não inclua dados clínicos sensíveis)">
            <input className="input" name="notes" placeholder="Ex.: retorno solicitado por WhatsApp" />
          </FormField>

          <div className="flex items-center justify-end gap-2 pt-2">
            <button type="button" className="btn btn-ghost btn-sm" onClick={() => setOpen(false)}>
              Cancelar
            </button>
            <button type="submit" className="btn btn-primary btn-sm">
              Salvar consulta
            </button>
          </div>
        </form>
      </ResponsiveDialog>
    </>
  );
}

export function RescheduleAppointmentButton({
  appointmentId,
  patientName,
  currentStartLocal,
  currentNutritionistId,
  professionals,
  canSelectProfessional,
}: {
  appointmentId: string;
  patientName: string;
  currentStartLocal: string;
  currentNutritionistId: string | null;
  professionals: AgendaProfessionalOption[];
  canSelectProfessional: boolean;
}) {
  const [open, setOpen] = useState(false);

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="btn btn-ghost btn-sm"
        title="Remarcar horário"
      >
        <CalendarClock className="h-3.5 w-3.5" />
        Remarcar
      </button>

      <ResponsiveDialog
        open={open}
        onClose={() => setOpen(false)}
        size="sm"
        title="Remarcar consulta"
        description={`Alterar data/horário da consulta de ${patientName}.`}
      >
        <form action={rescheduleReceptionAppointment} onSubmit={() => setOpen(false)} className="space-y-4">
          <input type="hidden" name="id" value={appointmentId} />

          <FormField label="Nova data e horário" required>
            <input
              className="input"
              type="datetime-local"
              name="start"
              defaultValue={currentStartLocal}
              required
            />
          </FormField>

          {canSelectProfessional && professionals.length > 1 && (
            <FormField label="Profissional">
              <select
                name="nutritionistId"
                className="input"
                defaultValue={currentNutritionistId || professionals[0]?.id || ""}
              >
                {professionals.map((prof) => (
                  <option key={prof.id} value={prof.id}>
                    {prof.name}
                  </option>
                ))}
              </select>
            </FormField>
          )}

          <div className="flex items-center justify-end gap-2 pt-2">
            <button type="button" className="btn btn-ghost btn-sm" onClick={() => setOpen(false)}>
              Cancelar
            </button>
            <button type="submit" className="btn btn-primary btn-sm">
              Confirmar remarcação
            </button>
          </div>
        </form>
      </ResponsiveDialog>
    </>
  );
}
