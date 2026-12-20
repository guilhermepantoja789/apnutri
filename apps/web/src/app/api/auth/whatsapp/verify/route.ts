import { NextRequest, NextResponse } from "next/server";
import { compare, hash } from "bcryptjs";
import { randomBytes } from "crypto";
import { prisma, Role } from "@apnutri/db";
import { digitsPhone } from "@/lib/utils";
import { auth } from "@/lib/auth";
import { isStaffRole } from "@/lib/admin-labels";

export async function POST(req: NextRequest) {
  const { phone, code, name } = await req.json();
  const normalized = digitsPhone(phone || "");
  const otp = await prisma.otpCode.findFirst({
    where: { phone: normalized, expiresAt: { gt: new Date() } },
    orderBy: { createdAt: "desc" },
  });
  if (!otp || otp.attempts >= 5) return NextResponse.json({ error: "Código expirado" }, { status: 400 });
  const ok = await compare(String(code), otp.codeHash);
  await prisma.otpCode.update({ where: { id: otp.id }, data: { attempts: { increment: 1 } } });
  if (!ok) return NextResponse.json({ error: "Código inválido" }, { status: 400 });

  let user = await prisma.user.findUnique({ where: { phone: normalized } });
  if (!user) {
    const email = `${normalized}@whatsapp.apnutri.local`;
    const existingEmail = await prisma.user.findUnique({ where: { email } });
    if (existingEmail) user = existingEmail;
    else {
      const id = randomBytes(16).toString("hex");
      const password = await hash(randomBytes(24).toString("hex"), 12);
      user = await prisma.user.create({
        data: {
          id,
          name: name || "Paciente",
          email,
          emailVerified: true,
          phone: normalized,
          role: Role.PATIENT,
          lgpdConsentAt: new Date(),
          accounts: {
            create: {
              id: randomBytes(16).toString("hex"),
              accountId: id,
              providerId: "credential",
              issuer: "local:credential",
              password,
            },
          },
          profile: { create: {} },
        },
      });
    }
  }

  const ctx = await auth.$context;
  const session = await ctx.internalAdapter.createSession(user.id, false);
  const cookieName = ctx.authCookies.sessionToken.name;
  const res = NextResponse.json({ ok: true, redirect: isStaffRole(user.role) ? "/admin" : "/conta" });
  res.cookies.set(cookieName, session.token, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 60 * 60 * 24 * 14,
  });
  return res;
}
