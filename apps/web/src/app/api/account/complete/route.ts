import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { hashIp, prisma } from "@apnutri/db";
import { getAuthenticatedApiUser } from "@/lib/session";
import { digitsPhone } from "@/lib/utils";
import { getClientIp } from "@/lib/rate-limit";

const CompleteAccountSchema = z.object({
  phone: z.string().max(40).optional(),
  consent: z.boolean().optional(),
});

export async function POST(req: NextRequest) {
  const auth = await getAuthenticatedApiUser();
  if (!auth) return NextResponse.json({ error: "Não autenticado" }, { status: 401 });

  let rawBody: unknown = {};
  const bodyText = await req.text();
  if (bodyText.trim().length > 0) {
    try {
      rawBody = JSON.parse(bodyText);
    } catch {
      return NextResponse.json({ error: "JSON inválido." }, { status: 400 });
    }
  }
  const parsed = CompleteAccountSchema.safeParse(rawBody);
  if (!parsed.success) {
    return NextResponse.json({ error: "Dados inválidos", details: parsed.error.flatten() }, { status: 400 });
  }
  const body = parsed.data;
  const rawPhone = body.phone ? digitsPhone(body.phone) : "";
  if (rawPhone && rawPhone.length < 10) {
    return NextResponse.json(
      { error: "Informe um WhatsApp válido com DDD/DDI (ex.: 5511999999999)." },
      { status: 400 },
    );
  }
  const phone = rawPhone || undefined;
  const now = new Date();
  const ipHash = hashIp(getClientIp(req));
  const userAgent = req.headers.get("user-agent")?.slice(0, 200) || null;

  try {
    await prisma.$transaction(async (tx) => {
      await tx.user.update({
        where: { id: auth.user.id },
        data: {
          phone,
          lgpdConsentAt: body.consent ? now : undefined,
        },
      });

      if (body.consent) {
        await tx.consentRecord.create({
          data: {
            userId: auth.user.id,
            purpose: "clinical_account_terms_privacy",
            version: "1.0",
            granted: true,
            ipHash,
            userAgent,
            grantedAt: now,
          },
        });
      }

      await tx.patientProfile.upsert({
        where: { userId: auth.user.id },
        update: {},
        create: { userId: auth.user.id },
      });
    });
  } catch (err) {
    const code = (err as { code?: string } | null)?.code;
    if (code === "P2002") {
      return NextResponse.json(
        { error: "Este número de WhatsApp já está vinculado a outra conta." },
        { status: 409 },
      );
    }
    throw err;
  }

  return NextResponse.json({ ok: true });
}
