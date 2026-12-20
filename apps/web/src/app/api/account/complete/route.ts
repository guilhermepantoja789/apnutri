import { NextRequest, NextResponse } from "next/server";
import { hashIp, prisma } from "@apnutri/db";
import { getAuthenticatedApiUser } from "@/lib/session";
import { digitsPhone } from "@/lib/utils";
import { getClientIp } from "@/lib/rate-limit";

export async function POST(req: NextRequest) {
  const auth = await getAuthenticatedApiUser();
  if (!auth) return NextResponse.json({ error: "Não autenticado" }, { status: 401 });

  const body = (await req.json().catch(() => ({}))) as { phone?: string; consent?: boolean };
  const rawPhone = body.phone ? digitsPhone(body.phone) : "";
  if (rawPhone && rawPhone.length < 10) {
    return NextResponse.json(
      { error: "Informe um WhatsApp válido com DDD/DDI (ex.: 5511999999999)." },
      { status: 400 },
    );
  }
  const phone = rawPhone || undefined;
  const now = new Date();

  try {
    await prisma.user.update({
      where: { id: auth.user.id },
      data: {
        phone,
        lgpdConsentAt: body.consent ? now : undefined,
      },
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

  if (body.consent) {
    await prisma.consentRecord
      .create({
        data: {
          userId: auth.user.id,
          purpose: "clinical_account_terms_privacy",
          version: "1.0",
          granted: true,
          ipHash: hashIp(getClientIp(req)),
          userAgent: req.headers.get("user-agent")?.slice(0, 200) || null,
          grantedAt: now,
        },
      })
      .catch(() => null);
  }

  await prisma.patientProfile.upsert({
    where: { userId: auth.user.id },
    update: {},
    create: { userId: auth.user.id },
  });
  return NextResponse.json({ ok: true });
}
