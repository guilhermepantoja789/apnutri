import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@apnutri/db";
import { getAuthenticatedApiUser } from "@/lib/session";

const DEFAULT_LIMIT = 20;
const MAX_LIMIT = 50;

export async function GET(req: NextRequest) {
  const auth = await getAuthenticatedApiUser();
  if (!auth) return NextResponse.json({ error: "Não autenticado" }, { status: 401 });

  const cursor = req.nextUrl.searchParams.get("cursor")?.trim() || null;
  const rawLimit = Number.parseInt(req.nextUrl.searchParams.get("limit") || "", 10);
  const limit = Number.isFinite(rawLimit) && rawLimit > 0 ? Math.min(MAX_LIMIT, rawLimit) : DEFAULT_LIMIT;

  const rawPosts = await prisma.communityPost.findMany({
    where: { hidden: false },
    select: {
      id: true,
      body: true,
      photoPath: true,
      createdAt: true,
      patient: {
        select: {
          name: true,
          profile: { select: { communityAlias: true } },
        },
      },
      _count: { select: { reactions: true } },
      reactions: {
        where: { userId: auth.user.id },
        select: { id: true },
      },
    },
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    ...(cursor ? { cursor: { id: cursor }, skip: 1 } : {}),
    take: limit + 1,
  });

  const hasMore = rawPosts.length > limit;
  const page = hasMore ? rawPosts.slice(0, limit) : rawPosts;
  const nextCursor = hasMore ? page[page.length - 1]?.id ?? null : null;

  const posts = page.map((p) => ({
    id: p.id,
    body: p.body,
    photoPath: p.photoPath || null,
    createdAtLabel: p.createdAt.toLocaleDateString("pt-BR"),
    alias: p.patient.profile?.communityAlias || p.patient.name.split(" ")[0],
    reacted: p.reactions.length > 0,
    reactionsCount: p._count.reactions,
  }));

  return NextResponse.json({ posts, nextCursor, hasMore });
}
