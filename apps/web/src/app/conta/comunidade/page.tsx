import Link from "next/link";
import { Trophy, Users, ShieldCheck, Check, HeartHandshake } from "lucide-react";
import { PatientShell } from "@/components/patient-shell";
import { CHALLENGE_KIND_LABELS, getInitials } from "@/lib/admin-labels";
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
        patient: {
          select: {
            id: true,
            name: true,
            profile: { select: { communityAlias: true, communityOptIn: true } },
          },
        },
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
      <div className="space-y-5">
        <div className="hidden md:block">
          <h1 className="font-heading text-4xl">Comunidade & Desafios</h1>
          <p className="mt-1 text-sm text-[var(--muted)]">
            Participe de desafios coletivos e compartilhe conquistas com privacidade (seu apelido é configurável).
          </p>
        </div>

        {/* Active challenges */}
        {challenges.length > 0 && (
          <section className="space-y-3">
            <p className="text-xs font-bold uppercase tracking-wider text-[var(--muted)]">Desafios ativos</p>
            <div className="grid gap-3.5 md:grid-cols-2">
              {challenges.map((c) => {
                const mine = c.participations.find((p) => p.patientId === session.user.id);
                const pct = mine ? Math.min(100, Math.round((mine.progress / Math.max(1, c.targetValue)) * 100)) : 0;
                return (
                  <div key={c.id} className="card p-4 sm:p-5 space-y-3">
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex items-center gap-2.5">
                        <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[color-mix(in_oklab,var(--accent)_14%,transparent)] text-[var(--accent)]">
                          <Trophy className="h-5 w-5" />
                        </div>
                        <div>
                          <p className="text-[11px] font-bold uppercase tracking-wider text-[var(--accent)]">
                            {CHALLENGE_KIND_LABELS[c.kind] || c.kind}
                          </p>
                          <h2 className="font-heading text-lg leading-snug text-[var(--ink)]">{c.title}</h2>
                        </div>
                      </div>
                      <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-[var(--paper)] px-2.5 py-1 text-[11px] font-medium text-[var(--muted)]">
                        <Users className="h-3 w-3" />
                        {c.participations.length}
                      </span>
                    </div>

                    <p className="text-xs leading-relaxed text-[var(--muted)]">{c.description}</p>

                    {mine ? (
                      <div className="space-y-2.5 pt-1">
                        <div className="flex justify-between text-xs font-semibold">
                          <span className="text-[var(--ink)]">
                            {mine.progress} / {c.targetValue} {c.unit}
                          </span>
                          <span className="text-[var(--brand)]">{pct}%</span>
                        </div>
                        <div className="h-2.5 overflow-hidden rounded-full bg-[var(--paper)]">
                          <div className="h-full rounded-full bg-[var(--brand)] transition-all" style={{ width: `${pct}%` }} />
                        </div>
                        <form action={checkInChallenge}>
                          <input type="hidden" name="challengeId" value={c.id} />
                          <input type="hidden" name="increment" value="1" />
                          <button type="submit" className="btn btn-primary btn-sm w-full">
                            <Check className="h-4 w-4" />
                            Check-in de hoje
                          </button>
                        </form>
                      </div>
                    ) : (
                      <form action={joinChallenge}>
                        <input type="hidden" name="challengeId" value={c.id} />
                        <button type="submit" className="btn btn-ghost btn-sm w-full">
                          Entrar no desafio
                        </button>
                      </form>
                    )}
                  </div>
                );
              })}
            </div>
          </section>
        )}

        {/* Community wall */}
        <section className="card p-4 sm:p-6 space-y-4">
          <h2 className="font-heading text-2xl">Mural de conquistas</h2>

          {optIn ? (
            <form action={createCommunityPost} className="space-y-2.5">
              <p className="text-xs text-[var(--muted)]">
                Publicando como <strong className="text-[var(--ink)]">{profile?.communityAlias || session.user.name.split(" ")[0]}</strong>
              </p>
              <textarea
                className="input min-h-24"
                name="body"
                placeholder="Compartilhe uma receita que deu certo, uma conquista da semana ou mensagem de incentivo…"
                required
              />
              <button type="submit" className="btn btn-primary btn-sm w-full sm:w-auto">
                Publicar no mural
              </button>
            </form>
          ) : (
            <div className="flex items-start gap-3 rounded-2xl bg-[var(--paper)]/75 p-4 text-sm">
              <ShieldCheck className="mt-0.5 h-5 w-5 shrink-0 text-[var(--brand)]" />
              <div>
                <p className="font-semibold text-[var(--ink)]">Sua privacidade em primeiro lugar (LGPD)</p>
                <p className="mt-1 text-xs leading-relaxed text-[var(--muted)]">
                  Para publicar no mural da comunidade, ative a participação e escolha um apelido em{" "}
                  <Link href="/conta/dados" className="font-semibold text-[var(--brand)] underline">
                    Meus dados
                  </Link>
                  .
                </p>
              </div>
            </div>
          )}

          <div className="space-y-3 pt-1">
            {posts.map((p) => {
              const reacted = p.reactions.some((r) => r.userId === session.user.id);
              const alias = p.patient.profile?.communityAlias || p.patient.name.split(" ")[0];
              return (
                <div
                  key={p.id}
                  className="rounded-2xl border border-[color-mix(in_oklab,var(--ink)_8%,transparent)] bg-white p-4 space-y-2.5"
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <span className="flex h-7 w-7 items-center justify-center rounded-full bg-[color-mix(in_oklab,var(--brand)_12%,transparent)] text-[11px] font-bold text-[var(--brand)]">
                        {getInitials(alias)}
                      </span>
                      <strong className="text-xs text-[var(--ink)]">{alias}</strong>
                    </div>
                    <span className="text-[11px] text-[var(--muted)]">{p.createdAt.toLocaleDateString("pt-BR")}</span>
                  </div>
                  <p className="text-sm leading-relaxed text-[var(--ink)]">{p.body}</p>
                  <form action={toggleCommunityReaction}>
                    <input type="hidden" name="postId" value={p.id} />
                    <button type="submit" className={`btn btn-sm ${reacted ? "btn-primary" : "btn-ghost"}`}>
                      <HeartHandshake className="h-3.5 w-3.5" />
                      <span>Apoiar ({p.reactions.length})</span>
                    </button>
                  </form>
                </div>
              );
            })}
            {posts.length === 0 && (
              <p className="py-4 text-center text-sm text-[var(--muted)]">Seja o primeiro a compartilhar uma conquista!</p>
            )}
          </div>
        </section>
      </div>
    </PatientShell>
  );
}
