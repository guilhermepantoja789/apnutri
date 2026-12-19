import { NextRequest, NextResponse } from "next/server";
import { getSession } from "@/lib/session";
import { DirectMessageType, prisma, ThreadMode } from "@apnutri/db";
import { saveUpload } from "@/lib/uploads";
import { sendPushToUser } from "@/lib/push";
import { emitWebhookEvent } from "@/lib/webhooks";

async function getOrCreateThread(patientId: string) {
  return prisma.directThread.upsert({
    where: { patientId },
    update: {},
    create: { patientId, mode: ThreadMode.HUMAN },
  });
}

export async function GET(req: NextRequest) {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "Não autenticado" }, { status: 401 });

  const isAdmin = (session.user as { role?: string }).role === "ADMIN";
  const patientIdParam = req.nextUrl.searchParams.get("patientId");

  if (isAdmin && !patientIdParam) {
    const threads = await prisma.directThread.findMany({
      include: {
        patient: { select: { id: true, name: true, email: true, phone: true } },
        messages: { orderBy: { createdAt: "desc" }, take: 1 },
      },
      orderBy: { lastMessageAt: "desc" },
      take: 60,
    });
    return NextResponse.json({ threads });
  }

  const targetPatientId = isAdmin && patientIdParam ? patientIdParam : session.user.id;
  const thread = await getOrCreateThread(targetPatientId);

  // Mark unread messages as read for viewer
  await prisma.directThread.update({
    where: { id: thread.id },
    data: isAdmin ? { unreadByAdmin: 0 } : { unreadByPatient: 0 },
  });
  await prisma.directMessage.updateMany({
    where: {
      threadId: thread.id,
      senderRole: isAdmin ? "PATIENT" : "ADMIN",
      readAt: null,
    },
    data: { readAt: new Date() },
  });

  const messages = await prisma.directMessage.findMany({
    where: { threadId: thread.id },
    orderBy: { createdAt: "asc" },
    take: 100,
  });

  return NextResponse.json({ thread, messages });
}

export async function POST(req: NextRequest) {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "Não autenticado" }, { status: 401 });

  const isAdmin = (session.user as { role?: string }).role === "ADMIN";
  const contentType = req.headers.get("content-type") || "";

  let targetPatientId = session.user.id;
  let text = "";
  let msgType: DirectMessageType = DirectMessageType.TEXT;
  let mediaPath: string | null = null;
  let mediaDurationSec: number | null = null;
  let switchMode: ThreadMode | undefined;

  if (contentType.includes("multipart/form-data")) {
    const form = await req.formData();
    if (isAdmin && form.get("patientId")) targetPatientId = String(form.get("patientId"));
    text = String(form.get("text") || "").trim();
    const kind = String(form.get("type") || "TEXT").toUpperCase();
    const file = form.get("file");
    if (form.get("durationSec")) mediaDurationSec = Number(form.get("durationSec")) || null;

    if (file instanceof File) {
      const folder = kind === "AUDIO" ? "chat-audio" : "chat-media";
      mediaPath = await saveUpload(file, folder);
      if (kind === "AUDIO" || file.type.startsWith("audio/")) msgType = DirectMessageType.AUDIO;
      else if (kind === "MEAL_PHOTO") msgType = DirectMessageType.MEAL_PHOTO;
      else msgType = DirectMessageType.IMAGE;
    }
  } else {
    const body = (await req.json()) as {
      patientId?: string;
      text?: string;
      mode?: ThreadMode;
    };
    if (isAdmin && body.patientId) targetPatientId = body.patientId;
    text = (body.text || "").trim();
    if (isAdmin && (body.mode === "BOT" || body.mode === "HUMAN")) {
      switchMode = body.mode;
    }
  }

  const thread = await getOrCreateThread(targetPatientId);

  if (switchMode) {
    const updated = await prisma.directThread.update({
      where: { id: thread.id },
      data: { mode: switchMode },
    });
    return NextResponse.json({ thread: updated });
  }

  if (!text && !mediaPath) {
    return NextResponse.json({ error: "Envie uma mensagem, foto ou áudio." }, { status: 400 });
  }

  const message = await prisma.directMessage.create({
    data: {
      threadId: thread.id,
      senderId: session.user.id,
      senderRole: isAdmin ? "ADMIN" : "PATIENT",
      type: msgType,
      text: text || null,
      mediaPath,
      mediaDurationSec,
    },
  });

  await prisma.directThread.update({
    where: { id: thread.id },
    data: {
      lastMessageAt: new Date(),
      ...(isAdmin ? { unreadByPatient: { increment: 1 } } : { unreadByAdmin: { increment: 1 } }),
    },
  });

  if (isAdmin) {
    await sendPushToUser(
      targetPatientId,
      "Nova mensagem da nutricionista",
      text || (msgType === "AUDIO" ? "Áudio enviado" : "Imagem enviada"),
      "/conta/chat",
    );
  }

  await emitWebhookEvent("direct_message.created", {
    threadId: thread.id,
    patientId: targetPatientId,
    senderRole: isAdmin ? "ADMIN" : "PATIENT",
    type: msgType,
  });

  return NextResponse.json({ message }, { status: 201 });
}
