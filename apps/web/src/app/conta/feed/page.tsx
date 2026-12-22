import { PatientShell } from "@/components/patient-shell";
import { requirePatient } from "@/lib/session";
import { prisma } from "@apnutri/db";
import {
  getCurrentMealSlot,
  getLocalDateKey,
  MEAL_SLOT_MAP,
  type MealSlotKey,
} from "@/lib/dish-feed";
import { PatientFeedHub, type SerializedFeedPost } from "./ui";

export const dynamic = "force-dynamic";

const INITIAL_FEED_LIMIT = 40;

export default async function FeedPage({
  searchParams,
}: {
  searchParams?: Promise<{ refeicao?: string; prato?: string }>;
}) {
  const session = await requirePatient();
  const params = searchParams ? await searchParams : {};

  const rawPosts = await prisma.feedPost.findMany({
    where: { published: true, archived: false },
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
        where: { userId: session.user.id },
        select: { id: true },
      },
      bookmarks: {
        where: { userId: session.user.id },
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
    take: INITIAL_FEED_LIMIT + 1,
  });

  const hasMore = rawPosts.length > INITIAL_FEED_LIMIT;
  const posts = hasMore ? rawPosts.slice(0, INITIAL_FEED_LIMIT) : rawPosts;
  const initialNextCursor = hasMore ? posts[posts.length - 1]?.id ?? null : null;

  const serialized: SerializedFeedPost[] = posts.map((p) => ({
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
        c.user.id === session.user.id
          ? "Você"
          : c.user.profile?.communityOptIn && c.user.profile?.communityAlias
            ? c.user.profile.communityAlias
            : "Paciente",
      body: c.body,
    })),
  }));

  const todayDateKey = getLocalDateKey();
  const currentMealSlot = getCurrentMealSlot();
  const initialSlot =
    params.refeicao && params.refeicao in MEAL_SLOT_MAP
      ? (params.refeicao as MealSlotKey)
      : undefined;
  const initialDishId = params.prato || undefined;

  return (
    <PatientShell>
      <div className="space-y-5">
        <div className="hidden md:block">
          <h1 className="font-heading text-4xl text-[var(--ink)]">Cardápio & Feed de Pratos</h1>
          <p className="mt-1 text-sm text-[var(--muted)]">
            Recomendações diárias da nutricionista para cada refeição, com ficha nutricional completa e dicas da clínica.
          </p>
        </div>

        <PatientFeedHub
          posts={serialized}
          initialNextCursor={initialNextCursor}
          todayDateKey={todayDateKey}
          currentMealSlot={currentMealSlot}
          initialSlot={initialSlot}
          initialDishId={initialDishId}
        />
      </div>
    </PatientShell>
  );
}
