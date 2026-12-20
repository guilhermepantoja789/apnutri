import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@apnutri/db";
import { getAuthenticatedApiUser } from "@/lib/session";
import { bootstrapWelcome, handleTurn } from "@/lib/engine";
import { rateLimit } from "@/lib/rate-limit";

export async function GET() {
  const auth = await getAuthenticatedApiUser();
  if (!auth) return NextResponse.json({ error: "Não autenticado" }, { status: 401 });

  const flow = await prisma.flowSession.findFirst({
    where: { userId: auth.user.id, channel: "WEB" },
    include: { messages: { orderBy: { createdAt: "asc" }, take: 80 } },
    orderBy: { updatedAt: "desc" },
  });
  if (!flow) {
    await bootstrapWelcome({ channel: "WEB", userId: auth.user.id });
    const created = await prisma.flowSession.findFirst({
      where: { userId: auth.user.id, channel: "WEB" },
      include: { messages: { orderBy: { createdAt: "asc" } } },
      orderBy: { createdAt: "desc" },
    });
    return NextResponse.json({ messages: created?.messages || [] });
  }
  return NextResponse.json({ messages: flow.messages });
}

export async function POST(req: NextRequest) {
  const auth = await getAuthenticatedApiUser();
  if (!auth) return NextResponse.json({ error: "Não autenticado" }, { status: 401 });

  if (!(await rateLimit(`chat:${auth.user.id}`, 40, 60))) {
    return NextResponse.json({ error: "Muitas mensagens. Aguarde um momento." }, { status: 429 });
  }

  const body = (await req.json().catch(() => ({}))) as { text?: string; optionId?: string };
  await handleTurn(
    { channel: "WEB", userId: auth.user.id },
    String(body.text || "").slice(0, 2000),
    typeof body.optionId === "string" ? body.optionId.slice(0, 128) : undefined,
  );
  const flow = await prisma.flowSession.findFirst({
    where: { userId: auth.user.id, channel: "WEB" },
    include: { messages: { orderBy: { createdAt: "asc" }, take: 80 } },
    orderBy: { updatedAt: "desc" },
  });
  return NextResponse.json({ messages: flow?.messages || [] });
}
