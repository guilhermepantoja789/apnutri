import { AdminShell } from "@/components/admin-shell";
import { prisma } from "@apnutri/db";
import { requireAdmin } from "@/lib/session";
import { deleteFeedPost, saveFeedPost, toggleFeedCommentHidden } from "@/app/admin/actions";

export default async function AdminFeedPage() {
  await requireAdmin();
  const posts = await prisma.feedPost.findMany({
    include: {
      reactions: true,
      bookmarks: true,
      comments: { include: { user: { select: { name: true } } }, orderBy: { createdAt: "desc" } },
    },
    orderBy: [{ pinned: "desc" }, { createdAt: "desc" }],
  });

  return (
    <AdminShell>
      <h1 className="font-heading text-4xl">Feed da Clínica</h1>
      <p className="mt-1 text-sm text-[var(--muted)]">Publique dicas, receitas, vídeos curtos e avisos para todos os pacientes.</p>

      <form action={saveFeedPost} className="card mt-6 grid gap-3 p-6 md:grid-cols-2">
        <h2 className="font-heading text-2xl md:col-span-2">Nova publicação</h2>
        <input className="input" name="title" placeholder="Título" required />
        <select className="input" name="kind" defaultValue="TIP">
          <option value="TIP">Dica nutricional</option>
          <option value="RECIPE">Receita prática</option>
          <option value="VIDEO">Vídeo curto / Link</option>
          <option value="NOTICE">Aviso da clínica</option>
        </select>
        <input className="input md:col-span-2" name="videoUrl" placeholder="Link de vídeo (YouTube / Reels — opcional)" />
        <textarea className="input min-h-28 md:col-span-2" name="bodyMd" placeholder="Conteúdo da publicação…" required />
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" name="pinned" /> Fixar no topo
        </label>
        <button className="btn btn-primary">Publicar no Feed</button>
      </form>

      <div className="mt-6 space-y-4">
        {posts.map((p) => (
          <div key={p.id} className="card p-5 space-y-3">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div>
                <p className="text-xs font-semibold uppercase text-[var(--accent)]">
                  {p.kind} {p.pinned ? "· Fixado" : ""}
                </p>
                <h3 className="font-heading text-2xl">{p.title}</h3>
                <p className="text-xs text-[var(--muted)]">
                  {p.reactions.length} curtidas · {p.bookmarks.length} salvos · {p.comments.length} comentários
                </p>
              </div>
              <form action={deleteFeedPost}>
                <input type="hidden" name="id" value={p.id} />
                <button className="btn btn-ghost !py-1 text-xs text-red-700">Excluir</button>
              </form>
            </div>
            <p className="whitespace-pre-wrap text-sm">{p.bodyMd}</p>

            {p.comments.length > 0 && (
              <div className="border-t pt-3 space-y-2">
                <p className="text-xs font-semibold text-[var(--muted)]">Moderação de comentários</p>
                {p.comments.map((c) => (
                  <div key={c.id} className="flex items-center justify-between gap-2 text-xs">
                    <span className={c.hidden ? "line-through opacity-50" : ""}>
                      <strong>{c.user.name}:</strong> {c.body}
                    </span>
                    <form action={toggleFeedCommentHidden}>
                      <input type="hidden" name="id" value={c.id} />
                      <input type="hidden" name="hidden" value={c.hidden ? "false" : "true"} />
                      <button className="underline">{c.hidden ? "Restaurar" : "Ocultar"}</button>
                    </form>
                  </div>
                ))}
              </div>
            )}
          </div>
        ))}
      </div>
    </AdminShell>
  );
}
