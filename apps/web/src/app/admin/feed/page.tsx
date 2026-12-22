import { AdminShell } from "@/components/admin-shell";
import { prisma } from "@apnutri/db";
import { requireStaff } from "@/lib/session";
import { getLocalDateKey, type MealSlotKey } from "@/lib/dish-feed";
import { AdminFeedStudio, type AdminSerializedFeedPost } from "./ui";

export const dynamic = "force-dynamic";

export default async function AdminFeedPage() {
  await requireStaff();

  const posts = await prisma.feedPost.findMany({
    include: {
      author: { select: { name: true } },
      ingredients: {
        orderBy: { sortOrder: "asc" },
        include: {
          food: {
            select: {
              id: true,
              name: true,
              imagePath: true,
              category: true,
              energyKcal: true,
              proteinG: true,
              carbsG: true,
              fatG: true,
              fiberG: true,
              sodiumMg: true,
              sugarG: true,
              saturatedFatG: true,
              measures: {
                orderBy: [{ isDefault: "desc" }, { grams: "asc" }],
                select: { id: true, label: true, grams: true, isDefault: true },
              },
            },
          },
          measure: { select: { id: true, label: true, grams: true } },
        },
      },
      _count: { select: { reactions: true, bookmarks: true } },
      comments: {
        include: { user: { select: { name: true } } },
        orderBy: { createdAt: "desc" },
        take: 50,
      },
    },
    orderBy: [{ archived: "asc" }, { pinned: "desc" }, { createdAt: "desc" }],
    take: 100,
  });

  const serialized: AdminSerializedFeedPost[] = posts.map((p) => ({
    id: p.id,
    title: p.title,
    bodyMd: p.bodyMd,
    kind: p.kind,
    mealSlot: (p.mealSlot as MealSlotKey | null) ?? null,
    coverPath: p.coverPath ?? null,
    videoUrl: p.videoUrl ?? null,
    pinned: p.pinned,
    published: p.published,
    archived: p.archived,
    portionLabel: p.portionLabel ?? null,
    servings: p.servings ?? 1,
    prepTimeMin: p.prepTimeMin ?? null,
    totalGrams: p.totalGrams ?? null,
    energyKcal: p.energyKcal ?? null,
    proteinG: p.proteinG ?? null,
    carbsG: p.carbsG ?? null,
    fatG: p.fatG ?? null,
    fiberG: p.fiberG ?? null,
    sodiumMg: p.sodiumMg ?? null,
    sugarG: p.sugarG ?? null,
    saturatedFatG: p.saturatedFatG ?? null,
    tags: p.tags ?? [],
    authorName: p.author?.name ?? null,
    createdAt: p.createdAt.toISOString(),
    createdAtLabel: p.createdAt.toLocaleDateString("pt-BR"),
    reactionsCount: p._count.reactions,
    bookmarksCount: p._count.bookmarks,
    ingredients: p.ingredients.map((ing) => ({
      id: ing.id,
      foodId: ing.foodId ?? null,
      measureId: ing.measureId ?? null,
      label: ing.label,
      measureLabel: ing.measureLabel ?? ing.measure?.label ?? null,
      quantity: ing.quantity,
      grams: ing.grams,
      energyKcal: ing.energyKcal,
      proteinG: ing.proteinG,
      carbsG: ing.carbsG,
      fatG: ing.fatG,
      fiberG: ing.fiberG,
      sodiumMg: ing.sodiumMg ?? null,
      sugarG: ing.sugarG ?? null,
      saturatedFatG: ing.saturatedFatG ?? null,
      foodImagePath: ing.food?.imagePath ?? null,
      foodCategory: ing.food?.category ?? null,
      per100g: ing.food
        ? {
            energyKcal: ing.food.energyKcal,
            proteinG: ing.food.proteinG,
            carbsG: ing.food.carbsG,
            fatG: ing.food.fatG,
            fiberG: ing.food.fiberG,
            sodiumMg: ing.food.sodiumMg ?? null,
            sugarG: ing.food.sugarG ?? null,
            saturatedFatG: ing.food.saturatedFatG ?? null,
          }
        : null,
      measures: ing.food?.measures ?? [],
    })),
    comments: p.comments.map((c) => ({
      id: c.id,
      authorName: c.user.name,
      body: c.body,
      hidden: c.hidden,
    })),
  }));

  const todayDateKey = getLocalDateKey();

  return (
    <AdminShell>
      <AdminFeedStudio initialPosts={serialized} todayDateKey={todayDateKey} />
    </AdminShell>
  );
}
