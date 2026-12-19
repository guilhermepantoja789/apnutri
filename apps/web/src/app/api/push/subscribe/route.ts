import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@apnutri/db";
import { requireUser } from "@/lib/session";

export async function POST(req: NextRequest) {
  const session = await requireUser();
  const body = await req.json();
  const endpoint = body.endpoint as string;
  const p256dh = body.keys?.p256dh as string;
  const auth = body.keys?.auth as string;
  if (!endpoint || !p256dh || !auth) return NextResponse.json({ error: "inválido" }, { status: 400 });
  await prisma.pushSubscription.upsert({
    where: { endpoint },
    update: { userId: session.user.id, p256dh, auth },
    create: { userId: session.user.id, endpoint, p256dh, auth },
  });
  return NextResponse.json({ ok: true });
}
