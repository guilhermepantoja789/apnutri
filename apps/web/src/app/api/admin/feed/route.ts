import { NextRequest, NextResponse } from "next/server";
import { revalidatePath } from "next/cache";
import { FeedPostKind, MealSlot, prisma } from "@apnutri/db";
import { getAuthenticatedApiUser } from "@/lib/session";
import { isStaffRole } from "@/lib/admin-labels";
import { adminFeedPostSchema, computeNutritionFromIngredients } from "@/lib/dish-feed";

function revalidateFeedPaths() {
  revalidatePath("/admin/feed");
  revalidatePath("/conta/feed");
  revalidatePath("/conta");
  revalidatePath("/conta/comunidade");
}

export async function GET() {
  const auth = await getAuthenticatedApiUser();
  if (!auth || !isStaffRole(auth.user.role)) {
    return NextResponse.json({ error: "Acesso restrito" }, { status: 403 });
  }

  const posts = await prisma.feedPost.findMany({
    include: {
      author: { select: { name: true } },
      ingredients: {
        orderBy: { sortOrder: "asc" },
        include: {
          food: { select: { id: true, name: true, imagePath: true, category: true } },
          measure: { select: { id: true, label: true, grams: true } },
        },
      },
      reactions: true,
      bookmarks: true,
      comments: {
        include: { user: { select: { name: true } } },
        orderBy: { createdAt: "desc" },
      },
    },
    orderBy: [{ archived: "asc" }, { pinned: "desc" }, { createdAt: "desc" }],
  });

  return NextResponse.json({ posts });
}

export async function POST(req: NextRequest) {
  const auth = await getAuthenticatedApiUser();
  if (!auth || !isStaffRole(auth.user.role)) {
    return NextResponse.json({ error: "Acesso restrito" }, { status: 403 });
  }

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "JSON inválido" }, { status: 400 });
  }

  const parsed = adminFeedPostSchema.safeParse(body);
  if (!parsed.success) {
    const firstError = parsed.error.issues[0]?.message || "Dados inválidos";
    return NextResponse.json({ error: firstError, details: parsed.error.flatten() }, { status: 400 });
  }

  const d = parsed.data;
  const servings = d.servings ?? 1;
  const computed =
    d.ingredients.length > 0 ? computeNutritionFromIngredients(d.ingredients, servings) : null;

  const isDish = d.kind === "DISH";
  const dedupedTags = Array.from(new Set(d.tags.map((t) => t.trim()).filter(Boolean))).slice(0, 12);

  const created = await prisma.feedPost.create({
    data: {
      authorId: auth.user.id,
      title: d.title,
      bodyMd: d.bodyMd,
      kind: d.kind as FeedPostKind,
      mealSlot: isDish && d.mealSlot ? (d.mealSlot as MealSlot) : null,
      coverPath: d.coverPath || null,
      videoUrl: d.videoUrl || null,
      pinned: d.pinned,
      published: d.published,
      archived: d.archived,
      portionLabel: d.portionLabel || null,
      servings: isDish ? servings : null,
      prepTimeMin: d.prepTimeMin ?? null,
      totalGrams: d.totalGrams ?? computed?.totalGrams ?? null,
      energyKcal: d.energyKcal ?? computed?.energyKcal ?? null,
      proteinG: d.proteinG ?? computed?.proteinG ?? null,
      carbsG: d.carbsG ?? computed?.carbsG ?? null,
      fatG: d.fatG ?? computed?.fatG ?? null,
      fiberG: d.fiberG ?? computed?.fiberG ?? null,
      sodiumMg: d.sodiumMg ?? computed?.sodiumMg ?? null,
      sugarG: d.sugarG ?? computed?.sugarG ?? null,
      saturatedFatG: d.saturatedFatG ?? computed?.saturatedFatG ?? null,
      tags: dedupedTags,
      ingredients:
        d.ingredients.length > 0
          ? {
              create: d.ingredients.map((item, idx) => ({
                foodId: item.foodId || null,
                measureId: item.measureId || null,
                label: item.label,
                measureLabel: item.measureLabel || null,
                quantity: item.quantity,
                grams: item.grams,
                energyKcal: item.energyKcal,
                proteinG: item.proteinG,
                carbsG: item.carbsG,
                fatG: item.fatG,
                fiberG: item.fiberG,
                sodiumMg: item.sodiumMg ?? null,
                sugarG: item.sugarG ?? null,
                saturatedFatG: item.saturatedFatG ?? null,
                sortOrder: idx,
              })),
            }
          : undefined,
    },
    include: {
      ingredients: {
        orderBy: { sortOrder: "asc" },
        include: {
          food: { select: { id: true, name: true, imagePath: true, category: true } },
        },
      },
    },
  });

  revalidateFeedPaths();
  return NextResponse.json({ post: created }, { status: 201 });
}
