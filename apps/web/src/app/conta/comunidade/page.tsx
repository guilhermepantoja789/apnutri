import Link from "next/link";
import { Trophy, Users, Check, ChefHat, ChevronRight, ShoppingBag, Star, Ticket } from "lucide-react";
import { PatientShell } from "@/components/patient-shell";
import { OptimizedImage } from "@/components/optimized-image";
import { CHALLENGE_KIND_LABELS } from "@/lib/admin-labels";
import { RECOMMENDATION_CATEGORY_MAP, type RecommendationCategoryKey } from "@/lib/vitrine";
import { requirePatient } from "@/lib/session";
import { prisma } from "@apnutri/db";
import { checkInChallenge, joinChallenge } from "@/app/conta/actions";
import {
  CommunityOptInForm,
  CommunityWall,
  ShareAchievementButton,
  type SerializedCommunityPost,
} from "./ui";

const INITIAL_POSTS_LIMIT = 20;

export default async function ComunidadePage() {
  const session = await requirePatient();
  const [profile, challenges, rawPosts, vitrinePreview] = await Promise.all([
    prisma.patientProfile.findUnique({
      where: { userId: session.user.id },
      select: { communityOptIn: true, communityAlias: true },
    }),
    prisma.challenge.findMany({
      where: { active: true },
      select: {
        id: true,
        title: true,
        description: true,
        kind: true,
        targetValue: true,
        unit: true,
        _count: { select: { participations: true } },
        participations: {
          where: { patientId: session.user.id },
          select: { id: true, progress: true, streakDays: true },
          take: 1,
        },
      },
      orderBy: { createdAt: "desc" },
    }),
    prisma.communityPost.findMany({
      where: { hidden: false },
      select: {
        id: true,
        body: true,
        photoPath: true,
        createdAt: true,
        patient: {
          select: {
            name: true,
            profile: { select: { communityAlias: true } },
          },
        },
        _count: { select: { reactions: true } },
        reactions: {
          where: { userId: session.user.id },
          select: { id: true },
        },
      },
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      take: INITIAL_POSTS_LIMIT + 1,
    }),
    prisma.recommendationItem.findMany({
      where: { published: true, archived: false },
      select: {
        id: true,
        title: true,
        brand: true,
        category: true,
        coverPath: true,
        couponCode: true,
        priceHint: true,
        featured: true,
      },
      orderBy: [{ featured: "desc" }, { sortOrder: "asc" }, { createdAt: "desc" }],
      take: 6,
    }),
  ]);

  const hasMore = rawPosts.length > INITIAL_POSTS_LIMIT;
  const pagePosts = hasMore ? rawPosts.slice(0, INITIAL_POSTS_LIMIT) : rawPosts;
  const initialNextCursor = hasMore ? pagePosts[pagePosts.length - 1]?.id ?? null : null;

  const serializedPosts: SerializedCommunityPost[] = pagePosts.map((p) => ({
    id: p.id,
    body: p.body,
    photoPath: p.photoPath || null,
    createdAtLabel: p.createdAt.toLocaleDateString("pt-BR"),
    alias: p.patient.profile?.communityAlias || p.patient.name.split(" ")[0],
    reacted: p.reactions.length > 0,
    reactionsCount: p._count.reactions,
  }));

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

        {/* Visual cross-links to Daily Dish Menu & Supplements Showcase */}
        <div className="grid gap-3 md:grid-cols-2">
          <Link
            href="/conta/feed"
            className="card card-interactive flex items-center justify-between gap-3 bg-gradient-to-r from-[color-mix(in_oklab,var(--brand)_10%,var(--surface))] to-[var(--surface)] p-4"
          >
            <div className="flex min-w-0 items-center gap-3">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[var(--brand)] text-white shadow-xs">
                <ChefHat className="h-5 w-5" />
              </div>
              <div className="min-w-0 flex-1">
                <p className="font-heading break-words text-lg leading-tight text-[var(--ink)]">
                  Cardápio & Feed de Pratos
                </p>
                <p className="line-clamp-2 text-xs leading-snug text-[var(--muted)]">
                  Sugestões visuais para cada refeição com ficha nutricional
                </p>
              </div>
            </div>
            <ChevronRight className="h-5 w-5 shrink-0 text-[var(--brand)]" />
          </Link>

          <Link
            href="/conta/vitrine"
            className="card card-interactive flex items-center justify-between gap-3 bg-gradient-to-r from-[color-mix(in_oklab,var(--accent)_12%,var(--surface))] to-[var(--surface)] p-4"
          >
            <div className="flex min-w-0 items-center gap-3">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[var(--accent)] text-white shadow-xs">
                <ShoppingBag className="h-5 w-5" />
              </div>
              <div className="min-w-0 flex-1">
                <p className="font-heading break-words text-lg leading-tight text-[var(--ink)]">
                  Vitrine & Indicações
                </p>
                <p className="line-clamp-2 text-xs leading-snug text-[var(--muted)]">
                  Suplementos, medicamentos e produtos selecionados pela nutri
                </p>
              </div>
            </div>
            <ChevronRight className="h-5 w-5 shrink-0 text-[var(--accent)]" />
          </Link>
        </div>

        {/* Visual Vitrine Preview Strip inside Comunidade */}
        {vitrinePreview.length > 0 && (
          <section className="space-y-2.5">
            <div className="flex items-center justify-between gap-2 px-0.5">
              <p className="text-xs font-bold uppercase tracking-wider text-[var(--muted)]">
                Indicações da nutricionista
              </p>
              <Link href="/conta/vitrine" className="shrink-0 text-xs font-semibold text-[var(--brand)] hover:underline">
                Abrir vitrine
              </Link>
            </div>
            <div className="no-scrollbar flex gap-3 overflow-x-auto pb-1">
              {vitrinePreview.map((item) => {
                const meta = RECOMMENDATION_CATEGORY_MAP[item.category as RecommendationCategoryKey];
                return (
                  <Link
                    key={item.id}
                    href={`/conta/vitrine?item=${item.id}`}
                    className="card card-interactive w-48 shrink-0 overflow-hidden sm:w-52"
                  >
                    <div className="relative aspect-[4/3] w-full bg-[var(--paper)]">
                      {item.coverPath ? (
                        <OptimizedImage
                          src={item.coverPath}
                          alt={item.title}
                          width={400}
                          fit="cover"
                          className="h-full w-full"
                        />
                      ) : (
                        <div
                          className={`flex h-full w-full items-center justify-center bg-gradient-to-br ${meta.gradientClass}`}
                        >
                          <ShoppingBag className="h-7 w-7 text-[var(--brand)]/70" />
                        </div>
                      )}
                      <span className="glass-badge pointer-events-none absolute left-2 top-2 inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-semibold">
                        {item.featured && <Star className="h-2.5 w-2.5 fill-amber-300 text-amber-300" />}
                        {meta.shortLabel}
                      </span>
                      {item.couponCode && (
                        <span className="glass-badge pointer-events-none absolute bottom-2 left-2 inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-bold">
                          <Ticket className="h-2.5 w-2.5 text-amber-300" />
                          {item.couponCode}
                        </span>
                      )}
                    </div>
                    <div className="space-y-0.5 px-3 py-2.5">
                      {item.brand && (
                        <p className="truncate text-[10px] font-bold uppercase tracking-wider text-[var(--brand)]">
                          {item.brand}
                        </p>
                      )}
                      <p className="line-clamp-1 text-xs font-semibold text-[var(--ink)]">{item.title}</p>
                      <p className="truncate text-[11px] text-[var(--muted)]">
                        {item.priceHint || "Toque para ver detalhes"}
                      </p>
                    </div>
                  </Link>
                );
              })}
            </div>
          </section>
        )}

        {/* Active challenges */}
        {challenges.length > 0 && (
          <section className="space-y-3">
            <p className="text-xs font-bold uppercase tracking-wider text-[var(--muted)]">Desafios ativos</p>
            <div className="grid gap-3.5 md:grid-cols-2">
              {challenges.map((c) => {
                const mine = c.participations[0];
                const pct = mine ? Math.min(100, Math.round((mine.progress / Math.max(1, c.targetValue)) * 100)) : 0;
                return (
                  <div key={c.id} className="card p-4 sm:p-5 space-y-3">
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex min-w-0 flex-1 items-center gap-2.5">
                        <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[color-mix(in_oklab,var(--accent)_14%,transparent)] text-[var(--accent)]">
                          <Trophy className="h-5 w-5" />
                        </div>
                        <div className="min-w-0 flex-1">
                          <p className="text-[11px] font-bold uppercase tracking-wider text-[var(--accent)]">
                            {CHALLENGE_KIND_LABELS[c.kind] || c.kind}
                          </p>
                          <h2 className="font-heading break-words [overflow-wrap:anywhere] text-lg leading-snug text-[var(--ink)]">
                            {c.title}
                          </h2>
                        </div>
                      </div>
                      <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-[var(--paper)] px-2.5 py-1 text-[11px] font-medium text-[var(--muted)]">
                        <Users className="h-3 w-3" />
                        {c._count.participations}
                      </span>
                    </div>

                    <p className="whitespace-pre-wrap break-words [overflow-wrap:anywhere] text-xs leading-relaxed text-[var(--muted)]">
                      {c.description}
                    </p>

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
        <section className="card space-y-4 p-4 sm:p-6">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="font-heading text-2xl">Mural de conquistas</h2>
            {optIn && (
              <ShareAchievementButton alias={profile?.communityAlias || session.user.name.split(" ")[0]} />
            )}
          </div>

          {!optIn && (
            <CommunityOptInForm defaultAlias={profile?.communityAlias || ""} />
          )}

          <CommunityWall
            initialPosts={serializedPosts}
            initialNextCursor={initialNextCursor}
          />
        </section>
      </div>
    </PatientShell>
  );
}
