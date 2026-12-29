import { NextRequest, NextResponse } from "next/server";
import { getAuthenticatedApiUser } from "@/lib/session";
import { isSecretaryRole, isStaffRole } from "@/lib/admin-labels";
import { DirectMessageType, prisma, ThreadMode } from "@apnutri/db";
import { saveUpload } from "@/lib/uploads";
import { sendPushToUser } from "@/lib/push";
import { emitWebhookEvent } from "@/lib/webhooks";
import { rateLimit } from "@/lib/rate-limit";

const DEFAULT_PAGE_LIMIT = 40;
const MAX_PAGE_LIMIT = 100;

async function getOrCreateThread(patientId: string) {
  return prisma.directThread.upsert({
    where: { patientId },
    update: {},
    create: { patientId, mode: ThreadMode.HUMAN },
  });
}

function parseLimit(raw: string | null, fallback = DEFAULT_PAGE_LIMIT): number {
  const n = Number.parseInt(raw || "", 10);
  if (!Number.isFinite(n) || n <= 0) return fallback;
  return Math.min(MAX_PAGE_LIMIT, n);
}

const MESSAGE_SELECT = {
  id: true,
  threadId: true,
  senderId: true,
  senderRole: true,
  type: true,
  text: true,
  mediaPath: true,
  mediaDurationSec: true,
  readAt: true,
  createdAt: true,
} as const;

export async function GET(req: NextRequest) {
  const auth = await getAuthenticatedApiUser();
  if (!auth) return NextResponse.json({ error: "Não autenticado" }, { status: 401 });
  if (isSecretaryRole(auth.user.role)) {
    return NextResponse.json({ error: "Acesso restrito à equipe clínica" }, { status: 403 });
  }

  const isStaff = isStaffRole(auth.user.role);
  const searchParams = req.nextUrl.searchParams;
  const patientIdParam = searchParams.get("patientId");
  const limit = parseLimit(searchParams.get("limit"));
  const before = searchParams.get("before")?.trim() || null;
  const after = searchParams.get("after")?.trim() || null;
  const cursor = searchParams.get("cursor")?.trim() || null;

  if (isStaff && !patientIdParam) {
    const rawThreads = await prisma.directThread.findMany({
      select: {
        id: true,
        patientId: true,
        mode: true,
        lastMessageAt: true,
        unreadByAdmin: true,
        unreadByPatient: true,
        patient: { select: { id: true, name: true, email: true, phone: true } },
        messages: {
          orderBy: [{ createdAt: "desc" }, { id: "desc" }],
          take: 1,
          select: MESSAGE_SELECT,
        },
      },
      orderBy: [{ lastMessageAt: "desc" }, { id: "desc" }],
      ...(cursor ? { cursor: { id: cursor }, skip: 1 } : {}),
      take: limit + 1,
    });

    const hasMore = rawThreads.length > limit;
    const threads = hasMore ? rawThreads.slice(0, limit) : rawThreads;
    const nextCursor = hasMore ? threads[threads.length - 1]?.id ?? null : null;
    return NextResponse.json({ threads, nextCursor, hasMore });
  }

  const targetPatientId = isStaff && patientIdParam ? patientIdParam : auth.user.id;
  const thread = await getOrCreateThread(targetPatientId);

  // Only run unread write queries when there are actually unread messages for this viewer
  const hasUnreadForViewer = isStaff ? thread.unreadByAdmin > 0 : thread.unreadByPatient > 0;
  if (hasUnreadForViewer && !before) {
    await Promise.all([
      prisma.directThread.update({
        where: { id: thread.id },
        data: isStaff ? { unreadByAdmin: 0 } : { unreadByPatient: 0 },
      }),
      prisma.directMessage.updateMany({
        where: {
          threadId: thread.id,
          senderRole: isStaff ? "PATIENT" : "ADMIN",
          readAt: null,
        },
        data: { readAt: new Date() },
      }),
    ]);
  }

  // Incremental delta fetch for polling newer messages after a known cursor
  if (after) {
    const anchor = await prisma.directMessage.findFirst({
      where: { id: after, threadId: thread.id },
      select: { id: true, createdAt: true },
    });
    if (anchor) {
      const newerMessages = await prisma.directMessage.findMany({
        where: {
          threadId: thread.id,
          OR: [
            { createdAt: { gt: anchor.createdAt } },
            { createdAt: anchor.createdAt, id: { gt: anchor.id } },
          ],
        },
        select: MESSAGE_SELECT,
        orderBy: [{ createdAt: "asc" }, { id: "asc" }],
        take: limit,
      });
      return NextResponse.json({ thread, messages: newerMessages, incremental: true });
    }
  }

  // Cursor-based pagination (newest first in DB, reversed to chronological for UI)
  const rawMessages = await prisma.directMessage.findMany({
    where: { threadId: thread.id },
    select: MESSAGE_SELECT,
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    ...(before ? { cursor: { id: before }, skip: 1 } : {}),
    take: limit + 1,
  });

  const hasMore = rawMessages.length > limit;
  const pageDesc = hasMore ? rawMessages.slice(0, limit) : rawMessages;
  const messages = [...pageDesc].reverse();
  const nextCursor = hasMore ? messages[0]?.id ?? null : null;

  return NextResponse.json({ thread, messages, nextCursor, hasMore });
}

