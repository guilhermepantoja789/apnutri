import { NextRequest, NextResponse } from "next/server";
import { revalidatePath } from "next/cache";
import { prisma, RecommendationCategory } from "@apnutri/db";
import { getAuthenticatedApiUser } from "@/lib/session";
import { isStaffRole } from "@/lib/admin-labels";
import { adminRecommendationSchema, quickPatchRecommendationSchema } from "@/lib/vitrine";
import { deleteUploadFile } from "@/lib/uploads";

function revalidateVitrinePaths() {
  revalidatePath("/admin/vitrine");
  revalidatePath("/admin/comunidade");
  revalidatePath("/conta/vitrine");
  revalidatePath("/conta/comunidade");
  revalidatePath("/conta");
}

async function cleanupCoverIfUnreferenced(coverPath: string | null | undefined) {
  if (!coverPath) return;
  const other = await prisma.recommendationItem.findFirst({
    where: { coverPath },
    select: { id: true },
  });
  if (!other) {
    await deleteUploadFile(coverPath, "vitrine");
  }
}

export async function PUT(req: NextRequest, context: { params: Promise<{ id: string }> }) {
  const auth = await getAuthenticatedApiUser();
  if (!auth || !isStaffRole(auth.user.role)) {
    return NextResponse.json({ error: "Acesso restrito" }, { status: 403 });
  }

  const { id } = await context.params;
  const existing = await prisma.recommendationItem.findUnique({ where: { id } });
  if (!existing) {
    return NextResponse.json({ error: "Indicação não encontrada" }, { status: 404 });
  }

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "JSON inválido" }, { status: 400 });
  }

  const parsed = adminRecommendationSchema.safeParse(body);
  if (!parsed.success) {
    const firstError = parsed.error.issues[0]?.message || "Dados inválidos";
    return NextResponse.json({ error: firstError, details: parsed.error.flatten() }, { status: 400 });
  }

  const d = parsed.data;
  const updated = await prisma.recommendationItem.update({
    where: { id },
    data: {
      title: d.title,
      brand: d.brand,
      category: d.category as RecommendationCategory,
      subtitle: d.subtitle,
      description: d.description,
      dosageNote: d.dosageNote,
      timingLabel: d.timingLabel,
      cautionNote: d.cautionNote,
      coverPath: d.coverPath,
      externalUrl: d.externalUrl,
      externalLabel: d.externalLabel,
      couponCode: d.couponCode,
      priceHint: d.priceHint,
      tags: d.tags,
      featured: d.featured,
      published: d.published,
      archived: d.archived,
      sortOrder: d.sortOrder,
    },
    include: {
      author: { select: { name: true } },
      _count: { select: { bookmarks: true } },
    },
  });

  if (existing.coverPath && existing.coverPath !== d.coverPath) {
    await cleanupCoverIfUnreferenced(existing.coverPath);
  }

  revalidateVitrinePaths();
  return NextResponse.json({ item: updated });
}

export async function PATCH(req: NextRequest, context: { params: Promise<{ id: string }> }) {
  const auth = await getAuthenticatedApiUser();
  if (!auth || !isStaffRole(auth.user.role)) {
    return NextResponse.json({ error: "Acesso restrito" }, { status: 403 });
  }

  const { id } = await context.params;
  const existing = await prisma.recommendationItem.findUnique({ where: { id }, select: { id: true } });
  if (!existing) {
    return NextResponse.json({ error: "Indicação não encontrada" }, { status: 404 });
  }

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "JSON inválido" }, { status: 400 });
  }

  const parsed = quickPatchRecommendationSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Dados inválidos" }, { status: 400 });
  }

  const updated = await prisma.recommendationItem.update({
    where: { id },
    data: {
      ...(parsed.data.featured !== undefined ? { featured: parsed.data.featured } : {}),
      ...(parsed.data.published !== undefined ? { published: parsed.data.published } : {}),
      ...(parsed.data.archived !== undefined ? { archived: parsed.data.archived } : {}),
      ...(parsed.data.sortOrder !== undefined ? { sortOrder: parsed.data.sortOrder } : {}),
    },
    include: {
      author: { select: { name: true } },
      _count: { select: { bookmarks: true } },
    },
  });

  revalidateVitrinePaths();
  return NextResponse.json({ item: updated });
}

export async function DELETE(_req: NextRequest, context: { params: Promise<{ id: string }> }) {
  const auth = await getAuthenticatedApiUser();
  if (!auth || !isStaffRole(auth.user.role)) {
    return NextResponse.json({ error: "Acesso restrito" }, { status: 403 });
  }

  const { id } = await context.params;
  const existing = await prisma.recommendationItem.findUnique({
    where: { id },
    select: { id: true, coverPath: true },
  });
  if (!existing) {
    return NextResponse.json({ error: "Indicação não encontrada" }, { status: 404 });
  }

  await prisma.recommendationItem.delete({ where: { id } });
  if (existing.coverPath) {
    await cleanupCoverIfUnreferenced(existing.coverPath);
  }

  revalidateVitrinePaths();
  return NextResponse.json({ ok: true });
}
