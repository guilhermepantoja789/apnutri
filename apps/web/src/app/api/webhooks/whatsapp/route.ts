import { NextRequest, NextResponse } from "next/server";
import {
  getConfigFromEnv,
  markRead,
  parseIncoming,
  sendButtons,
  sendList,
  sendText,
  verifyProviderWebhook,
  verifyWebhook,
} from "@apnutri/whatsapp";
import { analyzePlatePhoto, getAiConfigFromEnv } from "@apnutri/ai";
import { AI_MEAL_PLAN_REQUIRED_MESSAGE, hasAssignedMealPlan } from "@/lib/ai-access";
import { optimizeImageForAiVision, resolvePlateItemNutrition } from "@/lib/ai-food-evolution";
import {
  buildDailyLimitReachedMessage,
  releasePlateAiQuotaSlot,
  reservePlateAiQuotaSlot,
} from "@/lib/ai-plate-quota";
import { handleTurn } from "@/lib/engine";
import {
  AppointmentStatus,
  assertSafeUrl,
  Channel,
  FoodLogSource,
  isSlotAvailable,
  PaymentStatus,
  prisma,
  sanitizeLogError,
} from "@apnutri/db";
import { rateLimit } from "@/lib/rate-limit";
import { MAX_UPLOAD_BYTES, saveBufferUpload } from "@/lib/uploads";
import { calendarQueue } from "@/lib/queue";
import { emitWebhookEvent } from "@/lib/webhooks";

const ALLOWED_META_MEDIA_HOSTS = [
  /^graph\.facebook\.com$/,
  /\.fbsbx\.com$/,
  /\.facebook\.com$/,
  /\.whatsapp\.net$/,
];

export async function GET(req: NextRequest) {
  const expectedVerifyToken = process.env.WHATSAPP_VERIFY_TOKEN?.trim();
  if (!expectedVerifyToken) {
    return new NextResponse("forbidden", { status: 403 });
  }
  const url = req.nextUrl;
  const challenge = verifyWebhook(
    url.searchParams.get("hub.mode"),
    url.searchParams.get("hub.verify_token"),
    url.searchParams.get("hub.challenge"),
    expectedVerifyToken,
  );
  if (!challenge) return new NextResponse("forbidden", { status: 403 });
  return new NextResponse(challenge, { status: 200 });
}

function brazilianPhoneCandidates(raw: string): string[] {
  const digits = raw.replace(/\D/g, "");
  if (!digits) return [];
  const candidates = new Set<string>([digits]);
  if (digits.startsWith("55")) {
    if (digits.length === 12) {
      candidates.add(`${digits.slice(0, 4)}9${digits.slice(4)}`);
    } else if (digits.length === 13 && digits[4] === "9") {
      candidates.add(`${digits.slice(0, 4)}${digits.slice(5)}`);
    }
  }
  return Array.from(candidates);
}

