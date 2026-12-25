import { NextRequest, NextResponse } from "next/server";
import { revalidatePath } from "next/cache";
import { prisma, RecommendationCategory } from "@apnutri/db";
import { getAuthenticatedApiUser } from "@/lib/session";
import { isStaffRole } from "@/lib/admin-labels";
import { adminRecommendationSchema } from "@/lib/vitrine";

function revalidateVitrinePaths() {
  revalidatePath("/admin/vitrine");
  revalidatePath("/admin/comunidade");
  revalidatePath("/conta/vitrine");
  revalidatePath("/conta/comunidade");
  revalidatePath("/conta");
}

export async function GET(req: NextRequest) {
  const auth = await getAuthenticatedApiUser();
  if (!auth || !isStaffRole(auth.user.role)) {
    return NextResponse.json({ error: "Acesso restrito" }, { status: 403 });
  }

  const rawLimit = Number.parseInt(req.nextUrl.searchParams.get("limit") || "", 10);
  const limit = Number.isFinite(rawLimit) && rawLimit > 0 ? Math.min(120, rawLimit) : 100;

  const items = await prisma.recommendationItem.findMany({
    include: {
      author: { select: { name: true } },
      _count: { select: { bookmarks: true } },
    },
    orderBy: [{ archived: "asc" }, { featured: "desc" }, { sortOrder: "asc" }, { createdAt: "desc" }],
    take: limit,
  });

  return NextResponse.json({ items });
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

  const parsed = adminRecommendationSchema.safeParse(body);
  if (!parsed.success) {
    const firstError = parsed.error.issues[0]?.message || "Dados inválidos";
    return NextResponse.json({ error: firstError, details: parsed.error.flatten() }, { status: 400 });
  }

  const d = parsed.data;
  const created = await prisma.recommendationItem.create({
    data: {
      authorId: auth.user.id,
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

  revalidateVitrinePaths();
  return NextResponse.json({ item: created }, { status: 201 });
}