export async function POST(req: NextRequest) {
  const auth = await getAuthenticatedApiUser();
  if (!auth) return NextResponse.json({ error: "Não autenticado" }, { status: 401 });
  if (isSecretaryRole(auth.user.role)) {
    return NextResponse.json({ error: "Acesso restrito à equipe clínica" }, { status: 403 });
  }

  if (!(await rateLimit(`messages:${auth.user.id}`, 40, 60))) {
    return NextResponse.json({ error: "Muitas mensagens enviadas. Aguarde um momento." }, { status: 429 });
  }

  const isStaff = isStaffRole(auth.user.role);
  const contentType = req.headers.get("content-type") || "";

  let targetPatientId = auth.user.id;
  let text = "";
  let msgType: DirectMessageType = DirectMessageType.TEXT;
  let mediaPath: string | null = null;
  let mediaDurationSec: number | null = null;
  let switchMode: ThreadMode | undefined;

  if (contentType.includes("multipart/form-data")) {
    const form = await req.formData();
    if (isStaff && form.get("patientId")) targetPatientId = String(form.get("patientId"));
    text = String(form.get("text") || "").trim();
    const kind = String(form.get("type") || "TEXT").toUpperCase();
    const file = form.get("file");
    if (form.get("durationSec")) mediaDurationSec = Number(form.get("durationSec")) || null;

    if (file instanceof File) {
      const folder = kind === "AUDIO" ? "chat-audio" : "chat-media";
      try {
        mediaPath = await saveUpload(file, folder);
      } catch (err) {
        const message = err instanceof Error ? err.message : "Erro ao salvar arquivo.";
        return NextResponse.json({ error: message }, { status: 400 });
      }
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
    if (isStaff && body.patientId) targetPatientId = body.patientId;
    text = (body.text || "").trim();
    if (isStaff && (body.mode === "BOT" || body.mode === "HUMAN")) {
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
      senderId: auth.user.id,
      senderRole: isStaff ? "ADMIN" : "PATIENT",
      type: msgType,
      text: text || null,
      mediaPath,
      mediaDurationSec,
    },
    select: MESSAGE_SELECT,
  });

  await prisma.directThread.update({
    where: { id: thread.id },
    data: {
      lastMessageAt: new Date(),
      ...(isStaff ? { unreadByPatient: { increment: 1 } } : { unreadByAdmin: { increment: 1 } }),
    },
  });

  if (isStaff) {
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
    senderRole: isStaff ? "ADMIN" : "PATIENT",
    type: msgType,
  });

  return NextResponse.json({ message }, { status: 201 });
}
