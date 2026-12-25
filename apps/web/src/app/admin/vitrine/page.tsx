import { AdminShell } from "@/components/admin-shell";
import { prisma } from "@apnutri/db";
import { requireStaff } from "@/lib/session";
import type { RecommendationCategoryKey } from "@/lib/vitrine";
import { AdminVitrineStudio, type AdminSerializedRecommendationItem } from "./ui";

export const dynamic = "force-dynamic";

export default async function AdminVitrinePage() {
  await requireStaff();

  const items = await prisma.recommendationItem.findMany({
    include: {
      author: { select: { name: true } },
      _count: { select: { bookmarks: true } },
    },
    orderBy: [{ archived: "asc" }, { featured: "desc" }, { sortOrder: "asc" }, { createdAt: "desc" }],
    take: 120,
  });

  const serialized: AdminSerializedRecommendationItem[] = items.map((item) => ({
    id: item.id,
    title: item.title,
    brand: item.brand ?? null,
    category: item.category as RecommendationCategoryKey,
    subtitle: item.subtitle ?? null,
    description: item.description,
    dosageNote: item.dosageNote ?? null,
    timingLabel: item.timingLabel ?? null,
    cautionNote: item.cautionNote ?? null,
    coverPath: item.coverPath ?? null,
    externalUrl: item.externalUrl ?? null,
    externalLabel: item.externalLabel ?? null,
    couponCode: item.couponCode ?? null,
    priceHint: item.priceHint ?? null,
    tags: item.tags ?? [],
    featured: item.featured,
    published: item.published,
    archived: item.archived,
    sortOrder: item.sortOrder,
    authorName: item.author?.name ?? null,
    bookmarksCount: item._count.bookmarks,
    createdAt: item.createdAt.toISOString(),
    createdAtLabel: item.createdAt.toLocaleDateString("pt-BR"),
  }));

  return (
    <AdminShell>
      <AdminVitrineStudio initialItems={serialized} />
    </AdminShell>
  );
}
