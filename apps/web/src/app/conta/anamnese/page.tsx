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
      <h1 className="font-heading text-4xl">Anamnese</h1>
      {last && <p className="mt-2 text-sm text-[var(--muted)]">Último envio em {last.submittedAt.toLocaleString("pt-BR")}</p>}
      {form ? (
        <form action={saveAnamnesis} className="card mt-6 grid gap-4 p-6">
          <input type="hidden" name="formId" value={form.id} />
          {questions.map((q) => (
            <label key={q.id} className="grid gap-2 text-sm">
              {q.label}
              <textarea className="input min-h-24" name={q.id} required />
            </label>
          ))}
          <button className="btn btn-primary">Enviar</button>
        </form>
      ) : (
        <p>Nenhum formulário ativo.</p>
      )}
    </PatientShell>
  );
}
