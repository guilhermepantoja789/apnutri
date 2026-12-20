import { Heart, Bookmark, PlayCircle, Pin, Newspaper, SendHorizontal } from "lucide-react";
import { PatientShell } from "@/components/patient-shell";
import { requirePatient } from "@/lib/session";
import { prisma } from "@apnutri/db";
import { addFeedComment, toggleFeedBookmark, toggleFeedReaction } from "@/app/conta/actions";

const KIND_LABELS: Record<string, string> = {
  TIP: "Dica",
  RECIPE: "Receita",
  VIDEO: "Vídeo",
  NOTICE: "Aviso",
};

export default async function FeedPage() {
  const session = await requirePatient();
  const posts = await prisma.feedPost.findMany({
    where: { published: true },
    include: {
      author: { select: { name: true } },
      reactions: true,
      bookmarks: true,
      comments: {
        where: { hidden: false },
        include: {
          user: {
            select: {
              id: true,
              profile: { select: { communityAlias: true, communityOptIn: true } },
            },
          },
        },
        orderBy: { createdAt: "asc" },
      },
    },
    orderBy: [{ pinned: "desc" }, { createdAt: "desc" }],
    take: 30,
  });

  return (
    <PatientShell>
      <div className="space-y-4">
        <div className="hidden md:block">
          <h1 className="font-heading text-4xl">Feed da Clínica</h1>
          <p className="mt-1 text-sm text-[var(--muted)]">Dicas, receitas práticas e orientações da nutricionista.</p>
        </div>

        {posts.length === 0 ? (
          <div className="card flex flex-col items-center justify-center px-6 py-12 text-center">
            <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-2xl bg-[color-mix(in_oklab,var(--brand)_12%,transparent)] text-[var(--brand)]">
              <Newspaper className="h-6 w-6" />
            </div>
            <h2 className="font-heading text-2xl">Ainda sem publicações</h2>
            <p className="mt-1.5 max-w-sm text-sm text-[var(--muted)]">
              Dicas, receitas e novidades da nutricionista aparecerão aqui.
            </p>
          </div>
        ) : (
          <div className="space-y-4">
            {posts.map((p) => {
              const liked = p.reactions.some((r) => r.userId === session.user.id);
              const saved = p.bookmarks.some((b) => b.userId === session.user.id);
              return (
                <article key={p.id} className="card p-4 sm:p-6 space-y-3.5">
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <span className="inline-flex items-center gap-1 rounded-full bg-[color-mix(in_oklab,var(--accent)_14%,transparent)] px-2.5 py-0.5 font-semibold uppercase tracking-wide text-[var(--accent)]">
                      {p.pinned && <Pin className="h-3 w-3" />}
                      {KIND_LABELS[p.kind] || p.kind}
                    </span>
                    <span className="text-[var(--muted)]">{p.createdAt.toLocaleDateString("pt-BR")}</span>
                  </div>

                  <h2 className="font-heading text-2xl leading-snug text-[var(--ink)]">{p.title}</h2>
                  <p className="whitespace-pre-wrap text-sm leading-relaxed text-[var(--ink)]/90">{p.bodyMd}</p>

                  {p.videoUrl && /^https:\/\//i.test(p.videoUrl) && (
                    <a href={p.videoUrl} target="_blank" rel="noopener noreferrer" className="btn btn-ghost btn-sm">
                      <PlayCircle className="h-4 w-4" />
                      Assistir vídeo
                    </a>
                  )}

                  <div className="flex items-center gap-2 border-t border-[color-mix(in_oklab,var(--ink)_7%,transparent)] pt-3">
                    <form action={toggleFeedReaction}>
                      <input type="hidden" name="postId" value={p.id} />
                      <button type="submit" className={`btn btn-sm ${liked ? "btn-primary" : "btn-ghost"}`}>
                        <Heart className={`h-3.5 w-3.5 ${liked ? "fill-current" : ""}`} />
                        <span>{p.reactions.length}</span>
                      </button>
                    </form>
                    <form action={toggleFeedBookmark}>
                      <input type="hidden" name="postId" value={p.id} />
                      <button type="submit" className={`btn btn-sm ${saved ? "btn-primary" : "btn-outline"}`}>
                        <Bookmark className={`h-3.5 w-3.5 ${saved ? "fill-current" : ""}`} />
                        <span>{saved ? "Salvo" : "Salvar"}</span>
                      </button>
                    </form>
                  </div>

                  <div className="space-y-2 pt-1">
                    {p.comments.map((c) => (
                      <div key={c.id} className="rounded-2xl bg-[var(--paper)]/75 px-3.5 py-2.5 text-xs leading-relaxed">
                        <strong className="text-[var(--ink)]">
                          {c.user.id === session.user.id
                            ? "Você"
                            : c.user.profile?.communityOptIn && c.user.profile?.communityAlias
                              ? c.user.profile.communityAlias
                              : "Paciente"}
                        </strong>{" "}
                        <span className="text-[var(--ink)]/85">{c.body}</span>
                      </div>
                    ))}
                    <form action={addFeedComment} className="flex items-center gap-2 pt-1">
                      <input type="hidden" name="postId" value={p.id} />
                      <input
                        className="input !min-h-[42px] !rounded-full !bg-[var(--paper)]/70 !px-4"
                        name="body"
                        placeholder="Escreva um comentário ou dúvida…"
                        required
                      />
                      <button
                        type="submit"
                        className="btn-icon shrink-0 bg-[var(--brand)] text-white"
                        aria-label="Enviar comentário"
                      >
                        <SendHorizontal className="h-4 w-4" />
                      </button>
                    </form>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </div>
    </PatientShell>
  );
}
