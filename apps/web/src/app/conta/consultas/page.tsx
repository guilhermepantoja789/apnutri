import Link from "next/link";
import { AlertTriangle, CalendarDays, CalendarPlus, CheckCircle2, QrCode } from "lucide-react";
import { PatientShell } from "@/components/patient-shell";
import { StatusBadge } from "@/components/admin/ui";
import {
  APPOINTMENT_STATUS_META,
  PAYMENT_STATUS_META,
  getStatusMeta,
  shouldShowPaymentBadge,
} from "@/lib/admin-labels";
import { requirePatient } from "@/lib/session";
import { getSettings } from "@/lib/settings";
import { prisma, formatBRL, formatWhen, isSlotAvailable } from "@apnutri/db";
import { cancelAppointment, startAdvancePixPayment } from "@/app/conta/actions";

export default async function ConsultasPage({
  searchParams,
}: {
  searchParams: Promise<{ solicitada?: string; agendada?: string; erro?: string; tipo?: string }>;
}) {
  const session = await requirePatient();
  const sp = await searchParams;
  const [list, settings] = await Promise.all([
    prisma.appointment.findMany({
      where: { patientId: session.user.id },
      include: { type: true },
      orderBy: { start: "desc" },
      take: 30,
    }),
    getSettings(),
  ]);
  const pixEnabled = Boolean(settings.pix.enabled && settings.pix.key);

  const requestedAppt = sp.solicitada ? list.find((a) => a.id === sp.solicitada) : null;
  const scheduledAppt = sp.agendada ? list.find((a) => a.id === sp.agendada) : null;

  const requestedSlotAvailable =
    requestedAppt && requestedAppt.status === "REQUESTED"
      ? await isSlotAvailable({
          start: requestedAppt.start,
          end: requestedAppt.end,
          excludeAppointmentId: requestedAppt.id,
        })
      : false;

  return (
    <PatientShell>
      <div className="space-y-4">
        <div className="flex items-center justify-between gap-3">
          <div className="hidden md:block">
            <h1 className="font-heading text-4xl">Minhas Consultas</h1>
            <p className="mt-1 text-sm text-[var(--muted)]">
              Solicitações, reservas confirmadas e histórico de pagamentos.
            </p>
          </div>
          <Link href="/conta/agenda" className="btn btn-primary btn-sm w-full md:w-auto">
            <CalendarPlus className="h-4 w-4" />
            Agendar nova consulta
          </Link>
        </div>

        {sp.erro === "ocupado" && (
          <div className="card border-rose-200 bg-rose-50/85 p-4 text-rose-950 space-y-2.5">
            <div className="flex items-start gap-2.5">
              <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-rose-600" />
              <div className="min-w-0 flex-1 space-y-1 text-sm">
                <p className="font-semibold">Este horário acabou de ser reservado por outro paciente</p>
                <p className="text-xs leading-relaxed text-rose-900/85">
                  Como a solicitação gratuita ainda não reservava a vaga exclusivamente, outra pessoa confirmou antes. Escolha um novo horário disponível.
                </p>
              </div>
            </div>
            <Link
              href={sp.tipo ? `/conta/agenda?tipo=${sp.tipo}` : "/conta/agenda"}
              className="btn btn-primary btn-sm"
            >
              Escolher outro horário
            </Link>
          </div>
        )}

        {scheduledAppt && (
          <div className="card border-emerald-200 bg-emerald-50/85 p-4 text-emerald-950">
            <div className="flex items-start gap-2.5">
              <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-emerald-600" />
              <div className="space-y-0.5 text-sm">
                <p className="font-semibold">Consulta agendada com sucesso!</p>
                <p className="text-xs text-emerald-900/85">
                  {scheduledAppt.type.name} · {formatWhen(scheduledAppt.start)}
                </p>
              </div>
            </div>
          </div>
        )}

        {requestedAppt && (
          <div className="card border-[color-mix(in_oklab,var(--brand)_30%,transparent)] bg-[color-mix(in_oklab,var(--brand)_7%,var(--surface))] p-4 sm:p-5 space-y-4">
            <div className="flex items-start gap-3">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-[color-mix(in_oklab,var(--brand)_14%,transparent)] text-[var(--brand)]">
                <CheckCircle2 className="h-5 w-5" />
              </div>
              <div className="min-w-0 flex-1 space-y-1">
                <h2 className="font-heading break-words text-xl leading-snug text-[var(--ink)]">
                  Solicitação enviada gratuitamente!
                </h2>
                <p className="break-words text-sm text-[var(--muted)]">
                  <strong className="text-[var(--ink)]">{requestedAppt.type.name}</strong> ·{" "}
                  {formatWhen(requestedAppt.start)} · {formatBRL(requestedAppt.type.priceCents)}
                </p>
              </div>
            </div>

            {requestedAppt.status === "REQUESTED" && !requestedSlotAvailable ? (
              <div className="rounded-2xl border border-amber-200 bg-amber-50 p-3.5 text-xs text-amber-950 space-y-2">
                <p className="font-semibold">Este horário acabou de ser ocupado por outro paciente.</p>
                <Link href={`/conta/agenda?tipo=${requestedAppt.typeId}`} className="btn btn-primary btn-sm">
                  Escolher outro horário
                </Link>
              </div>
            ) : pixEnabled && requestedAppt.type.priceCents > 0 ? (
              <>
                <p className="text-sm leading-relaxed text-[var(--ink)]/90">
                  Seu pedido foi registrado sem custo. Como a solicitação gratuita{" "}
                  <strong>ainda não bloqueia o horário</strong>, outra pessoa pode reservá-lo antes. Quer{" "}
                  <strong>confirmar e já reservar este horário</strong>? Faça o pagamento antecipado via Pix e anexe o
                  comprovante para aprovação da nutricionista.
                </p>
                <div className="flex flex-col gap-2.5 sm:flex-row sm:flex-wrap sm:items-center">
                  <form action={startAdvancePixPayment} className="w-full sm:w-auto">
                    <input type="hidden" name="appointmentId" value={requestedAppt.id} />
                    <button type="submit" className="btn btn-primary w-full sm:w-auto">
                      <QrCode className="h-4 w-4 shrink-0" />
                      Confirmar e reservar com Pix antecipado
                    </button>
                  </form>
                  <Link href="/conta/consultas" className="btn btn-outline btn-sm w-full sm:w-auto">
                    Manter como solicitação gratuita
                  </Link>
                </div>
              </>
            ) : (
              <p className="text-sm leading-relaxed text-[var(--muted)]">
                Seu pedido foi registrado gratuitamente. A clínica analisará e confirmará seu horário em breve.
              </p>
            )}
          </div>
        )}

        {list.length === 0 ? (
          <div className="card flex flex-col items-center justify-center px-6 py-12 text-center">
            <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-2xl bg-[color-mix(in_oklab,var(--brand)_12%,transparent)] text-[var(--brand)]">
              <CalendarDays className="h-6 w-6" />
            </div>
            <h2 className="font-heading text-2xl">Nenhuma consulta ainda</h2>
            <p className="mt-1.5 max-w-sm text-sm text-[var(--muted)]">
              Quando você solicitar ou agendar sua primeira consulta, ela aparecerá aqui com status e opção de confirmação via Pix.
            </p>
          </div>
        ) : (
          <div className="space-y-3">
            {list.map((a) => {
              const st = getStatusMeta(APPOINTMENT_STATUS_META, a.status);
              const pay = getStatusMeta(PAYMENT_STATUS_META, a.paymentStatus);
              const showPayBadge = shouldShowPaymentBadge({
                status: a.status,
                paymentStatus: a.paymentStatus,
                pixPayload: a.pixPayload,
              });
              const isFuture = a.start > new Date();
              const canCancel = ["REQUESTED", "SCHEDULED", "CONFIRMED"].includes(a.status) && isFuture;
              const canStartPix =
                a.status === "REQUESTED" &&
                isFuture &&
                pixEnabled &&
                a.type.priceCents > 0 &&
                !a.pixPayload;
              const needsPix =
                a.status !== "CANCELLED" &&
                isFuture &&
                ["PENDING", "REJECTED"].includes(a.paymentStatus) &&
                Boolean(a.pixPayload);
              const submittedPix =
                a.status !== "CANCELLED" && a.paymentStatus === "SUBMITTED" && Boolean(a.pixPayload);

              return (
                <div key={a.id} className="card p-4 space-y-3">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="min-w-0 flex-1">
                      <p className="font-heading break-words text-lg leading-snug text-[var(--ink)]">{formatWhen(a.start)}</p>
                      <p className="break-words text-xs text-[var(--muted)]">
                        {a.type.name} · {formatBRL(a.type.priceCents)}
                      </p>
                      {a.status === "REQUESTED" && !a.pixPayload && isFuture && (
                        <p className="mt-1 text-[11px] text-[var(--muted)]">
                          Solicitação gratuita — horário ainda não reservado exclusivamente
                        </p>
                      )}
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5">
                      <StatusBadge tone={st.tone}>{st.label}</StatusBadge>
                      {showPayBadge ? (
                        <StatusBadge tone={pay.tone}>Pix: {pay.label}</StatusBadge>
                      ) : (
                        <StatusBadge tone="neutral">Gratuita (sem Pix)</StatusBadge>
                      )}
                    </div>
                  </div>
                  {(canCancel || canStartPix || needsPix || submittedPix) && (
                    <div className="flex flex-wrap items-center gap-2 border-t border-[color-mix(in_oklab,var(--ink)_7%,transparent)] pt-3">
                      {canStartPix && (
                        <form action={startAdvancePixPayment}>
                          <input type="hidden" name="appointmentId" value={a.id} />
                          <button type="submit" className="btn btn-primary btn-sm">
                            <QrCode className="h-3.5 w-3.5" />
                            Confirmar com Pix antecipado
                          </button>
                        </form>
                      )}
                      {needsPix && (
                        <Link href={`/conta/pagamentos?id=${a.id}`} className="btn btn-primary btn-sm">
                          <QrCode className="h-3.5 w-3.5" />
                          {a.paymentStatus === "REJECTED" ? "Reenviar comprovante Pix" : "Pagar / Enviar comprovante"}
                        </Link>
                      )}
                      {submittedPix && (
                        <Link href={`/conta/pagamentos?id=${a.id}`} className="btn btn-ghost btn-sm">
                          <QrCode className="h-3.5 w-3.5" />
                          Ver comprovante enviado
                        </Link>
                      )}
                      {canCancel && (
                        <form action={cancelAppointment}>
                          <input type="hidden" name="id" value={a.id} />
                          <button type="submit" className="btn btn-outline btn-sm text-rose-700">
                            {a.status === "REQUESTED" ? "Cancelar solicitação" : "Cancelar consulta"}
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
