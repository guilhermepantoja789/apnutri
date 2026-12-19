import { PatientShell } from "@/components/patient-shell";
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
      <h1 className="font-heading text-4xl">Acompanhamento</h1>
      <div className="mt-6 space-y-4">
        {items.map((f) => {
          const questions = f.questions as { id: string; label: string }[];
          return (
            <div key={f.id} className="card p-6">
              <h2 className="font-heading text-2xl">{f.title}</h2>
              <p className="text-sm text-[var(--muted)]">{f.status}</p>
              {f.status !== "completed" ? (
                <form action={saveFollowUp} className="mt-4 grid gap-3">
                  <input type="hidden" name="id" value={f.id} />
                  {questions.map((q) => (
                    <label key={q.id} className="grid gap-1 text-sm">
                      {q.label}
                      <textarea className="input" name={q.id} required />
                    </label>
                  ))}
                  <button className="btn btn-primary">Enviar</button>
                </form>
              ) : (
                <pre className="mt-3 whitespace-pre-wrap text-sm">{JSON.stringify(f.answers, null, 2)}</pre>
              )}
            </div>
          );
        })}
        {items.length === 0 && <p>Nenhum acompanhamento pendente.</p>}
      </div>
    </PatientShell>
  );
}
