import { ClipboardList, Plus } from "lucide-react";
import { AdminShell } from "@/components/admin-shell";
import { EmptyState, PageHeader, SectionCard, StatusBadge } from "@/components/admin/ui";
import { prisma, formatBRL } from "@apnutri/db";
import { requireStaff } from "@/lib/session";
import { saveType } from "@/app/admin/actions";
import { getStatusMeta, MODALITY_META } from "@/lib/admin-labels";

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
      />

      <div className="space-y-6">
        {types.length === 0 ? (
          <EmptyState
            icon={<ClipboardList className="h-6 w-6" />}
            title="Nenhum tipo de consulta cadastrado"
            description="Crie seu primeiro tipo de consulta abaixo (ex.: Primeira consulta, Retorno, Online) para liberar o agendamento."
          />
        ) : (
          <div className="space-y-4">
            {types.map((t) => {
              const mod = getStatusMeta(MODALITY_META, t.modality);
              return (
                <SectionCard
                  key={t.id}
                  title={t.name}
                  description={`${formatBRL(t.priceCents)} · ${t.durationMin} min (+${t.bufferMin} min intervalo) · ${t._count.appointments} agendamento(s)`}
                  actions={
                    <div className="flex items-center gap-1.5">
                      <StatusBadge tone={mod.tone}>{mod.label}</StatusBadge>
                      <StatusBadge tone={t.active ? "success" : "neutral"} dot>
                        {t.active ? "Ativo" : "Inativo"}
                      </StatusBadge>
                    </div>
                  }
                >
                  <form action={saveType} className="grid gap-3 md:grid-cols-3">
                    <input type="hidden" name="id" value={t.id} />
                    <label className="block space-y-1">
                      <span className="text-xs font-semibold">Nome</span>
                      <input className="input" name="name" defaultValue={t.name} required />
                    </label>
                    <label className="block space-y-1">
                      <span className="text-xs font-semibold">Slug (identificador)</span>
                      <input className="input font-mono text-xs" name="slug" defaultValue={t.slug} required />
                    </label>
                    <label className="block space-y-1">
                      <span className="text-xs font-semibold">Modalidade</span>
                      <select name="modality" className="input" defaultValue={t.modality}>
                        <option value="PRESENTIAL">Presencial</option>
                        <option value="ONLINE">Online</option>
                      </select>
                    </label>

                    <label className="block space-y-1 md:col-span-3">
                      <span className="text-xs font-semibold">Descrição exibida ao paciente</span>
                      <input className="input" name="description" defaultValue={t.description || ""} />
                    </label>

                    <label className="block space-y-1">
                      <span className="text-xs font-semibold">Duração (minutos)</span>
                      <input className="input" name="durationMin" type="number" min={10} defaultValue={t.durationMin} required />
                    </label>
                    <label className="block space-y-1">
                      <span className="text-xs font-semibold">Intervalo / Buffer (minutos)</span>
                      <input className="input" name="bufferMin" type="number" min={0} defaultValue={t.bufferMin} />
                    </label>
                    <label className="block space-y-1">
                      <span className="text-xs font-semibold">Valor (R$)</span>
                      <input className="input" name="price" type="number" step="0.01" min={0} defaultValue={t.priceCents / 100} />
                    </label>

                    <div className="flex flex-wrap items-center justify-between gap-3 pt-2 md:col-span-3">
                      <div className="flex items-center gap-4">
                        <label className="flex items-center gap-2 text-sm">
                          <input type="checkbox" name="active" defaultChecked={t.active} className="accent-[var(--brand)]" />
                          Disponível para agendamento
                        </label>
                        <label className="flex items-center gap-2 text-xs text-[var(--muted)]">
                          Cor:
                          <input type="color" name="color" defaultValue={t.color || "#3F6B4B"} className="h-7 w-8 cursor-pointer rounded border-0 bg-transparent" />
                        </label>
                      </div>
                      <button type="submit" className="btn btn-primary btn-sm">
                        Salvar alterações
                      </button>
                    </div>
                  </form>
                </SectionCard>
              );
            })}
          </div>
        )}

        <SectionCard
          title="Novo Tipo de Consulta"
          description="Crie um novo serviço para aparecer nas opções de agendamento do site e WhatsApp."
        >
          <form action={saveType} className="grid gap-3 md:grid-cols-3">
            <label className="block space-y-1">
              <span className="text-xs font-semibold">Nome *</span>
              <input className="input" name="name" placeholder="Ex.: Consulta de Retorno" required />
            </label>
            <label className="block space-y-1">
              <span className="text-xs font-semibold">Slug *</span>
              <input className="input font-mono text-xs" name="slug" placeholder="retorno-online" required />
            </label>
            <label className="block space-y-1">
              <span className="text-xs font-semibold">Modalidade</span>
              <select name="modality" className="input" defaultValue="PRESENTIAL">
                <option value="PRESENTIAL">Presencial</option>
                <option value="ONLINE">Online</option>
              </select>
            </label>
            <label className="block space-y-1 md:col-span-3">
              <span className="text-xs font-semibold">Descrição</span>
              <input className="input" name="description" placeholder="O que está incluso neste atendimento…" />
            </label>
            <label className="block space-y-1">
              <span className="text-xs font-semibold">Duração (minutos)</span>
              <input className="input" name="durationMin" type="number" min={10} defaultValue={40} required />
            </label>
            <label className="block space-y-1">
              <span className="text-xs font-semibold">Intervalo / Buffer (min)</span>
              <input className="input" name="bufferMin" type="number" min={0} defaultValue={10} />
            </label>
            <label className="block space-y-1">
              <span className="text-xs font-semibold">Valor (R$)</span>
              <input className="input" name="price" type="number" step="0.01" min={0} defaultValue={0} />
            </label>
            <div className="flex items-center justify-between pt-2 md:col-span-3">
              <label className="flex items-center gap-2 text-sm">
                <input type="checkbox" name="active" defaultChecked className="accent-[var(--brand)]" />
                Ativar imediatamente
              </label>
              <button type="submit" className="btn btn-primary btn-sm">
                <Plus className="h-4 w-4" />
                Criar tipo de consulta
              </button>
            </div>
          </form>
        </SectionCard>
      </div>
    </AdminShell>
  );
}
