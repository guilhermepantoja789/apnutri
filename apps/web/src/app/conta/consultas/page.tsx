import { PatientShell } from "@/components/patient-shell";
import { requirePatient } from "@/lib/session";
import { prisma, formatWhen } from "@apnutri/db";
import { cancelAppointment } from "@/app/conta/actions";
import Link from "next/link";

export default async function ConsultasPage() {
  const session = await requirePatient();
  const list = await prisma.appointment.findMany({
    where: { patientId: session.user.id },
    include: { type: true },
    orderBy: { start: "desc" },
    take: 30,
  });
  return (
    <PatientShell>
      <h1 className="font-heading text-4xl">Consultas</h1>
      <div className="mt-6 space-y-3">
        {list.map((a) => (
          <div key={a.id} className="card flex flex-wrap items-center justify-between gap-3 p-4">
            <div>
              <p className="font-medium">{formatWhen(a.start)}</p>
              <p className="text-sm text-[var(--muted)]">
                {a.type.name} · {a.status} · Pix {a.paymentStatus}
              </p>
            </div>
            {["SCHEDULED", "CONFIRMED"].includes(a.status) && a.start > new Date() && (
              <form action={cancelAppointment}>
                <input type="hidden" name="id" value={a.id} />
                <button className="btn btn-ghost">Cancelar</button>
              </form>
            )}
          </div>
        ))}
        {list.length === 0 && <p>Nenhuma consulta ainda.</p>}
      </div>
      <Link href="/conta/agenda" className="btn btn-primary mt-6">
        Nova consulta
      </Link>
    </PatientShell>
  );
}
