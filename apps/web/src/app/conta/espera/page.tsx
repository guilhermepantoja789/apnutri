import { PatientShell } from "@/components/patient-shell";
import { requirePatient } from "@/lib/session";
import { prisma, formatWhen } from "@apnutri/db";

export default async function EsperaPage() {
  const session = await requirePatient();
  const list = await prisma.waitlistEntry.findMany({
    where: { patientId: session.user.id },
    include: { type: true },
    orderBy: { createdAt: "desc" },
  });
  return (
    <PatientShell>
      <h1 className="font-heading text-4xl">Lista de espera</h1>
      <div className="mt-6 space-y-3">
        {list.map((w) => (
          <div key={w.id} className="card p-4">
            <p className="font-medium">{w.type.name}</p>
            <p className="text-sm text-[var(--muted)]">
              {w.status}
              {w.offerExpiresAt ? ` · oferta até ${formatWhen(w.offerExpiresAt)}` : ""}
            </p>
          </div>
        ))}
        {list.length === 0 && <p>Você não está em nenhuma lista.</p>}
      </div>
    </PatientShell>
  );
}
