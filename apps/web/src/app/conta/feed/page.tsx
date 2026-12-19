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
        include: { user: { select: { name: true, profile: { select: { communityAlias: true } } } } },
        orderBy: { createdAt: "asc" },
      },
    },
    orderBy: [{ pinned: "desc" }, { createdAt: "desc" }],
    take: 30,
  });

  return (
    <PatientShell>
      <h1 className="font-heading text-4xl">Feed da Clínica</h1>
      <p className="mt-1 text-sm text-[var(--muted)]">Dicas, receitas práticas e orientações da nutricionista.</p>

      <div className="mt-6 space-y-5">
        {posts.map((p) => {
          const liked = p.reactions.some((r) => r.userId === session.user.id);
          const saved = p.bookmarks.some((b) => b.userId === session.user.id);
          return (
            <article key={p.id} className="card p-6 space-y-3">
              <div className="flex items-center justify-between text-xs text-[var(--muted)]">
                <span className="font-semibold uppercase text-[var(--accent)]">
                  {KIND_LABELS[p.kind] || p.kind} {p.pinned ? "· Fixado" : ""}
                </span>
                <span>{p.createdAt.toLocaleDateString("pt-BR")}</span>
              </div>
              <h2 className="font-heading text-2xl">{p.title}</h2>
              <p className="whitespace-pre-wrap text-sm leading-relaxed">{p.bodyMd}</p>
              {p.videoUrl && (
                <a href={p.videoUrl} target="_blank" rel="noreferrer" className="btn btn-ghost !py-1.5 text-xs">
                  Assistir vídeo →
                </a>
              )}

              <div className="flex flex-wrap gap-2 pt-2 border-t">
                <form action={toggleFeedReaction}>
                  <input type="hidden" name="postId" value={p.id} />
                  <button className={`btn !px-3 !py-1 text-xs ${liked ? "btn-primary" : "btn-ghost"}`}>
                    ♥ Curtir ({p.reactions.length})
                  </button>
                </form>
                <form action={toggleFeedBookmark}>
                  <input type="hidden" name="postId" value={p.id} />
                  <button className={`btn !px-3 !py-1 text-xs ${saved ? "btn-primary" : "btn-ghost"}`}>
                    {saved ? "★ Salvo" : "☆ Salvar"}
                  </button>
                </form>
              </div>

              <div className="space-y-2 pt-2">
                {p.comments.map((c) => (
                  <p key={c.id} className="rounded-xl bg-[var(--paper)] px-3 py-2 text-xs">
                    <strong>{c.user.profile?.communityAlias || c.user.name.split(" ")[0]}:</strong> {c.body}
                  </p>
                ))}
                <form action={addFeedComment} className="flex gap-2">
                  <input type="hidden" name="postId" value={p.id} />
                  <input className="input !py-1.5 text-xs" name="body" placeholder="Deixar um comentário ou dúvida…" required />
                  <button className="btn btn-ghost !px-3 !py-1.5 text-xs">Enviar</button>
                </form>
              </div>
            </article>
          );
        })}
        {posts.length === 0 && <p className="text-sm text-[var(--muted)]">Ainda não há publicações no feed.</p>}
      </div>
    </PatientShell>
  );
}
