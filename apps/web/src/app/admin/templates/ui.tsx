"use client";

import { useState } from "react";
import { Plus, UserCheck } from "lucide-react";
import { createStructuredMealPlan } from "@/app/admin/actions";
import { ResponsiveDialog } from "@/components/ui/responsive-dialog";
import { FormField } from "@/components/admin/form-controls";

export function CreateTemplateButton() {
  const [open, setOpen] = useState(false);

  return (
    <>
      <button type="button" onClick={() => setOpen(true)} className="btn btn-primary btn-sm">
        <Plus className="h-4 w-4" />
        Novo template
      </button>

      <ResponsiveDialog
        open={open}
        onClose={() => setOpen(false)}
        size="sm"
        title="Novo template de cardápio"
        description="Informe um nome para criar o modelo e abrir diretamente no construtor."
      >
        <form action={createStructuredMealPlan} className="space-y-4">
          <input type="hidden" name="isTemplate" value="true" />
          <FormField label="Nome do template" required>
            <input
              className="input"
              name="title"
              placeholder="Ex.: Emagrecimento 1600 kcal"
              required
              autoFocus
            />
          </FormField>
          <div className="flex items-center justify-end gap-2 pt-2">
            <button type="button" className="btn btn-ghost btn-sm" onClick={() => setOpen(false)}>
              Cancelar
            </button>
            <button type="submit" className="btn btn-primary btn-sm">
              Criar e abrir
            </button>
          </div>
        </form>
      </ResponsiveDialog>
    </>
  );
}

export function AssignTemplateButton({
  templateId,
  templateTitle,
  patients,
}: {
  templateId: string;
  templateTitle: string;
  patients: Array<{ id: string; name: string; email: string }>;
}) {
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState("");
  const [selectedPatientId, setSelectedPatientId] = useState(patients[0]?.id || "");

  const filtered = patients.filter(
    (p) =>
      p.name.toLowerCase().includes(q.toLowerCase()) ||
      p.email.toLowerCase().includes(q.toLowerCase()),
  );

  return (
    <>
      <button type="button" onClick={() => setOpen(true)} className="btn btn-outline btn-sm">
        <UserCheck className="h-3.5 w-3.5" />
        Aplicar a paciente
      </button>

      <ResponsiveDialog
        open={open}
        onClose={() => setOpen(false)}
        size="md"
        title="Aplicar template a paciente"
        description={`Clona "${templateTitle}" para o paciente selecionado e abre o construtor para customização.`}
      >
        {patients.length === 0 ? (
          <p className="text-sm text-[var(--muted)]">Nenhum paciente cadastrado ainda.</p>
        ) : (
          <form action={createStructuredMealPlan} className="space-y-4">
            <input type="hidden" name="templateId" value={templateId} />
            <input type="hidden" name="patientId" value={selectedPatientId} />

            <FormField label="Título do novo plano" required>
              <input className="input" name="title" defaultValue={templateTitle} required />
            </FormField>

            <div className="space-y-2">
              <label className="block text-xs font-semibold text-[var(--ink)]">Selecionar paciente</label>
              <input
                className="input !py-1.5 text-sm"
                placeholder="Filtrar por nome ou e-mail…"
                value={q}
                onChange={(e) => setQ(e.target.value)}
              />
              <div className="max-h-52 divide-y overflow-y-auto rounded-xl border border-[color-mix(in_oklab,var(--ink)_10%,transparent)] bg-white">
                {filtered.map((p) => {
                  const active = selectedPatientId === p.id;
                  return (
                    <button
                      key={p.id}
                      type="button"
                      onClick={() => setSelectedPatientId(p.id)}
                      className={`flex w-full items-center justify-between px-3.5 py-2.5 text-left text-sm transition ${
                        active ? "bg-[color-mix(in_oklab,var(--brand)_10%,transparent)] text-[var(--brand)]" : "hover:bg-[var(--paper)]/60"
                      }`}
                    >
                      <span className="truncate font-medium">{p.name}</span>
                      <span className="truncate pl-2 text-xs text-[var(--muted)]">{p.email}</span>
                    </button>
                  );
                })}
                {filtered.length === 0 && (
                  <p className="p-3 text-center text-xs text-[var(--muted)]">Nenhum paciente encontrado.</p>
                )}
              </div>
            </div>

            <div className="flex items-center justify-end gap-2 pt-2">
              <button type="button" className="btn btn-ghost btn-sm" onClick={() => setOpen(false)}>
                Cancelar
              </button>
              <button type="submit" disabled={!selectedPatientId} className="btn btn-primary btn-sm">
                Clonar e personalizar
              </button>
            </div>
          </form>
        )}
      </ResponsiveDialog>
    </>
  );
}
