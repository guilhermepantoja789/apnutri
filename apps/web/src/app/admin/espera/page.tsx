import Link from "next/link";
import { Clock3, Stethoscope } from "lucide-react";
import { AdminShell } from "@/components/admin-shell";
import { EmptyState, PageHeader, StatusBadge } from "@/components/admin/ui";
import { prisma, formatWhen, listActiveProfessionals } from "@apnutri/db";
import { requireReceptionAccess } from "@/lib/session";
import { isSecretaryRole } from "@/lib/rbac";
import { getStatusMeta, WAITLIST_STATUS_META } from "@/lib/admin-labels";
import { updateWaitlistStatus } from "@/app/admin/actions";

export const dynamic = "force-dynamic";

export default async function EsperaAdmin({
  searchParams,
}: {
  searchParams: Promise<{ profissional?: string }>;
}) {
  const session = await requireReceptionAccess();
  const isSecretary = isSecretaryRole(session.role);
  const canFilterAnyProfessional = session.role === "ADMIN" || isSecretary;
  const { profissional } = await searchParams;
  const activeProfessionals = await listActiveProfessionals();

  const selectedProfId = canFilterAnyProfessional
    ? profissional && profissional !== "all"
      ? profissional
      : "all"
    : session.user.id;

  const list = await prisma.waitlistEntry.findMany({
    where: selectedProfId !== "all" ? { nutritionistId: selectedProfId } : {},
    include: {
      patient: { select: { id: true, name: true, phone: true } },
      nutritionist: { select: { id: true, name: true } },
      type: true,
    },
    orderBy: { createdAt: "asc" },
  });

  return (
    <AdminShell>
      <PageHeader
        title="Lista de Espera"
        description="Pacientes aguardando abertura de vaga. Quando uma consulta é cancelada, o sistema dispara ofertas automaticamente por ordem de chegada."
        breadcrumbs={[{ label: "Painel", href: "/admin" }, { label: "Lista de Espera" }]}
      />

      {canFilterAnyProfessional && activeProfessionals.length > 1 && (
        <div className="mb-4 flex flex-wrap items-center gap-2">
          <span className="inline-flex items-center gap-1 text-xs font-semibold text-[var(--muted)] mr-1">
            <Stethoscope className="h-3.5 w-3.5" />
            Profissional:
          </span>
          <Link
            href="/admin/espera"
            className={`rounded-full px-3 py-1 text-xs font-semibold transition ${
              selectedProfId === "all"
                ? "bg-[var(--brand)] text-white shadow-sm"
                : "border border-[color-mix(in_oklab,var(--ink)_10%,transparent)] bg-[var(--surface)] text-[var(--ink)] hover:bg-white"
            }`}
          >
            Todos
          </Link>
          {activeProfessionals.map((prof) => (
            <Link
              key={prof.id}
              href={`/admin/espera?profissional=${prof.id}`}
              className={`rounded-full px-3 py-1 text-xs font-semibold transition ${
                selectedProfId === prof.id
                  ? "bg-[var(--brand)] text-white shadow-sm"
                  : "border border-[color-mix(in_oklab,var(--ink)_10%,transparent)] bg-[var(--surface)] text-[var(--ink)] hover:bg-white"
              }`}
            >
              {prof.name}
            </Link>
          ))}
        </div>
      )}

      {list.length === 0 ? (
        <EmptyState
          icon={<Clock3 className="h-6 w-6" />}
          title="Lista de espera vazia"
          description="Nenhum paciente está aguardando vaga no momento. Quando não houver horário disponível, pacientes podem entrar na fila pelo site ou WhatsApp."
          hint="Assim que uma consulta for cancelada na Agenda, o worker oferece a vaga automaticamente ao próximo da fila."
          action={{ label: "Ver agenda", href: "/admin/agenda" }}
        />
      ) : (
        <div className="space-y-3">
          {list.map((w) => {
            const st = getStatusMeta(WAITLIST_STATUS_META, w.status);
            return (
              <div key={w.id} className="card flex flex-wrap items-center justify-between gap-4 p-4">
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    {isSecretary ? (
                      <span className="font-semibold text-sm text-[var(--ink)]">{w.patient.name}</span>
                    ) : (
                      <Link
                        href={`/admin/pacientes/${w.patientId}`}
                        className="font-semibold text-sm text-[var(--ink)] hover:text-[var(--brand)] hover:underline"
                      >
                        {w.patient.name}
                      </Link>
                    )}
                    <StatusBadge tone={st.tone}>{st.label}</StatusBadge>
                    {w.nutritionist && activeProfessionals.length > 1 && (
                      <StatusBadge tone="info">{w.nutritionist.name}</StatusBadge>
                    )}
                  </div>
                  <p className="text-xs text-[var(--muted)]">
                    {w.type.name} · na fila desde {formatWhen(w.createdAt)}
                    {w.patient.phone ? ` · ${w.patient.phone}` : ""}
                    {w.preferredPeriod ? ` · Preferência: ${w.preferredPeriod}` : ""}
                    {w.offerExpiresAt ? ` · Oferta expira em ${formatWhen(w.offerExpiresAt)}` : ""}
                  </p>
                  {w.notes && <p className="text-xs text-[var(--ink)]/80">{w.notes}</p>}
                </div>

                <form action={updateWaitlistStatus} className="flex items-center gap-2">
                  <input type="hidden" name="id" value={w.id} />
                  <select name="status" defaultValue={w.status} className="input !w-40 !py-1.5 text-xs">
                    {(["ACTIVE", "OFFERED", "BOOKED", "EXPIRED", "CANCELLED"] as const).map((s) => (
                      <option key={s} value={s}>
                        {WAITLIST_STATUS_META[s]?.label || s}
                      </option>
                    ))}
                  </select>
                  <button type="submit" className="btn btn-ghost btn-sm">
                    Atualizar
                  </button>
                </form>
              </div>
            );
          })}
        </div>
      )}
    </AdminShell>
  );
}
