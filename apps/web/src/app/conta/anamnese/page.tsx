import { ClipboardList, CheckCircle2 } from "lucide-react";
import { PatientShell } from "@/components/patient-shell";
import { requirePatient } from "@/lib/session";
import { prisma } from "@apnutri/db";
import { saveAnamnesis } from "@/app/conta/actions";

export default async function AnamnesePage() {
  const session = await requirePatient();
  const form = await prisma.anamnesisForm.findFirst({ where: { active: true }, orderBy: { createdAt: "desc" } });
  const last = await prisma.anamnesisResponse.findFirst({
    where: { patientId: session.user.id },
    orderBy: { submittedAt: "desc" },
  });
  const questions = (form?.questions as { id: string; label: string; type: string }[]) || [];

  return (
    <PatientShell>
      <div className="space-y-4">
        <div className="hidden md:block">
          <h1 className="font-heading text-4xl">Anamnese</h1>
          <p className="mt-1 text-sm text-[var(--muted)]">
            Preencha suas informações antes da consulta para um atendimento ainda mais personalizado.
          </p>
        </div>

        {last && (
          <div className="flex items-center gap-2.5 rounded-2xl border border-emerald-200 bg-emerald-50/80 px-4 py-3 text-xs font-medium text-emerald-900">
            <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" />
            <span>Último envio registrado em {last.submittedAt.toLocaleString("pt-BR")}.</span>
          </div>
        )}

        {form ? (
          <form action={saveAnamnesis} className="card p-4 sm:p-6 space-y-4">
            <input type="hidden" name="formId" value={form.id} />
            {questions.map((q, idx) => (
              <label key={q.id} className="block space-y-1.5">
                <span className="block break-words text-sm font-semibold leading-snug text-[var(--ink)]">
                  <span className="mr-1.5 text-xs font-bold text-[var(--brand)]">{idx + 1}.</span>
                  {q.label}
                </span>
                <textarea className="input min-h-24" name={q.id} placeholder="Escreva sua resposta…" required />
              </label>
            ))}
            <button type="submit" className="btn btn-primary w-full sm:w-auto">
              Enviar anamnese
            </button>
          </form>
        ) : (
          <div className="card flex flex-col items-center justify-center px-6 py-12 text-center">
            <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-2xl bg-[color-mix(in_oklab,var(--brand)_12%,transparent)] text-[var(--brand)]">
              <ClipboardList className="h-6 w-6" />
            </div>
            <h2 className="font-heading text-2xl">Nenhum formulário ativo</h2>
            <p className="mt-1.5 text-sm text-[var(--muted)]">
              Quando a nutricionista liberar o questionário de anamnese, ele aparecerá aqui.
            </p>
          </div>
        )}
      </div>
    </PatientShell>
  );
}
