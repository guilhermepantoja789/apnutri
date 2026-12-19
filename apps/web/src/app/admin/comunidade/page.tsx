import { AdminShell } from "@/components/admin-shell";
import { prisma } from "@apnutri/db";
import { requireAdmin } from "@/lib/session";
import { saveChallenge, toggleCommunityPostHidden } from "@/app/admin/actions";

export default async function AdminComunidadePage() {
  await requireAdmin();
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
      <h1 className="font-heading text-4xl">Comunidade & Desafios</h1>
      <p className="mt-1 text-sm text-[var(--muted)]">
        Crie desafios coletivos para engajar os pacientes e modere o mural (privacidade LGPD com opt-in e apelido).
      </p>

      <form action={saveChallenge} className="card mt-6 grid gap-3 p-6 md:grid-cols-3">
        <h2 className="font-heading text-2xl md:col-span-3">Novo desafio coletivo</h2>
        <input className="input md:col-span-2" name="title" placeholder="Ex.: 14 dias de constância nas refeições" required />
        <select className="input" name="kind" defaultValue="HYDRATION">
          <option value="HYDRATION">Hidratação</option>
          <option value="ADHERENCE">Constância no plano</option>
          <option value="RECIPE">Receitas saudáveis</option>
          <option value="CUSTOM">Personalizado</option>
        </select>
        <input className="input" type="number" name="targetValue" defaultValue="7" placeholder="Meta numérica" />
        <input className="input" name="unit" defaultValue="dias" placeholder="Unidade (ex: dias, litros)" />
        <input className="input" type="number" name="durationDays" defaultValue="14" placeholder="Duração (dias)" />
        <textarea className="input md:col-span-3" name="description" placeholder="Descrição do desafio…" required />
        <button className="btn btn-primary md:col-span-3">Criar desafio</button>
      </form>

      <div className="mt-6 grid gap-4 md:grid-cols-2">
        {challenges.map((c) => (
          <div key={c.id} className="card p-5">
            <p className="text-xs font-semibold uppercase text-[var(--accent)]">{c.kind}</p>
            <h3 className="font-heading text-xl">{c.title}</h3>
            <p className="mt-1 text-sm text-[var(--muted)]">{c.description}</p>
            <p className="mt-2 text-xs text-[var(--muted)]">
              Meta: {c.targetValue} {c.unit} · {c.participations.length} participante(s) · até{" "}
              {c.endDate.toLocaleDateString("pt-BR")}
            </p>
          </div>
        ))}
      </div>

      <div className="card mt-6 p-6 space-y-3">
        <h2 className="font-heading text-2xl">Moderação do mural</h2>
        {posts.map((p) => (
          <div key={p.id} className="flex items-start justify-between gap-3 border-b pb-3 text-sm">
            <div className={p.hidden ? "opacity-50 line-through" : ""}>
              <p className="text-xs text-[var(--muted)]">
                Apelido: <strong>{p.patient.profile?.communityAlias || p.patient.name.split(" ")[0]}</strong> ({p.patient.name}) ·{" "}
                {p.createdAt.toLocaleDateString("pt-BR")} · {p.reactions.length} reações
              </p>
              <p className="mt-1">{p.body}</p>
            </div>
            <form action={toggleCommunityPostHidden}>
              <input type="hidden" name="id" value={p.id} />
              <input type="hidden" name="hidden" value={p.hidden ? "false" : "true"} />
              <button className="btn btn-ghost !py-1 text-xs">{p.hidden ? "Exibir" : "Ocultar"}</button>
            </form>
          </div>
        ))}
        {posts.length === 0 && <p className="text-sm text-[var(--muted)]">Nenhuma publicação na comunidade ainda.</p>}
      </div>
    </AdminShell>
  );
}
