import { Trophy, MessageCircle, Plus } from "lucide-react";
import { AdminShell } from "@/components/admin-shell";
import { EmptyState, PageHeader, SectionCard, StatusBadge } from "@/components/admin/ui";
import { prisma } from "@apnutri/db";
import { requireStaff } from "@/lib/session";
import { saveChallenge, toggleCommunityPostHidden } from "@/app/admin/actions";
import { CHALLENGE_KIND_LABELS } from "@/lib/admin-labels";

export const dynamic = "force-dynamic";

export default async function AdminComunidadePage() {
  await requireStaff();
  const [challenges, posts] = await Promise.all([
    prisma.challenge.findMany({
      include: { participations: true },
      orderBy: { createdAt: "desc" },
    }),
    prisma.communityPost.findMany({
      include: {
        patient: { include: { profile: true } },
        reactions: true,
        challenge: true,
      },
      orderBy: { createdAt: "desc" },
      take: 30,
    }),
  ]);

  return (
    <AdminShell>
      <PageHeader
        title="Comunidade & Desafios"
        description="Crie desafios coletivos para engajar pacientes e modere o mural comunitário (com privacidade LGPD por apelido e opt-in)."
        breadcrumbs={[{ label: "Painel", href: "/admin" }, { label: "Comunidade" }]}
      />

      <div className="space-y-6">
        <SectionCard title="Novo Desafio Coletivo" description="Pacientes podem aderir e acompanhar o progresso no app.">
          <form action={saveChallenge} className="grid gap-3 md:grid-cols-3">
            <input className="input md:col-span-2" name="title" placeholder="Ex.: 14 dias de constância nas refeições" required />
            <select className="input" name="kind" defaultValue="HYDRATION">
              <option value="HYDRATION">Hidratação</option>
              <option value="ADHERENCE">Constância no plano</option>
              <option value="RECIPE">Receitas saudáveis</option>
              <option value="CUSTOM">Personalizado</option>
            </select>
            <label className="block space-y-1">
              <span className="text-xs font-semibold">Meta numérica</span>
              <input className="input" type="number" name="targetValue" defaultValue="7" />
            </label>
            <label className="block space-y-1">
              <span className="text-xs font-semibold">Unidade</span>
              <input className="input" name="unit" defaultValue="dias" placeholder="dias, litros…" />
            </label>
            <label className="block space-y-1">
              <span className="text-xs font-semibold">Duração (dias)</span>
              <input className="input" type="number" name="durationDays" defaultValue="14" />
            </label>
            <textarea className="input md:col-span-3" name="description" placeholder="Descrição e regras do desafio…" required />
            <div className="flex justify-end md:col-span-3">
              <button type="submit" className="btn btn-primary btn-sm">
                <Plus className="h-4 w-4" />
                Criar desafio
              </button>
            </div>
          </form>
        </SectionCard>

        <SectionCard title={`Desafios (${challenges.length})`}>
          {challenges.length === 0 ? (
            <EmptyState
              compact
              icon={<Trophy className="h-5 w-5" />}
              title="Nenhum desafio criado ainda"
              description="Crie desafios de hidratação, constância ou receitas acima para estimular hábitos saudáveis."
            />
          ) : (
            <div className="grid gap-4 md:grid-cols-2">
              {challenges.map((c) => (
                <div
                  key={c.id}
                  className="rounded-2xl border border-[color-mix(in_oklab,var(--ink)_8%,transparent)] bg-[var(--paper)]/45 p-4 space-y-2"
                >
                  <div className="flex items-center justify-between gap-2">
                    <StatusBadge tone="info">{CHALLENGE_KIND_LABELS[c.kind] || c.kind}</StatusBadge>
                    <StatusBadge tone={c.active ? "success" : "neutral"}>{c.active ? "Ativo" : "Encerrado"}</StatusBadge>
                  </div>
                  <h3 className="font-heading text-xl">{c.title}</h3>
                  <p className="text-xs text-[var(--muted)]">{c.description}</p>
                  <p className="text-xs font-medium text-[var(--ink)]">
                    Meta: {c.targetValue} {c.unit} · {c.participations.length} participante(s) · até{" "}
                    {c.endDate.toLocaleDateString("pt-BR")}
                  </p>
                </div>
              ))}
            </div>
          )}
        </SectionCard>

        <SectionCard title="Moderação do Mural" description="Oculte ou restaure mensagens publicadas pelos pacientes.">
          {posts.length === 0 ? (
            <EmptyState
              compact
              icon={<MessageCircle className="h-5 w-5" />}
              title="Nenhuma publicação no mural ainda"
              description="Quando os pacientes optarem por participar da comunidade e compartilharem conquistas, as postagens aparecerão aqui."
            />
          ) : (
            <div className="divide-y divide-[color-mix(in_oklab,var(--ink)_7%,transparent)]">
              {posts.map((p) => (
                <div key={p.id} className="flex items-start justify-between gap-3 py-3 text-sm first:pt-0 last:pb-0">
                  <div className={p.hidden ? "opacity-50 line-through" : ""}>
                    <p className="text-xs text-[var(--muted)]">
                      Apelido: <strong>{p.patient.profile?.communityAlias || p.patient.name.split(" ")[0]}</strong> (
                      {p.patient.name}) · {p.createdAt.toLocaleDateString("pt-BR")} · {p.reactions.length} reação(ões)
                    </p>
                    <p className="mt-1">{p.body}</p>
                  </div>
                  <form action={toggleCommunityPostHidden}>
                    <input type="hidden" name="id" value={p.id} />
                    <input type="hidden" name="hidden" value={p.hidden ? "false" : "true"} />
                    <button type="submit" className="btn btn-ghost btn-sm">
                      {p.hidden ? "Exibir" : "Ocultar"}
                    </button>
                  </form>
                </div>
              ))}
            </div>
          )}
        </SectionCard>
      </div>
    </AdminShell>
  );
}
