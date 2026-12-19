import Link from "next/link";
import { Workflow, ArrowRight } from "lucide-react";
import { AdminShell } from "@/components/admin-shell";
import { EmptyState, PageHeader, StatusBadge } from "@/components/admin/ui";
import { prisma } from "@apnutri/db";
import { requireAdmin } from "@/lib/session";
import { FLOW_TRIGGER_LABELS } from "@/lib/admin-labels";

export const dynamic = "force-dynamic";

export default async function FluxosPage() {
  await requireAdmin();
  const flows = await prisma.flow.findMany({
    orderBy: [{ isDefault: "desc" }, { name: "asc" }],
    include: { _count: { select: { sessions: true } } },
  });

  return (
    <AdminShell>
      <PageHeader
        title="Fluxos do Assistente"
        description="O mesmo motor de atendimento automático funciona tanto no WhatsApp quanto no chat do site."
        breadcrumbs={[{ label: "Painel", href: "/admin" }, { label: "Fluxos" }]}
      />

      {flows.length === 0 ? (
        <EmptyState
          icon={<Workflow className="h-6 w-6" />}
          title="Nenhum fluxo configurado"
          description="Os fluxos padrão de boas-vindas, agendamento, remarcação, anamnese e Pix ainda não foram carregados no banco."
          hint="Execute `npm run db:seed` no servidor para restaurar os fluxos iniciais."
          action={{ label: "Verificar Setup", href: "/admin/setup" }}
        />
      ) : (
        <div className="grid gap-3 md:grid-cols-2">
          {flows.map((f) => {
            const def = f.definition as { nodes?: unknown[] } | null;
            const nodeCount = Array.isArray(def?.nodes) ? def.nodes.length : 0;
            return (
              <Link
                key={f.id}
                href={`/admin/fluxos/${f.id}`}
                className="card flex flex-col justify-between gap-3 p-5 transition hover:border-[color-mix(in_oklab,var(--brand)_35%,transparent)]"
              >
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <h2 className="font-heading text-xl">{f.name}</h2>
                    <div className="flex items-center gap-1.5">
                      {f.isDefault && <StatusBadge tone="info">Padrão</StatusBadge>}
                      <StatusBadge tone={f.active ? "success" : "neutral"} dot>
                        {f.active ? "Ativo" : "Inativo"}
                      </StatusBadge>
                    </div>
                  </div>
                  <p className="text-xs text-[var(--muted)]">
                    {FLOW_TRIGGER_LABELS[f.trigger] || f.trigger}
                  </p>
                </div>

                <div className="flex items-center justify-between border-t border-[color-mix(in_oklab,var(--ink)_6%,transparent)] pt-3 text-xs text-[var(--muted)]">
                  <span>
                    <code>{f.slug}</code> · {nodeCount} passo(s) · {f._count.sessions} sessão(ões)
                  </span>
                  <span className="inline-flex items-center gap-1 font-semibold text-[var(--brand)]">
                    Editar <ArrowRight className="h-3.5 w-3.5" />
                  </span>
                </div>
              </Link>
            );
          })}
        </div>
      )}
    </AdminShell>
  );
}
