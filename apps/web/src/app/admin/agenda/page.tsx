import { AdminShell } from "@/components/admin-shell";
import { prisma, formatWhen, formatBRL } from "@apnutri/db";
import { requireAdmin } from "@/lib/session";
import { setPaymentStatus, updateAppointmentStatus } from "@/app/admin/actions";

export default async function AdminAgenda() {
  await requireAdmin();
  const list = await prisma.appointment.findMany({
    include: { patient: true, type: true, proofs: true },
    orderBy: { start: "desc" },
    take: 80,
  });
  return (
    <AdminShell>
      <h1 className="font-heading text-4xl">Agenda</h1>
      <div className="mt-6 space-y-3">
        {list.map((a) => (
          <div key={a.id} className="card p-4">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <p className="font-medium">
                  {formatWhen(a.start)} · {a.patient.name}
                </p>
                <p className="text-sm text-[var(--muted)]">
                  {a.type.name} · {formatBRL(a.type.priceCents)} · {a.status} · Pix {a.paymentStatus}
                </p>
                {a.proofs[0] && (
                  <a className="text-sm underline" href={a.proofs[0].filePath} target="_blank">
                    Ver comprovante
                  </a>
                )}
              </div>
              <div className="flex flex-wrap gap-2">
                <form action={updateAppointmentStatus}>
                  <input type="hidden" name="id" value={a.id} />
                  <select name="status" className="input" defaultValue={a.status}>
                    {["SCHEDULED", "CONFIRMED", "COMPLETED", "CANCELLED", "NO_SHOW"].map((s) => (
                      <option key={s}>{s}</option>
                    ))}
                  </select>
                  <button className="btn btn-ghost mt-2 w-full">Salvar status</button>
                </form>
                <form action={setPaymentStatus}>
                  <input type="hidden" name="id" value={a.id} />
                  <select name="paymentStatus" className="input" defaultValue={a.paymentStatus}>
                    {["PENDING", "SUBMITTED", "PAID", "REJECTED", "WAIVED"].map((s) => (
                      <option key={s}>{s}</option>
                    ))}
                  </select>
                  <button className="btn btn-primary mt-2 w-full">Pix</button>
                </form>
              </div>
            </div>
          </div>
        ))}
      </div>
    </AdminShell>
  );
}
