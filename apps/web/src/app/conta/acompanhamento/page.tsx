import { CheckCircle2, ClipboardCheck } from "lucide-react";
import { PatientShell } from "@/components/patient-shell";
import { StatusBadge } from "@/components/admin/ui";
import { requirePatient } from "@/lib/session";
import { prisma } from "@apnutri/db";
import { saveFollowUp } from "@/app/conta/actions";

export default async function FollowupPage() {
  const session = await requirePatient();
  const items = await prisma.followUp.findMany({
    where: { patientId: session.user.id },
    orderBy: { dueAt: "desc" },
  });

  return (
    <PatientShell>
      <div className="space-y-4">
        <div className="hidden md:block">
          <h1 className="font-heading text-4xl">Acompanhamento</h1>
          <p className="mt-1 text-sm text-[var(--muted)]">
            Responda aos check-ins periódicos para a nutricionista ajustar seu plano.
          </p>
        </div>

        {items.length === 0 ? (
          <div className="card flex flex-col items-center justify-center px-6 py-12 text-center">
            <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-2xl bg-[color-mix(in_oklab,var(--brand)_12%,transparent)] text-[var(--brand)]">
              <ClipboardCheck className="h-6 w-6" />
            </div>
            <h2 className="font-heading text-2xl">Nenhum acompanhamento pendente</h2>
            <p className="mt-1.5 text-sm text-[var(--muted)]">
              Seus formulários de follow-up aparecerão aqui automaticamente entre as consultas.
            </p>
          </div>
        ) : (
          <div className="space-y-4">
            {items.map((f) => {
              const questions = (f.questions as { id: string; label: string }[]) || [];
              const answers = (f.answers as Record<string, string> | null) || {};
              const completed = f.status === "completed";
              return (
                <div key={f.id} className="card p-4 sm:p-6 space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h2 className="font-heading text-2xl text-[var(--ink)]">{f.title}</h2>
                    <StatusBadge tone={completed ? "success" : "warning"} dot>
                      {completed ? "Concluído" : "Pendente"}
                    </StatusBadge>
                  </div>

                  {!completed ? (
                    <form action={saveFollowUp} className="space-y-3.5">
                      <input type="hidden" name="id" value={f.id} />
                      {questions.map((q) => (
                        <label key={q.id} className="block space-y-1.5 text-sm">
                          <span className="font-semibold text-[var(--ink)]">{q.label}</span>
                          <textarea className="input min-h-24" name={q.id} placeholder="Escreva sua resposta…" required />
                        </label>
                      ))}
                      <button type="submit" className="btn btn-primary w-full sm:w-auto">
                        Enviar respostas
                      </button>
                    </form>
                  ) : (
                    <div className="space-y-2.5 rounded-2xl bg-[var(--paper)]/65 p-4 text-sm">
                      <div className="flex items-center gap-1.5 text-xs font-semibold text-emerald-800">
                        <CheckCircle2 className="h-4 w-4" />
                        <span>Respostas enviadas</span>
                      </div>
                      {questions.map((q) => (
                        <div key={q.id} className="space-y-0.5">
                          <p className="text-xs font-semibold text-[var(--muted)]">{q.label}</p>
                          <p className="text-sm text-[var(--ink)]">{answers[q.id] || "—"}</p>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>
    </PatientShell>
  );
}