export async function POST(req: NextRequest) {
  const rawBody = await req.text();
  const config = getConfigFromEnv();
  const provider = config?.provider || "meta";

  const verified = verifyProviderWebhook({
    provider,
    rawBody,
    headers: req.headers,
    metaAppSecret: process.env.WHATSAPP_APP_SECRET,
    evolutionWebhookSecret: process.env.EVOLUTION_WEBHOOK_SECRET || process.env.EVOLUTION_API_KEY,
    wahaWebhookSecret: process.env.WAHA_WEBHOOK_SECRET || process.env.WAHA_API_KEY,
  });

  if (!verified) {
    console.warn(`[whatsapp webhook] Assinatura/segredo inválido para provedor ${provider}`);
    return NextResponse.json({ error: "Assinatura inválida" }, { status: 401 });
  }

  let body: unknown = {};
  try {
    body = JSON.parse(rawBody || "{}");
  } catch {
    console.warn("[whatsapp webhook] Corpo JSON inválido");
    return NextResponse.json({ error: "JSON inválido" }, { status: 400 });
  }

  const messages = parseIncoming(body, provider);
  if (!config) {
    console.warn("[whatsapp webhook] Ignorado: credenciais do provedor WhatsApp não configuradas no .env");
    return NextResponse.json({ ok: true, skipped: true });
  }
  if (messages.length > 0) {
    console.log(`[whatsapp webhook] Recebida(s) ${messages.length} mensagem(ns) via ${provider}`);
  }

  for (const msg of messages) {
    if (!(await rateLimit(`wa:${msg.from}`, 30, 60))) continue;
    await markRead(config, msg.messageId).catch((err) => {
      console.error("[whatsapp webhook] Erro ao marcar como lida:", sanitizeLogError(err));
    });
    const candidates = brazilianPhoneCandidates(msg.from);
    const user = candidates.length
      ? await prisma.user.findFirst({ where: { phone: { in: candidates }, deletedAt: null } })
      : null;

    if ((msg.imageId || msg.documentId) && provider === "meta") {
      const mediaId = msg.imageId || msg.documentId!;
      const downloaded = await downloadWhatsappMedia(config.token, mediaId).catch(() => null);
      if (downloaded && user) {
        const appt = await prisma.appointment.findFirst({
          where: {
            patientId: user.id,
            status: { not: AppointmentStatus.CANCELLED },
            pixPayload: { not: null },
            paymentStatus: { in: [PaymentStatus.PENDING, PaymentStatus.SUBMITTED, PaymentStatus.REJECTED] },
          },
          orderBy: { start: "desc" },
        });
        if (appt) {
          const reserved = await prisma.$transaction(async (tx) => {
            const available = await isSlotAvailable(
              { start: appt.start, end: appt.end, excludeAppointmentId: appt.id },
              tx,
            );
            if (!available) return false;

            await tx.paymentProof.create({
              data: { appointmentId: appt.id, userId: user.id, filePath: downloaded.filePath, source: "WHATSAPP" },
            });
            await tx.appointment.update({
              where: { id: appt.id },
              data: {
                status: appt.status === AppointmentStatus.CONFIRMED ? AppointmentStatus.CONFIRMED : AppointmentStatus.SCHEDULED,
                paymentStatus: PaymentStatus.SUBMITTED,
              },
            });
            return true;
          });
          if (!reserved) {
            await sendText(
              config,
              msg.from,
              "Este horário acabou de ser reservado por outro paciente. Escolha um novo horário pelo menu de agendamento ou no aplicativo.",
            );
            continue;
          }
          await calendarQueue().add("upsert", { appointmentId: appt.id }).catch(() => null);
          await emitWebhookEvent("payment.submitted", {
            appointmentId: appt.id,
            patientId: user.id,
            filePath: downloaded.filePath,
            source: "WHATSAPP",
          });
          await sendText(
            config,
            msg.from,
            "Comprovante recebido! Seu horário foi reservado e está aguardando aprovação da nutricionista.",
          );
          continue;
        }

        // No pending Pix -> if it's an image, register in Diary (and analyze with AI if configured and user has an assigned meal plan)
        if (msg.imageId && downloaded.mimeType.startsWith("image/")) {
          const aiConfig = getAiConfigFromEnv();
          if (aiConfig) {
            if (!(await hasAssignedMealPlan(user.id))) {
              await sendText(config, msg.from, AI_MEAL_PLAN_REQUIRED_MESSAGE);
              continue;
            }
            const reservation = await reservePlateAiQuotaSlot({
              userId: user.id,
              channel: Channel.WHATSAPP,
              model: aiConfig.model,
            });
            if (!reservation.allowed) {
              await sendText(config, msg.from, buildDailyLimitReachedMessage(reservation.quota));
              continue;
            }
            try {
              // Strip EXIF and resize <=1024px before sending photo to AI (LGPD + cost optimization)
              const cleanImgBuf = await optimizeImageForAiVision(downloaded.buf);
              const analysis = await analyzePlatePhoto(
                aiConfig,
                { mimeType: "image/jpeg", base64Data: cleanImgBuf.toString("base64") },
                msg.text,
              );
              let totalKcal = 0;
              for (const item of analysis.items) {
                const resolved = await resolvePlateItemNutrition(item);
                totalKcal += resolved.energyKcal;
                await prisma.foodLogEntry.create({
                  data: {
                    patientId: user.id,
                    mealName: analysis.mealGuess || "Refeição (WhatsApp)",
                    foodId: resolved.foodId,
                    customLabel: resolved.customLabel,
                    grams: resolved.grams,
                    energyKcal: resolved.energyKcal,
                    proteinG: resolved.proteinG,
                    carbsG: resolved.carbsG,
                    fatG: resolved.fatG,
                    fiberG: resolved.fiberG,
                    photoPath: downloaded.filePath,
                    source: FoodLogSource.AI_PHOTO,
                    confirmed: false,
                    notes: resolved.notes,
                  },
                });
              }
              await sendText(
                config,
                msg.from,
                `Foto registrada no seu Diário Alimentar (~${Math.round(totalKcal)} kcal estimadas). Restam ${reservation.quota.remaining}/${reservation.quota.limit} análises IA hoje. Confira e ajuste no app em /conta/diario.`,
              );
              continue;
            } catch {
              await releasePlateAiQuotaSlot(reservation.reservationId);
              /* fallback below */
            }
          }
          await sendText(config, msg.from, "Recebi sua foto! Você pode acompanhar o registro no app.");
          continue;
        }
      }
    }

    const input = msg.buttonTitle || msg.text || "";
    const result = await handleTurn(
      { channel: "WHATSAPP", userId: user?.id, phone: msg.from },
      input,
      msg.buttonId,
    );
    for (const out of result.messages) {
      try {
        if (out.type === "buttons" && out.options?.length) {
          if (out.options.length <= 3) await sendButtons(config, msg.from, out.text, out.options);
          else await sendList(config, msg.from, out.text, "Opções", out.options);
        } else if (out.type === "list" && out.options?.length) {
          await sendList(config, msg.from, out.text, "Ver lista", out.options);
        } else if (out.text) {
          await sendText(config, msg.from, out.text);
        }
      } catch (err) {
        console.error("[whatsapp webhook] Falha ao enviar resposta:", sanitizeLogError(err));
      }
    }
  }

  return NextResponse.json({ ok: true });
}

