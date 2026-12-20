import Link from "next/link";
import { CalendarDays, ExternalLink } from "lucide-react";
import { AdminShell } from "@/components/admin-shell";
import { EmptyState, PageHeader, StatusBadge } from "@/components/admin/ui";
import { prisma, formatWhen, formatBRL } from "@apnutri/db";
import { requireStaff } from "@/lib/session";
import { setPaymentStatus, updateAppointmentStatus } from "@/app/admin/actions";
import { APPOINTMENT_STATUS_META, getStatusMeta, PAYMENT_STATUS_META } from "@/lib/admin-labels";

export const dynamic = "force-dynamic";

export default async function AdminAgenda({
  searchParams,
}: {
  searchParams: Promise<{ status?: string; payment?: string }>;
}) {
  const session = await requireStaff();
  const isAdmin = session.role === "ADMIN";
  const { status = "all", payment = "all" } = await searchParams;

  const where: Record<string, unknown> = {};
  if (status !== "all") where.status = status;
  if (payment === "pending") where.paymentStatus = { in: ["PENDING", "SUBMITTED"] };
  else if (payment !== "all") where.paymentStatus = payment;

  const [list, totalCount] = await Promise.all([
    prisma.appointment.findMany({
      where,
      include: { patient: true, type: true, proofs: true },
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
        description="Acompanhe agendamentos, atualize status das consultas e confirme comprovantes de pagamento Pix."
        breadcrumbs={[{ label: "Painel", href: "/admin" }, { label: "Agenda" }]}
        actions={
          <Link href="/admin/disponibilidade" className="btn btn-ghost btn-sm">
            Configurar horários
          </Link>
        }
      />

      {/* Filter bar */}
      <div className="mb-5 flex flex-wrap items-center gap-2">
        {[
          { label: "Todas", href: "/admin/agenda", active: !hasFilters },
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
              ? "Quando pacientes agendarem pelo site ou pelo WhatsApp, todas as consultas e comprovantes Pix aparecerão organizados aqui."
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
            return (
              <div key={a.id} className="card p-5">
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
                      <StatusBadge tone={pay.tone}>Pix: {pay.label}</StatusBadge>
                    </div>
                    <p className="text-sm text-[var(--muted)]">
                      {formatWhen(a.start)} · {a.type.name} · {formatBRL(a.type.priceCents)}
                    </p>
                    {a.proofs[0] && (
                      <a
                        className="inline-flex items-center gap-1 text-xs font-semibold text-[var(--brand)] hover:underline"
                        href={a.proofs[0].filePath}
                        target="_blank"
                        rel="noreferrer"
                      >
                        <ExternalLink className="h-3.5 w-3.5" />
                        Ver comprovante Pix enviado
                      </a>
                    )}
                  </div>

                  <div className="flex flex-col gap-2.5 sm:flex-row sm:flex-wrap sm:gap-3">
                    <form action={updateAppointmentStatus} className="flex items-center gap-2">
                      <input type="hidden" name="id" value={a.id} />
                      <select name="status" className="input flex-1 sm:!w-40 !py-1.5 text-xs" defaultValue={a.status}>
                        {(["SCHEDULED", "CONFIRMED", "COMPLETED", "CANCELLED", "NO_SHOW"] as const).map((s) => (
                          <option key={s} value={s}>
                            {APPOINTMENT_STATUS_META[s]?.label || s}
                          </option>
                        ))}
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
              </div>
            );
          })}
        </div>
      )}
    </AdminShell>
  );
}
