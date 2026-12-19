import Link from "next/link";
import { PatientShell } from "@/components/patient-shell";
import { requirePatient } from "@/lib/session";
import { prisma } from "@apnutri/db";
import { checkInChallenge, createCommunityPost, joinChallenge, toggleCommunityReaction } from "@/app/conta/actions";

export default async function ComunidadePage() {
  const session = await requirePatient();
  const [profile, challenges, posts] = await Promise.all([
    prisma.patientProfile.findUnique({ where: { userId: session.user.id } }),
    prisma.challenge.findMany({
      where: { active: true },
      include: { participations: true },
      orderBy: { createdAt: "desc" },
    }),
    prisma.communityPost.findMany({
      where: { hidden: false },
      include: {
        patient: { include: { profile: true } },
        challenge: true,
        reactions: true,
      },
      orderBy: { createdAt: "desc" },
      take: 30,
    }),
  ]);

  const optIn = Boolean(profile?.communityOptIn);

  return (
    <PatientShell>
      <h1 className="font-heading text-4xl">Comunidade & Desafios</h1>
      <p className="mt-1 text-sm text-[var(--muted)]">
        Participe de desafios coletivos e compartilhe conquistas com privacidade (seu apelido é configurável).
      </p>

      {/* Active challenges */}
      <div className="mt-6 grid gap-4 md:grid-cols-2">
        {challenges.map((c) => {
          const mine = c.participations.find((p) => p.patientId === session.user.id);
          const pct = mine ? Math.min(100, Math.round((mine.progress / Math.max(1, c.targetValue)) * 100)) : 0;
          return (
            <div key={c.id} className="card p-5 space-y-3">
              <div className="flex items-start justify-between">
                <div>
                  <p className="text-xs font-semibold uppercase text-[var(--accent)]">{c.kind}</p>
                  <h2 className="font-heading text-xl">{c.title}</h2>
                </div>
                <span className="text-xs text-[var(--muted)]">{c.participations.length} participando</span>
              </div>
              <p className="text-sm text-[var(--muted)]">{c.description}</p>
              {mine ? (
                <div className="space-y-2">
                  <div className="flex justify-between text-xs font-medium">
                    <span>
                      Seu progresso: {mine.progress} / {c.targetValue} {c.unit}
                    </span>
                    <span>{pct}%</span>
                  </div>
                  <div className="h-2 overflow-hidden rounded-full bg-[var(--paper)]">
                    <div className="h-full rounded-full bg-[var(--brand)]" style={{ width: `${pct}%` }} />
                  </div>
                  <form action={checkInChallenge}>
                    <input type="hidden" name="challengeId" value={c.id} />
                    <input type="hidden" name="increment" value="1" />
                    <button className="btn btn-primary !py-1.5 text-xs">+ Registrar check-in de hoje</button>
                  </form>
                </div>
              ) : (
                <form action={joinChallenge}>
                  <input type="hidden" name="challengeId" value={c.id} />
                  <button className="btn btn-ghost !py-1.5 text-xs">Entrar no desafio</button>
                </form>
              )}
            </div>
          );
        })}
      </div>

      {/* Community wall */}
      <div className="card mt-6 p-6 space-y-4">
        <h2 className="font-heading text-2xl">Mural de conquistas e receitas</h2>

        {optIn ? (
          <form action={createCommunityPost} className="space-y-2">
            <p className="text-xs text-[var(--muted)]">
              Publicando como <strong>{profile?.communityAlias || session.user.name.split(" ")[0]}</strong>
            </p>
            <textarea
              className="input min-h-20"
              name="body"
              placeholder="Compartilhe uma receita que deu certo, uma conquista da semana ou mensagem de incentivo…"
              required
            />
            <button className="btn btn-primary text-sm">Publicar no mural</button>
          </form>
        ) : (
          <div className="rounded-xl bg-[var(--paper)] p-4 text-sm">
            <p className="font-medium">Sua privacidade em primeiro lugar (LGPD)</p>
            <p className="mt-1 text-xs text-[var(--muted)]">
              Para publicar no mural da comunidade, ative a participação e escolha um apelido em{" "}
              <Link href="/conta/dados" className="font-semibold text-[var(--brand)] underline">
                Meus dados
              </Link>
              .
            </p>
          </div>
        )}

        <div className="space-y-3 pt-2">
          {posts.map((p) => {
            const reacted = p.reactions.some((r) => r.userId === session.user.id);
            const alias = p.patient.profile?.communityAlias || p.patient.name.split(" ")[0];
            return (
              <div key={p.id} className="rounded-xl border bg-white p-4 space-y-2">
                <div className="flex justify-between text-xs text-[var(--muted)]">
                  <strong>{alias}</strong>
                  <span>{p.createdAt.toLocaleDateString("pt-BR")}</span>
                </div>
                <p className="text-sm">{p.body}</p>
                <form action={toggleCommunityReaction}>
                  <input type="hidden" name="postId" value={p.id} />
                  <button className={`btn !px-3 !py-1 text-xs ${reacted ? "btn-primary" : "btn-ghost"}`}>
                    👏 Apoiar ({p.reactions.length})
                  </button>
                </form>
              </div>
            );
          })}
          {posts.length === 0 && <p className="text-sm text-[var(--muted)]">Seja o primeiro a compartilhar uma conquista!</p>}
        </div>
      </div>
    </PatientShell>
  );
}
