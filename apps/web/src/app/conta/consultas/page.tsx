import Link from "next/link";
import { CalendarDays, CalendarPlus, QrCode } from "lucide-react";
import { PatientShell } from "@/components/patient-shell";
import { StatusBadge } from "@/components/admin/ui";
import { APPOINTMENT_STATUS_META, PAYMENT_STATUS_META, getStatusMeta } from "@/lib/admin-labels";
import { requirePatient } from "@/lib/session";
import { prisma, formatWhen } from "@apnutri/db";
import { cancelAppointment } from "@/app/conta/actions";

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
      <div className="space-y-4">
        <div className="flex items-center justify-between gap-3">
          <div className="hidden md:block">
            <h1 className="font-heading text-4xl">Minhas Consultas</h1>
            <p className="mt-1 text-sm text-[var(--muted)]">Histórico completo de agendamentos e pagamentos.</p>
          </div>
          <Link href="/conta/agenda" className="btn btn-primary btn-sm w-full md:w-auto">
            <CalendarPlus className="h-4 w-4" />
            Agendar nova consulta
          </Link>
        </div>

        {list.length === 0 ? (
          <div className="card flex flex-col items-center justify-center px-6 py-12 text-center">
            <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-2xl bg-[color-mix(in_oklab,var(--brand)_12%,transparent)] text-[var(--brand)]">
              <CalendarDays className="h-6 w-6" />
            </div>
            <h2 className="font-heading text-2xl">Nenhuma consulta ainda</h2>
            <p className="mt-1.5 max-w-sm text-sm text-[var(--muted)]">
              Quando você agendar sua primeira consulta, ela aparecerá aqui com data, status e Pix.
            </p>
          </div>
        ) : (
          <div className="space-y-3">
            {list.map((a) => {
              const st = getStatusMeta(APPOINTMENT_STATUS_META, a.status);
              const pay = getStatusMeta(PAYMENT_STATUS_META, a.paymentStatus);
              const canCancel = ["SCHEDULED", "CONFIRMED"].includes(a.status) && a.start > new Date();
              const needsPix = a.status !== "CANCELLED" && ["PENDING", "REJECTED"].includes(a.paymentStatus) && Boolean(a.pixPayload);
              return (
                <div key={a.id} className="card p-4 space-y-3">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div>
                      <p className="font-heading text-lg leading-snug text-[var(--ink)]">{formatWhen(a.start)}</p>
                      <p className="text-xs text-[var(--muted)]">{a.type.name}</p>
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5">
                      <StatusBadge tone={st.tone}>{st.label}</StatusBadge>
                      <StatusBadge tone={pay.tone}>Pix: {pay.label}</StatusBadge>
                    </div>
                  </div>
                  {(canCancel || needsPix) && (
                    <div className="flex flex-wrap items-center gap-2 border-t border-[color-mix(in_oklab,var(--ink)_7%,transparent)] pt-3">
                      {needsPix && (
                        <Link href={`/conta/pagamentos?id=${a.id}`} className="btn btn-primary btn-sm">
                          <QrCode className="h-3.5 w-3.5" />
                          Pagar via Pix
                        </Link>
                      )}
                      {canCancel && (
                        <form action={cancelAppointment}>
                          <input type="hidden" name="id" value={a.id} />
                          <button type="submit" className="btn btn-outline btn-sm text-rose-700">
                            Cancelar consulta
                          </button>
                        </form>
                      )}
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
