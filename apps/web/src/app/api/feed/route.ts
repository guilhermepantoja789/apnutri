import { NextRequest, NextResponse } from "next/server";
import { FeedPostKind, prisma } from "@apnutri/db";
import { getAuthenticatedApiUser } from "@/lib/session";
import type { MealSlotKey } from "@/lib/dish-feed";

const DEFAULT_LIMIT = 20;
const MAX_LIMIT = 50;
const VALID_KINDS = new Set<string>(Object.values(FeedPostKind));

export async function GET(req: NextRequest) {
  const auth = await getAuthenticatedApiUser();
  if (!auth) return NextResponse.json({ error: "Não autenticado" }, { status: 401 });

  const cursor = req.nextUrl.searchParams.get("cursor")?.trim() || null;
  const rawLimit = Number.parseInt(req.nextUrl.searchParams.get("limit") || "", 10);
  const limit = Number.isFinite(rawLimit) && rawLimit > 0 ? Math.min(MAX_LIMIT, rawLimit) : DEFAULT_LIMIT;
  const rawKind = req.nextUrl.searchParams.get("kind")?.trim().toUpperCase() || "";
  const kindFilter = VALID_KINDS.has(rawKind) ? (rawKind as FeedPostKind) : undefined;
  const excludeDishes = req.nextUrl.searchParams.get("excludeDishes") === "1";

  const rawPosts = await prisma.feedPost.findMany({
    where: {
      published: true,
      archived: false,
      ...(kindFilter ? { kind: kindFilter } : excludeDishes ? { kind: { not: FeedPostKind.DISH } } : {}),
    },
    select: {
      id: true,
      title: true,
      bodyMd: true,
      kind: true,
      mealSlot: true,
      coverPath: true,
      videoUrl: true,
      pinned: true,
      published: true,
      archived: true,
      portionLabel: true,
      servings: true,
      prepTimeMin: true,
      totalGrams: true,
      energyKcal: true,
      proteinG: true,
      carbsG: true,
      fatG: true,
      fiberG: true,
      sodiumMg: true,
      sugarG: true,
      saturatedFatG: true,
      tags: true,
      createdAt: true,
      author: { select: { name: true } },
      ingredients: {
        orderBy: { sortOrder: "asc" },
        select: {
          id: true,
          label: true,
          measureLabel: true,
          quantity: true,
          grams: true,
          energyKcal: true,
          proteinG: true,
          carbsG: true,
          fatG: true,
          fiberG: true,
          food: { select: { imagePath: true, category: true } },
          measure: { select: { label: true } },
        },
      },
      _count: { select: { reactions: true } },
      reactions: {
        where: { userId: auth.user.id },
        select: { id: true },
      },
      bookmarks: {
        where: { userId: auth.user.id },
        select: { id: true },
      },
      comments: {
        where: { hidden: false },
        select: {
          id: true,
          body: true,
          user: {
            select: {
              id: true,
              profile: { select: { communityAlias: true, communityOptIn: true } },
            },
          },
        },
        orderBy: { createdAt: "asc" },
        take: 30,
      },
    },
    orderBy: [{ pinned: "desc" }, { createdAt: "desc" }, { id: "desc" }],
    ...(cursor ? { cursor: { id: cursor }, skip: 1 } : {}),
    take: limit + 1,
  });

  const hasMore = rawPosts.length > limit;
  const page = hasMore ? rawPosts.slice(0, limit) : rawPosts;
  const nextCursor = hasMore ? page[page.length - 1]?.id ?? null : null;

  const posts = page.map((p) => ({
    id: p.id,
    title: p.title,
    bodyMd: p.bodyMd,
    kind: p.kind,
    mealSlot: (p.mealSlot as MealSlotKey | null) ?? null,
    coverPath: p.coverPath || null,
    videoUrl: p.videoUrl || null,
    pinned: p.pinned,
    published: p.published,
    archived: p.archived,
    portionLabel: p.portionLabel || null,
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
    createdAt: p.createdAt.toISOString(),
    createdAtLabel: p.createdAt.toLocaleDateString("pt-BR"),
    authorName: p.author?.name || null,
    liked: p.reactions.length > 0,
    saved: p.bookmarks.length > 0,
    reactionsCount: p._count.reactions,
    ingredients: p.ingredients.map((ing) => ({
      id: ing.id,
      label: ing.label,
      measureLabel: ing.measureLabel || ing.measure?.label || null,
      quantity: ing.quantity,
      grams: ing.grams,
      energyKcal: ing.energyKcal,
      proteinG: ing.proteinG,
      carbsG: ing.carbsG,
      fatG: ing.fatG,
      fiberG: ing.fiberG,
      foodImagePath: ing.food?.imagePath || null,
      foodCategory: ing.food?.category || null,
    })),
    comments: p.comments.map((c) => ({
      id: c.id,
      authorLabel:
        c.user.id === auth.user.id
          ? "Você"
          : c.user.profile?.communityOptIn && c.user.profile?.communityAlias
            ? c.user.profile.communityAlias
            : "Paciente",
      body: c.body,
    })),
  }));

  return NextResponse.json({ posts, nextCursor, hasMore });
}
