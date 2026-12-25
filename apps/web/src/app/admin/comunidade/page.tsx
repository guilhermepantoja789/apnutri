import Link from "next/link";
import { Trophy, MessageCircle, ShoppingBag } from "lucide-react";
import { AdminShell } from "@/components/admin-shell";
import { EmptyState, PageHeader, SectionCard, StatusBadge } from "@/components/admin/ui";
import { prisma } from "@apnutri/db";
import { requireStaff } from "@/lib/session";
import { toggleCommunityPostHidden } from "@/app/admin/actions";
import { CHALLENGE_KIND_LABELS } from "@/lib/admin-labels";
import { NewChallengeButton } from "./ui";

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
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <Link href="/admin/vitrine" className="btn btn-ghost btn-sm">
              <ShoppingBag className="h-4 w-4" />
              Vitrine & Indicações
            </Link>
            <NewChallengeButton />
          </div>
        }
      />

      <div className="space-y-6">
        <SectionCard title={`Desafios (${challenges.length})`}>
          {challenges.length === 0 ? (
            <EmptyState
              compact
              icon={<Trophy className="h-5 w-5" />}
              title="Nenhum desafio criado ainda"
              description="Clique em Novo desafio no topo para estimular hábitos saudáveis entre os pacientes."
            />
          ) : (
            <div className="grid gap-4 md:grid-cols-2">
              {challenges.map((c) => (
                <div
                  key={c.id}
                  className="space-y-2 rounded-2xl border border-[color-mix(in_oklab,var(--ink)_8%,transparent)] bg-[var(--paper)]/45 p-4"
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
                  <div className={p.hidden ? "line-through opacity-50" : ""}>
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
