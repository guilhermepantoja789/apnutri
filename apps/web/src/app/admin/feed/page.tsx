import { Newspaper, Trash2 } from "lucide-react";
import { AdminShell } from "@/components/admin-shell";
import { EmptyState, PageHeader, StatusBadge } from "@/components/admin/ui";
import { prisma } from "@apnutri/db";
import { requireStaff } from "@/lib/session";
import { deleteFeedPost, toggleFeedCommentHidden } from "@/app/admin/actions";
import { FEED_KIND_LABELS } from "@/lib/admin-labels";
import { NewFeedPostButton } from "./ui";

export const dynamic = "force-dynamic";

export default async function AdminFeedPage() {
  await requireStaff();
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
      <PageHeader
        title="Feed da Clínica"
        description="Publique dicas nutricionais, receitas práticas, vídeos curtos e avisos para todos os pacientes."
        breadcrumbs={[{ label: "Painel", href: "/admin" }, { label: "Feed" }]}
        actions={<NewFeedPostButton />}
      />

      {posts.length === 0 ? (
        <EmptyState
          icon={<Newspaper className="h-6 w-6" />}
          title="Nenhuma publicação no feed ainda"
          description="Clique em Nova publicação no topo para manter os pacientes engajados entre as consultas."
        />
      ) : (
        <div className="space-y-4">
          {posts.map((p) => (
            <div key={p.id} className="card space-y-3 p-5">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <StatusBadge tone="info">{FEED_KIND_LABELS[p.kind] || p.kind}</StatusBadge>
                    {p.pinned && <StatusBadge tone="warning">Fixado</StatusBadge>}
                  </div>
                  <h3 className="font-heading text-2xl">{p.title}</h3>
                  <p className="text-xs text-[var(--muted)]">
                    {p.createdAt.toLocaleDateString("pt-BR")} · {p.reactions.length} curtida(s) · {p.bookmarks.length}{" "}
                    salvo(s) · {p.comments.length} comentário(s)
                  </p>
                </div>
                <form action={deleteFeedPost}>
                  <input type="hidden" name="id" value={p.id} />
                  <button type="submit" className="btn btn-ghost btn-sm !text-rose-700">
                    <Trash2 className="h-3.5 w-3.5" />
                    Excluir
                  </button>
                </form>
              </div>

              <p className="whitespace-pre-wrap text-sm">{p.bodyMd}</p>

              {p.comments.length > 0 && (
                <div className="space-y-2 border-t border-[color-mix(in_oklab,var(--ink)_7%,transparent)] pt-3">
                  <p className="text-xs font-semibold text-[var(--muted)]">Moderação de comentários</p>
                  {p.comments.map((c) => (
                    <div key={c.id} className="flex items-center justify-between gap-2 text-xs">
                      <span className={c.hidden ? "line-through opacity-50" : ""}>
                        <strong>{c.user.name}:</strong> {c.body}
                      </span>
                      <form action={toggleFeedCommentHidden}>
                        <input type="hidden" name="id" value={c.id} />
                        <input type="hidden" name="hidden" value={c.hidden ? "false" : "true"} />
                        <button type="submit" className="font-semibold text-[var(--brand)] hover:underline">
                          {c.hidden ? "Restaurar" : "Ocultar"}
                        </button>
                      </form>
                    </div>
                  ))}
                </div>
              )}
            </div>
          ))}
        </div>
      )}
    </AdminShell>
  );
}
