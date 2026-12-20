import { NextRequest, NextResponse } from "next/server";
import { hash } from "bcryptjs";
import { randomInt } from "crypto";
import { prisma } from "@apnutri/db";
import { getConfigFromEnv, sendTemplate, sendText } from "@apnutri/whatsapp";
import { digitsPhone } from "@/lib/utils";
import { getClientIp, rateLimit } from "@/lib/rate-limit";

export async function POST(req: NextRequest) {
  const ip = getClientIp(req);
  if (!(await rateLimit(`otp:start:ip:${ip}`, 15, 600))) {
    return NextResponse.json({ error: "Muitas tentativas. Aguarde um pouco." }, { status: 429 });
  }
  const { phone } = await req.json();
  const normalized = digitsPhone(phone || "");
  if (normalized.length < 12) return NextResponse.json({ error: "WhatsApp inválido" }, { status: 400 });
  if (!(await rateLimit(`otp:${normalized}`, 5, 600))) {
    return NextResponse.json({ error: "Muitas tentativas. Aguarde um pouco." }, { status: 429 });
  }
  const code = String(randomInt(100000, 999999));
  const codeHash = await hash(code, 10);
  await prisma.otpCode.create({
    data: { phone: normalized, codeHash, expiresAt: new Date(Date.now() + 10 * 60_000) },
  });
  const config = getConfigFromEnv();
  if (config) {
    const tpl = process.env.WA_TEMPLATE_OTP;
    const lang = process.env.WA_TEMPLATE_LANG || "pt_BR";
    if (tpl) {
      await sendTemplate(config, normalized, tpl, lang, [code], { otpButton: true }).catch(() =>
        sendTemplate(config, normalized, tpl, lang, [code]),
      );
    } else {
      await sendText(config, normalized, `Seu código Apnutri: ${code}`);
    }
  } else if (process.env.NODE_ENV !== "production") {
    console.log("OTP", normalized, code);
  }
  return NextResponse.json({ ok: true, preview: process.env.NODE_ENV !== "production" ? code : undefined });
}
