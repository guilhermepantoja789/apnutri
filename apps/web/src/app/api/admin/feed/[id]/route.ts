import { NextRequest, NextResponse } from "next/server";
import { revalidatePath } from "next/cache";
import { FeedPostKind, MealSlot, prisma } from "@apnutri/db";
import { getAuthenticatedApiUser } from "@/lib/session";
import { isStaffRole } from "@/lib/admin-labels";
import { adminFeedPostSchema, computeNutritionFromIngredients } from "@/lib/dish-feed";
import { deleteUploadFile } from "@/lib/uploads";
import { z } from "zod";

function revalidateFeedPaths() {
  revalidatePath("/admin/feed");
  revalidatePath("/conta/feed");
  revalidatePath("/conta");
  revalidatePath("/conta/comunidade");
}

async function cleanupCoverIfUnreferenced(coverPath: string | null | undefined) {
  if (!coverPath) return;
  const [otherPost, diaryRef] = await Promise.all([
    prisma.feedPost.findFirst({ where: { coverPath }, select: { id: true } }),
    prisma.foodLogEntry.findFirst({ where: { photoPath: coverPath }, select: { id: true } }),
  ]);
  if (!otherPost && !diaryRef) {
    await deleteUploadFile(coverPath, "feed");
  }
}

const QuickPatchSchema = z.object({
  archived: z.boolean().optional(),
  published: z.boolean().optional(),
  pinned: z.boolean().optional(),
});

export async function PUT(req: NextRequest, context: { params: Promise<{ id: string }> }) {
  const auth = await getAuthenticatedApiUser();
  if (!auth || !isStaffRole(auth.user.role)) {
    return NextResponse.json({ error: "Acesso restrito" }, { status: 403 });
  }

  const { id } = await context.params;
  const existing = await prisma.feedPost.findUnique({ where: { id } });
  if (!existing) {
    return NextResponse.json({ error: "Publicação não encontrada" }, { status: 404 });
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
  const nextCoverPath = d.coverPath || null;

  const updated = await prisma.$transaction(async (tx) => {
    await tx.feedPostIngredient.deleteMany({ where: { postId: id } });
    return tx.feedPost.update({
      where: { id },
      data: {
        title: d.title,
        bodyMd: d.bodyMd,
        kind: d.kind as FeedPostKind,
        mealSlot: isDish && d.mealSlot ? (d.mealSlot as MealSlot) : null,
        coverPath: nextCoverPath,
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
  });

  if (existing.coverPath && existing.coverPath !== nextCoverPath) {
    await cleanupCoverIfUnreferenced(existing.coverPath);
  }

  revalidateFeedPaths();
  return NextResponse.json({ post: updated });
}

export async function PATCH(req: NextRequest, context: { params: Promise<{ id: string }> }) {
  const auth = await getAuthenticatedApiUser();
  if (!auth || !isStaffRole(auth.user.role)) {
    return NextResponse.json({ error: "Acesso restrito" }, { status: 403 });
  }

  const { id } = await context.params;
  const existing = await prisma.feedPost.findUnique({ where: { id }, select: { id: true } });
  if (!existing) {
    return NextResponse.json({ error: "Publicação não encontrada" }, { status: 404 });
  }

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "JSON inválido" }, { status: 400 });
  }

  const parsed = QuickPatchSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Dados inválidos" }, { status: 400 });
  }

  const updated = await prisma.feedPost.update({
    where: { id },
    data: {
      ...(parsed.data.archived !== undefined ? { archived: parsed.data.archived } : {}),
      ...(parsed.data.published !== undefined ? { published: parsed.data.published } : {}),
      ...(parsed.data.pinned !== undefined ? { pinned: parsed.data.pinned } : {}),
    },
  });

  revalidateFeedPaths();
  return NextResponse.json({ post: updated });
}

export async function DELETE(_req: NextRequest, context: { params: Promise<{ id: string }> }) {
  const auth = await getAuthenticatedApiUser();
  if (!auth || !isStaffRole(auth.user.role)) {
    return NextResponse.json({ error: "Acesso restrito" }, { status: 403 });
  }

  const { id } = await context.params;
  const existing = await prisma.feedPost.findUnique({ where: { id }, select: { id: true, coverPath: true } });
  if (!existing) {
    return NextResponse.json({ error: "Publicação não encontrada" }, { status: 404 });
  }

  await prisma.feedPost.delete({ where: { id } });
  if (existing.coverPath) {
    await cleanupCoverIfUnreferenced(existing.coverPath);
  }

  revalidateFeedPaths();
  return NextResponse.json({ ok: true });
}