async function downloadWhatsappMedia(token: string, mediaId: string) {
  if (!/^\d{5,32}$/.test(mediaId)) {
    throw new Error("mediaId inválido");
  }
  const meta = await fetch(`https://graph.facebook.com/v21.0/${mediaId}`, {
    headers: { Authorization: `Bearer ${token}` },
    signal: AbortSignal.timeout(10_000),
    redirect: "error",
  });
  if (!meta.ok) throw new Error("media meta");
  const json = (await meta.json()) as { url?: string; mime_type?: string; file_size?: number };
  if (!json.url) throw new Error("no url");
  if (json.file_size && json.file_size > MAX_UPLOAD_BYTES) throw new Error("media too large");

  await assertSafeUrl(json.url, {
    allowHttp: false,
    allowPrivate: false,
    allowedHostPatterns: ALLOWED_META_MEDIA_HOSTS,
  });

  const bin = await fetch(json.url, {
    headers: { Authorization: `Bearer ${token}` },
    signal: AbortSignal.timeout(15_000),
    redirect: "error",
  });
  if (!bin.ok) throw new Error("media download failed");
  const contentLength = Number(bin.headers.get("content-length") || 0);
  if (contentLength > MAX_UPLOAD_BYTES) throw new Error("media too large");

  const buf = Buffer.from(await bin.arrayBuffer());
  if (buf.length === 0 || buf.length > MAX_UPLOAD_BYTES) throw new Error("media size invalid");

  const mimeType = json.mime_type || "image/jpeg";
  const ext = mimeType.includes("pdf")
    ? "pdf"
    : mimeType.includes("png")
      ? "png"
      : mimeType.includes("webp")
        ? "webp"
        : "jpg";

  const filePath = await saveBufferUpload(buf, ext, "proofs", {
    allowedExts: new Set(["pdf", "jpg", "jpeg", "png", "webp"]),
  });
  return { filePath, buf, mimeType };
}
