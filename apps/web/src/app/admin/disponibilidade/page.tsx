import { CalendarClock, CalendarOff, Plus, Trash2 } from "lucide-react";
import { AdminShell } from "@/components/admin-shell";
import { EmptyState, PageHeader, SectionCard, StatusBadge } from "@/components/admin/ui";
import { prisma, minutesToLabel } from "@apnutri/db";
import { requireAdmin } from "@/lib/session";
import { deleteAvailability, deleteBlock, saveAvailability, saveBlock } from "@/app/admin/actions";
import { WEEKDAYS_FULL, WEEKDAYS_SHORT } from "@/lib/admin-labels";

export const dynamic = "force-dynamic";

export default async function DisponibilidadePage() {
  await requireAdmin();
  const [rules, blocks] = await Promise.all([
    prisma.availabilityRule.findMany({ orderBy: [{ weekday: "asc" }, { startMin: "asc" }] }),
    prisma.blockedSlot.findMany({ orderBy: { start: "asc" }, take: 50 }),
  ]);

  const byWeekday = Array.from({ length: 7 }, (_, day) => ({
    day,
    label: WEEKDAYS_FULL[day],
    short: WEEKDAYS_SHORT[day],
    items: rules.filter((r) => r.weekday === day),
  }));

  return (
    <AdminShell>
      <PageHeader
        title="Horários & Bloqueios"
        description="Defina suas faixas semanais de atendimento e bloqueie datas específicas (feriados, férias ou compromissos)."
        breadcrumbs={[{ label: "Painel", href: "/admin" }, { label: "Horários & Bloqueios" }]}
        badge={
          <StatusBadge tone={rules.length > 0 ? "success" : "warning"} dot>
            {rules.length} faixa(s) ativa(s)
          </StatusBadge>
        }
      />

      <div className="space-y-6">
        <SectionCard
          title="Adicionar Faixa Semanal"
          description="Escolha o dia da semana e o horário de início e término do atendimento."
        >
          <form action={saveAvailability} className="grid gap-3 md:grid-cols-4 md:items-end">
            <label className="block space-y-1.5">
              <span className="text-xs font-semibold">Dia da semana</span>
              <select name="weekday" className="input" defaultValue="1">
                {WEEKDAYS_FULL.map((d, i) => (
                  <option key={d} value={i}>
                    {d}
                  </option>
                ))}
              </select>
            </label>
            <label className="block space-y-1.5">
              <span className="text-xs font-semibold">Início</span>
              <input className="input" type="time" name="startTime" defaultValue="08:00" required />
            </label>
            <label className="block space-y-1.5">
              <span className="text-xs font-semibold">Término</span>
              <input className="input" type="time" name="endTime" defaultValue="18:00" required />
            </label>
            <button type="submit" className="btn btn-primary">
              <Plus className="h-4 w-4" />
              Adicionar faixa
            </button>
          </form>
        </SectionCard>

        <SectionCard
          title="Grade Semanal Atual"
          description="Os horários livres exibidos na agenda pública são calculados a partir destas faixas."
        >
          {rules.length === 0 ? (
            <EmptyState
              compact
              icon={<CalendarClock className="h-5 w-5" />}
              title="Nenhuma faixa de horário cadastrada"
              description="Adicione pelo menos uma faixa de atendimento acima para que os pacientes consigam visualizar horários livres."
            />
          ) : (
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              {byWeekday.map((col) => (
                <div
                  key={col.day}
                  className={`rounded-2xl border p-3.5 ${
                    col.items.length > 0
                      ? "border-[color-mix(in_oklab,var(--brand)_22%,transparent)] bg-white"
                      : "border-[color-mix(in_oklab,var(--ink)_7%,transparent)] bg-[var(--paper)]/45 opacity-75"
                  }`}
                >
                  <div className="mb-2.5 flex items-center justify-between">
                    <p className="text-sm font-semibold">{col.label}</p>
                    <StatusBadge tone={col.items.length > 0 ? "success" : "neutral"}>
                      {col.items.length > 0 ? `${col.items.length} faixa(s)` : "Fechado"}
                    </StatusBadge>
                  </div>
                  {col.items.length === 0 ? (
                    <p className="text-xs text-[var(--muted)]">Sem atendimento</p>
                  ) : (
                    <div className="space-y-1.5">
                      {col.items.map((r) => (
                        <form
                          key={r.id}
                          action={deleteAvailability}
                          className="flex items-center justify-between gap-2 rounded-xl bg-[var(--paper)]/70 px-2.5 py-1.5 text-xs"
                        >
                          <span className="font-medium">
                            {minutesToLabel(r.startMin)} – {minutesToLabel(r.endMin)}
                          </span>
                          <input type="hidden" name="id" value={r.id} />
                          <button
                            type="submit"
                            className="rounded-md p-1 text-rose-600 hover:bg-rose-50"
                            title="Remover faixa"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </form>
                      ))}
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </SectionCard>

        <SectionCard
          title="Bloqueios Pontuais"
          description="Impede agendamentos em períodos específicos. Eventos do Google Calendar também aparecem aqui."
        >
          <form action={saveBlock} className="grid gap-3 md:grid-cols-4 md:items-end">
            <label className="block space-y-1.5">
              <span className="text-xs font-semibold">Início</span>
              <input className="input" type="datetime-local" name="start" required />
            </label>
            <label className="block space-y-1.5">
              <span className="text-xs font-semibold">Término</span>
              <input className="input" type="datetime-local" name="end" required />
            </label>
            <label className="block space-y-1.5">
              <span className="text-xs font-semibold">Motivo</span>
              <input className="input" name="reason" placeholder="Ex.: Feriado, congresso…" />
            </label>
            <button type="submit" className="btn btn-primary">
              Bloquear período
            </button>
          </form>

          <div className="mt-5">
            {blocks.length === 0 ? (
              <EmptyState
                compact
                icon={<CalendarOff className="h-5 w-5" />}
                title="Nenhum bloqueio cadastrado"
                description="Quando você bloquear férias, feriados ou sincronizar eventos externos do Google Calendar, eles serão listados aqui."
              />
            ) : (
              <div className="divide-y divide-[color-mix(in_oklab,var(--ink)_7%,transparent)] rounded-2xl border border-[color-mix(in_oklab,var(--ink)_8%,transparent)] bg-white">
                {blocks.map((b) => (
                  <div key={b.id} className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 text-sm">
                    <div>
                      <p className="font-medium text-[var(--ink)]">{b.reason || "Período bloqueado"}</p>
                      <p className="text-xs text-[var(--muted)]">
                        {b.start.toLocaleString("pt-BR")} → {b.end.toLocaleString("pt-BR")} · Origem:{" "}
                        <span className="font-medium">{b.source === "manual" ? "Manual" : b.source}</span>
                      </p>
                    </div>
                    <form action={deleteBlock}>
                      <input type="hidden" name="id" value={b.id} />
                      <button type="submit" className="btn btn-ghost btn-sm !text-rose-700">
                        <Trash2 className="h-3.5 w-3.5" />
                        Remover
                      </button>
                    </form>
                  </div>
                ))}
              </div>
            )}
          </div>
        </SectionCard>
      </div>
    </AdminShell>
  );
}
