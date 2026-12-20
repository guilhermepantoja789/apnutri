import { ClipboardList, Clock } from "lucide-react";
import { AdminShell } from "@/components/admin-shell";
import { EmptyState, PageHeader, StatusBadge } from "@/components/admin/ui";
import { prisma, formatBRL } from "@apnutri/db";
import { requireStaff } from "@/lib/session";
import { getStatusMeta, MODALITY_META } from "@/lib/admin-labels";
import { AppointmentTypeDialogButton } from "./ui";

export const dynamic = "force-dynamic";

export default async function TiposPage() {
  await requireStaff();
  const types = await prisma.appointmentType.findMany({
    orderBy: { sortOrder: "asc" },
    include: { _count: { select: { appointments: true } } },
  });

  return (
    <AdminShell>
      <PageHeader
        title="Tipos de Consulta"
        description="Configure serviços, duração, intervalo entre atendimentos, valor e modalidade (presencial ou online)."
        breadcrumbs={[{ label: "Painel", href: "/admin" }, { label: "Tipos de Consulta" }]}
        badge={
          <StatusBadge tone={types.some((t) => t.active) ? "success" : "warning"} dot>
            {types.filter((t) => t.active).length} ativo(s)
          </StatusBadge>
        }
        actions={<AppointmentTypeDialogButton />}
      />

      {types.length === 0 ? (
        <EmptyState
          icon={<ClipboardList className="h-6 w-6" />}
          title="Nenhum tipo de consulta cadastrado"
          description="Clique em Novo tipo no topo para liberar o agendamento no site e WhatsApp."
        />
      ) : (
        <div className="grid gap-4 md:grid-cols-2">
          {types.map((t) => {
            const mod = getStatusMeta(MODALITY_META, t.modality);
            return (
              <div key={t.id} className="card flex flex-col justify-between gap-4 p-5">
                <div className="space-y-2">
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <span
                        className="h-3 w-3 shrink-0 rounded-full"
                        style={{ backgroundColor: t.color || "#3F6B4B" }}
                        aria-hidden="true"
                      />
                      <h2 className="font-heading truncate text-2xl">{t.name}</h2>
                    </div>
                    <div className="flex shrink-0 items-center gap-1.5">
                      <StatusBadge tone={mod.tone}>{mod.label}</StatusBadge>
                      <StatusBadge tone={t.active ? "success" : "neutral"} dot>
                        {t.active ? "Ativo" : "Inativo"}
                      </StatusBadge>
                    </div>
                  </div>
                  {t.description && <p className="text-sm text-[var(--muted)]">{t.description}</p>}
                  <div className="flex flex-wrap items-center gap-3 text-xs text-[var(--muted)]">
                    <span className="font-semibold text-[var(--ink)]">{formatBRL(t.priceCents)}</span>
                    <span className="inline-flex items-center gap-1">
                      <Clock className="h-3.5 w-3.5" />
                      {t.durationMin} min (+{t.bufferMin} min intervalo)
                    </span>
                    <span>{t._count.appointments} agendamento(s)</span>
                  </div>
                </div>

                <div className="flex items-center justify-between border-t border-[color-mix(in_oklab,var(--ink)_7%,transparent)] pt-3">
                  <span className="font-mono text-[11px] text-[var(--muted)]">{t.slug}</span>
                  <AppointmentTypeDialogButton type={t} />
                </div>
              </div>
            );
          })}
        </div>
      )}
    </AdminShell>
  );
}
