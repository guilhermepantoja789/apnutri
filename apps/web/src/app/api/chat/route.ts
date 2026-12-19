import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@apnutri/db";
import { requireUser } from "@/lib/session";
import { bootstrapWelcome, handleTurn } from "@/lib/engine";

export async function GET() {
  const session = await requireUser();
  const flow = await prisma.flowSession.findFirst({
    where: { userId: session.user.id, channel: "WEB" },
    include: { messages: { orderBy: { createdAt: "asc" }, take: 80 } },
    orderBy: { updatedAt: "desc" },
  });
  if (!flow) {
    await bootstrapWelcome({ channel: "WEB", userId: session.user.id });
    const created = await prisma.flowSession.findFirst({
      where: { userId: session.user.id, channel: "WEB" },
      include: { messages: { orderBy: { createdAt: "asc" } } },
      orderBy: { createdAt: "desc" },
    });
    return NextResponse.json({ messages: created?.messages || [] });
  }
  return NextResponse.json({ messages: flow.messages });
}

export async function POST(req: NextRequest) {
  const session = await requireUser();
  const body = await req.json();
  await handleTurn({ channel: "WEB", userId: session.user.id }, String(body.text || ""), body.optionId);
  const flow = await prisma.flowSession.findFirst({
    where: { userId: session.user.id, channel: "WEB" },
    include: { messages: { orderBy: { createdAt: "asc" }, take: 80 } },
    orderBy: { updatedAt: "desc" },
  });
  return NextResponse.json({ messages: flow?.messages || [] });
}
