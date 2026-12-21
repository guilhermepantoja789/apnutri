import { PatientShell } from "@/components/patient-shell";
import { requirePatient } from "@/lib/session";
import { prisma } from "@apnutri/db";
import { PatientFeedList } from "./ui";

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

  const serialized = posts.map((p) => ({
    id: p.id,
    title: p.title,
    bodyMd: p.bodyMd,
    kind: p.kind,
    coverPath: p.coverPath || null,
    videoUrl: p.videoUrl || null,
    pinned: p.pinned,
    createdAtLabel: p.createdAt.toLocaleDateString("pt-BR"),
    authorName: p.author?.name || null,
    liked: p.reactions.some((r) => r.userId === session.user.id),
    saved: p.bookmarks.some((b) => b.userId === session.user.id),
    reactionsCount: p.reactions.length,
    comments: p.comments.map((c) => ({
      id: c.id,
      authorLabel:
        c.user.id === session.user.id
          ? "Você"
          : c.user.profile?.communityOptIn && c.user.profile?.communityAlias
            ? c.user.profile.communityAlias
            : "Paciente",
      body: c.body,
    })),
  }));

  return (
    <PatientShell>
      <div className="space-y-4">
        <div className="hidden md:block">
          <h1 className="font-heading text-4xl">Feed da Clínica</h1>
          <p className="mt-1 text-sm text-[var(--muted)]">Dicas, receitas práticas e orientações da nutricionista.</p>
        </div>

        <PatientFeedList posts={serialized} />
      </div>
    </PatientShell>
  );
}
