import { NextRequest, NextResponse } from "next/server";
import { mkdir, writeFile } from "fs/promises";
import path from "path";
import { randomBytes } from "crypto";
import {
  getConfigFromEnv,
  markRead,
  parseIncoming,
  sendButtons,
  sendList,
  sendText,
  verifyMetaSignature,
  verifyWebhook,
} from "@apnutri/whatsapp";
import { analyzePlatePhoto, getAiConfigFromEnv } from "@apnutri/ai";
import { handleTurn } from "@/lib/engine";
import { FoodLogSource, PaymentStatus, prisma, searchFoods } from "@apnutri/db";
import { nutrientsForGrams } from "@apnutri/nutrition";
import { rateLimit } from "@/lib/rate-limit";
import { uploadRoot } from "@/lib/uploads";

export async function GET(req: NextRequest) {
  const url = req.nextUrl;
  const challenge = verifyWebhook(
    url.searchParams.get("hub.mode"),
    url.searchParams.get("hub.verify_token"),
    url.searchParams.get("hub.challenge"),
    process.env.WHATSAPP_VERIFY_TOKEN || "apnutri-verify",
  );
  if (!challenge) return new NextResponse("forbidden", { status: 403 });
  return new NextResponse(challenge, { status: 200 });
}

export async function POST(req: NextRequest) {
  const rawBody = await req.text();
  const sig = req.headers.get("x-hub-signature-256");
  const config = getConfigFromEnv();

  if ((config?.provider || "meta") === "meta" && !verifyMetaSignature(rawBody, sig, process.env.WHATSAPP_APP_SECRET)) {
    return NextResponse.json({ error: "Assinatura inválida" }, { status: 401 });
  }

  const body = JSON.parse(rawBody || "{}");
  const messages = parseIncoming(body);
  if (!config) return NextResponse.json({ ok: true, skipped: true });

  for (const msg of messages) {
    if (!(await rateLimit(`wa:${msg.from}`, 30, 60))) continue;
    await markRead(config, msg.messageId).catch(() => null);
    const user = await prisma.user.findUnique({ where: { phone: msg.from } });

    if (msg.imageId || msg.documentId) {
      const mediaId = msg.imageId || msg.documentId!;
      const downloaded = await downloadWhatsappMedia(config.token, mediaId).catch(() => null);
      if (downloaded && user) {
        const appt = await prisma.appointment.findFirst({
          where: { patientId: user.id, paymentStatus: { in: [PaymentStatus.PENDING, PaymentStatus.SUBMITTED] } },
          orderBy: { start: "desc" },
        });
        if (appt) {
          await prisma.paymentProof.create({
            data: { appointmentId: appt.id, userId: user.id, filePath: downloaded.filePath, source: "WHATSAPP" },
          });
          await prisma.appointment.update({
            where: { id: appt.id },
            data: { paymentStatus: PaymentStatus.SUBMITTED },
          });
          await sendText(config, msg.from, "Comprovante recebido. A nutri confirma o Pix no painel.");
          continue;
        }

        // No pending Pix -> if it's an image, register in Diary (and analyze with AI if configured)
        if (msg.imageId) {
          const aiConfig = getAiConfigFromEnv();
          if (aiConfig) {
            try {
              const analysis = await analyzePlatePhoto(
                aiConfig,
                { mimeType: downloaded.mimeType, base64Data: downloaded.buf.toString("base64") },
                msg.text,
              );
              let totalKcal = 0;
              for (const item of analysis.items) {
                const match = (await searchFoods({ query: item.searchTerm || item.name, limit: 1 }))[0];
                const calc = match ? nutrientsForGrams(match, item.estimatedGrams) : null;
                totalKcal += calc?.energyKcal ?? 0;
                await prisma.foodLogEntry.create({
                  data: {
                    patientId: user.id,
                    mealName: analysis.mealGuess || "Refeição (WhatsApp)",
                    foodId: match?.id || null,
                    customLabel: match ? null : item.name,
                    grams: item.estimatedGrams,
                    energyKcal: calc?.energyKcal ?? 0,
                    proteinG: calc?.proteinG ?? 0,
                    carbsG: calc?.carbsG ?? 0,
                    fatG: calc?.fatG ?? 0,
                    fiberG: calc?.fiberG ?? 0,
                    photoPath: downloaded.filePath,
                    source: FoodLogSource.AI_PHOTO,
                    confirmed: false,
                  },
                });
              }
              await sendText(
                config,
                msg.from,
                `Foto registrada no seu Diário Alimentar (~${Math.round(totalKcal)} kcal estimadas com base na TACO/IBGE). Confira e ajuste no app em /conta/diario.`,
              );
              continue;
            } catch {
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
      if (out.type === "buttons" && out.options?.length) {
        if (out.options.length <= 3) await sendButtons(config, msg.from, out.text, out.options);
        else await sendList(config, msg.from, out.text, "Opções", out.options);
      } else if (out.type === "list" && out.options?.length) {
        await sendList(config, msg.from, out.text, "Ver lista", out.options);
      } else if (out.text) {
        await sendText(config, msg.from, out.text);
      }
    }
  }

  return NextResponse.json({ ok: true });
}

async function downloadWhatsappMedia(token: string, mediaId: string) {
  const meta = await fetch(`https://graph.facebook.com/v21.0/${mediaId}`, {
    headers: { Authorization: `Bearer ${token}` },
  });
  if (!meta.ok) throw new Error("media meta");
  const json = (await meta.json()) as { url?: string; mime_type?: string };
  if (!json.url) throw new Error("no url");
  const bin = await fetch(json.url, { headers: { Authorization: `Bearer ${token}` } });
  const buf = Buffer.from(await bin.arrayBuffer());
  const mimeType = json.mime_type || "image/jpeg";
  const ext = mimeType.includes("pdf") ? "pdf" : "jpg";
  const name = `${randomBytes(12).toString("hex")}.${ext}`;
  const dir = path.join(uploadRoot(), "proofs");
  await mkdir(dir, { recursive: true });
  await writeFile(path.join(dir, name), buf);
  return { filePath: `/uploads/proofs/${name}`, buf, mimeType };
}
