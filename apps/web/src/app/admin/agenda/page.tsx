import Link from "next/link";
import { CalendarDays, CheckCircle2, XCircle } from "lucide-react";
import { AdminShell } from "@/components/admin-shell";
import { EmptyState, InlineNotice, PageHeader, StatusBadge } from "@/components/admin/ui";
import { PdfActionButton } from "@/components/pdf-action-button";
import { prisma, formatWhen, formatBRL } from "@apnutri/db";
import { requireStaff } from "@/lib/session";
import { setPaymentStatus, updateAppointmentStatus } from "@/app/admin/actions";
import {
  APPOINTMENT_STATUS_META,
  PAYMENT_STATUS_META,
  getStatusMeta,
  shouldShowPaymentBadge,
} from "@/lib/admin-labels";

export const dynamic = "force-dynamic";

export default async function AdminAgenda({
  searchParams,
}: {
  searchParams: Promise<{ status?: string; payment?: string; erro?: string }>;
}) {
  const session = await requireStaff();
  const isAdmin = session.role === "ADMIN";
  const { status = "all", payment = "all", erro } = await searchParams;

  const where: Record<string, unknown> = {};
  if (status !== "all") where.status = status;
  if (payment === "pending") {
    where.status = { not: "CANCELLED" };
    where.OR = [
      { paymentStatus: "SUBMITTED" },
      { paymentStatus: { in: ["PENDING", "REJECTED"] }, pixPayload: { not: null } },
    ];
  } else if (payment !== "all") {
    where.paymentStatus = payment;
  }

  const [list, totalCount] = await Promise.all([
    prisma.appointment.findMany({
      where,
      include: { patient: true, type: true, proofs: { orderBy: { createdAt: "desc" } } },
      orderBy: { start: "desc" },
      take: 80,
    }),
    prisma.appointment.count(),
  ]);

  const hasFilters = status !== "all" || payment !== "all";

  return (
    <AdminShell>
      <PageHeader
        title="Agenda de Consultas"
        description="Acompanhe solicitações gratuitas, reservas com comprovante Pix e confirme consultas."
        breadcrumbs={[{ label: "Painel", href: "/admin" }, { label: "Agenda" }]}
        actions={
          <Link href="/admin/disponibilidade" className="btn btn-ghost btn-sm">
            Configurar horários
          </Link>
        }
      />

      {erro === "ocupado" && (
        <div className="mb-5">
          <InlineNotice tone="danger" title="Conflito de horário">
            Não foi possível confirmar ou aprovar esta solicitação porque outro paciente já possui reserva neste mesmo horário.
          </InlineNotice>
        </div>
      )}

      {/* Filter bar */}
      <div className="mb-5 flex flex-wrap items-center gap-2">
        {[
          { label: "Todas", href: "/admin/agenda", active: !hasFilters },
          {
            label: "Solicitadas",
            href: "/admin/agenda?status=REQUESTED",
            active: status === "REQUESTED",
          },
          {
            label: "Comprovantes",
            href: "/admin/agenda?payment=SUBMITTED",
            active: payment === "SUBMITTED",
          },
          {
            label: "Pix pendente",
            href: "/admin/agenda?payment=pending",
            active: payment === "pending",
          },
          {
            label: "Agendadas",
            href: "/admin/agenda?status=SCHEDULED",
            active: status === "SCHEDULED",
          },
          {
            label: "Confirmadas",
            href: "/admin/agenda?status=CONFIRMED",
            active: status === "CONFIRMED",
          },
          {
            label: "Concluídas",
            href: "/admin/agenda?status=COMPLETED",
            active: status === "COMPLETED",
          },
          {
            label: "Canceladas",
            href: "/admin/agenda?status=CANCELLED",
            active: status === "CANCELLED",
          },
        ].map((tab) => (
          <Link
            key={tab.label}
            href={tab.href}
            className={`rounded-full px-3.5 py-1.5 text-xs font-semibold transition ${
              tab.active
                ? "bg-[var(--brand)] text-white shadow-sm"
                : "border border-[color-mix(in_oklab,var(--ink)_10%,transparent)] bg-[var(--surface)] text-[var(--ink)] hover:bg-white"
            }`}
          >
            {tab.label}
          </Link>
        ))}
      </div>

      {list.length === 0 ? (
        <EmptyState
          icon={<CalendarDays className="h-6 w-6" />}
          title={
            totalCount === 0
              ? "Nenhuma consulta agendada ainda"
              : "Nenhuma consulta corresponde a este filtro"
          }
          description={
            totalCount === 0
              ? "Quando pacientes solicitarem ou reservarem pelo site ou WhatsApp, todas as consultas e comprovantes Pix aparecerão aqui."
              : "Limpe o filtro selecionado para visualizar o histórico completo de consultas."
          }
          hint={
            totalCount === 0
              ? "Dica: verifique se há horários de atendimento e tipos de consulta ativos na Central de Setup."
              : undefined
          }
          action={
            hasFilters
              ? { label: "Ver todas as consultas", href: "/admin/agenda" }
              : isAdmin
                ? { label: "Verificar Setup", href: "/admin/setup" }
                : { label: "Definir horários", href: "/admin/disponibilidade" }
          }
          secondaryAction={
            totalCount === 0 && isAdmin ? { label: "Definir horários", href: "/admin/disponibilidade" } : undefined
          }
        />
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
            const latestProof = a.proofs[0];

            return (
              <div key={a.id} className="card p-5 space-y-3">
                <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
                  <div className="space-y-1.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <Link
                        href={`/admin/pacientes/${a.patientId}`}
                        className="font-semibold text-base text-[var(--ink)] hover:text-[var(--brand)] hover:underline"
                      >
                        {a.patient.name}
                      </Link>
                      <StatusBadge tone={st.tone}>{st.label}</StatusBadge>
                      {showPayBadge ? (
                        <StatusBadge tone={pay.tone}>Pix: {pay.label}</StatusBadge>
                      ) : (
                        <StatusBadge tone="neutral">Solicitação gratuita</StatusBadge>
                      )}
                    </div>
                    <p className="text-sm text-[var(--muted)]">
                      {formatWhen(a.start)} · {a.type.name} · {formatBRL(a.type.priceCents)}
                    </p>
                    {latestProof && (
                      <PdfActionButton
                        href={latestProof.filePath}
                        shareTitle={`Comprovante Pix — ${a.patient.name}`}
                        iconVariant="external"
                        className="inline-flex items-center gap-1 text-xs font-semibold text-[var(--brand)] hover:underline"
                      >
                        <span>
                          Ver comprovante Pix enviado
                          {a.proofs.length > 1 ? ` (mais recente de ${a.proofs.length})` : ""}
                        </span>
                      </PdfActionButton>
                    )}
                  </div>

                  <div className="flex flex-col gap-2.5 sm:flex-row sm:flex-wrap sm:gap-3">
                    <form action={updateAppointmentStatus} className="flex items-center gap-2">
                      <input type="hidden" name="id" value={a.id} />
                      <select name="status" className="input flex-1 sm:!w-40 !py-1.5 text-xs" defaultValue={a.status}>
                        {(["REQUESTED", "SCHEDULED", "CONFIRMED", "COMPLETED", "CANCELLED", "NO_SHOW"] as const).map(
                          (s) => (
                            <option key={s} value={s}>
                              {APPOINTMENT_STATUS_META[s]?.label || s}
                            </option>
                          ),
                        )}
                      </select>
                      <button type="submit" className="btn btn-ghost btn-sm shrink-0">
                        Salvar
                      </button>
                    </form>

                    <form action={setPaymentStatus} className="flex items-center gap-2">
                      <input type="hidden" name="id" value={a.id} />
                      <select
                        name="paymentStatus"
                        className="input flex-1 sm:!w-44 !py-1.5 text-xs"
                        defaultValue={a.paymentStatus}
                      >
                        {(["PENDING", "SUBMITTED", "PAID", "REJECTED", "WAIVED"] as const).map((s) => (
                          <option key={s} value={s}>
                            Pix: {PAYMENT_STATUS_META[s]?.label || s}
                          </option>
                        ))}
                      </select>
                      <button type="submit" className="btn btn-primary btn-sm shrink-0">
                        Atualizar Pix
                      </button>
                    </form>
                  </div>
                </div>

                {a.paymentStatus === "SUBMITTED" && (
                  <div className="flex flex-wrap items-center gap-2 border-t border-[color-mix(in_oklab,var(--ink)_7%,transparent)] pt-3">
                    <form action={setPaymentStatus}>
                      <input type="hidden" name="id" value={a.id} />
                      <input type="hidden" name="paymentStatus" value="PAID" />
                      <button type="submit" className="btn btn-primary btn-sm">
                        <CheckCircle2 className="h-3.5 w-3.5" />
                        Aprovar Pix e Confirmar
                      </button>
                    </form>
                    <form action={setPaymentStatus}>
                      <input type="hidden" name="id" value={a.id} />
                      <input type="hidden" name="paymentStatus" value="REJECTED" />
                      <button type="submit" className="btn btn-outline btn-sm text-rose-700">
                        <XCircle className="h-3.5 w-3.5" />
                        Recusar comprovante
                      </button>
                    </form>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </AdminShell>
  );
}
