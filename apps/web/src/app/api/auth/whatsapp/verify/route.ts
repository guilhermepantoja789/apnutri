import { NextRequest, NextResponse } from "next/server";
import { compare, hash } from "bcryptjs";
import { createHmac, randomBytes } from "crypto";
import { hashIp, prisma, Role } from "@apnutri/db";
import { digitsPhone } from "@/lib/utils";
import { auth } from "@/lib/auth";
import { isBackofficeRole } from "@/lib/admin-labels";
import { getClientIp, rateLimit } from "@/lib/rate-limit";

function signBetterAuthCookieValue(token: string, secret: string): string {
  const sig = createHmac("sha256", secret).update(token).digest("base64");
  return `${token}.${sig}`;
}

export async function POST(req: NextRequest) {
  const ip = getClientIp(req);
  if (!(await rateLimit(`otp:verify:ip:${ip}`, 20, 600))) {
    return NextResponse.json({ error: "Muitas tentativas. Aguarde um pouco." }, { status: 429 });
  }

  const body = (await req.json().catch(() => ({}))) as {
    phone?: string;
    code?: string;
    name?: string;
    acceptedLgpd?: boolean;
  };
  const normalized = digitsPhone(body.phone || "");
  if (normalized.length < 12) {
    return NextResponse.json({ error: "WhatsApp inválido" }, { status: 400 });
  }
  if (!(await rateLimit(`otp:verify:phone:${normalized}`, 8, 600))) {
    return NextResponse.json({ error: "Muitas tentativas para este número." }, { status: 429 });
  }

  const otp = await prisma.otpCode.findFirst({
    where: { phone: normalized, expiresAt: { gt: new Date() } },
    orderBy: { createdAt: "desc" },
  });
  if (!otp || otp.attempts >= 5) {
    return NextResponse.json({ error: "Código expirado" }, { status: 400 });
  }

  // Atomic attempt guard to eliminate concurrent brute-force race
  const bumped = await prisma.otpCode.updateMany({
    where: { id: otp.id, attempts: { lt: 5 }, expiresAt: { gt: new Date() } },
    data: { attempts: { increment: 1 } },
  });
  if (bumped.count === 0) {
    return NextResponse.json({ error: "Código expirado" }, { status: 400 });
  }

  const ok = await compare(String(body.code || ""), otp.codeHash);
  if (!ok) {
    return NextResponse.json({ error: "Código inválido" }, { status: 400 });
  }

  // Consume OTP immediately so it can NEVER be replayed
  const consumed = await prisma.otpCode.deleteMany({ where: { id: otp.id } });
  if (consumed.count === 0) {
    return NextResponse.json({ error: "Código já utilizado" }, { status: 400 });
  }

  let user = await prisma.user.findUnique({ where: { phone: normalized } });
  if (user) {
    if (user.deletedAt) {
      return NextResponse.json({ error: "Conta desativada." }, { status: 403 });
    }
    // Never allow backoffice or 2FA-enabled accounts to bypass password + TOTP via WhatsApp OTP
    if (isBackofficeRole(user.role) || user.twoFactorEnabled) {
      return NextResponse.json(
        { error: "Contas com 2FA ou equipe clínica devem entrar com e-mail, senha e código autenticador." },
        { status: 403 },
      );
    }
  } else {
    const email = `${normalized}@whatsapp.apnutri.local`;
    const existingEmail = await prisma.user.findUnique({ where: { email } });
    if (existingEmail) {
      if (existingEmail.deletedAt) {
        return NextResponse.json({ error: "Conta desativada." }, { status: 403 });
      }
      if (isBackofficeRole(existingEmail.role) || existingEmail.twoFactorEnabled) {
        return NextResponse.json(
          { error: "Contas com 2FA ou equipe clínica devem entrar com e-mail e senha." },
          { status: 403 },
        );
      }
      user = existingEmail;
    } else {
      const id = randomBytes(16).toString("hex");
      const password = await hash(randomBytes(24).toString("hex"), 12);
      const consentDate = body.acceptedLgpd === true ? new Date() : null;
      user = await prisma.user.create({
        data: {
          id,
          name: (body.name || "Paciente").trim().slice(0, 120),
          email,
          emailVerified: true,
          phone: normalized,
          role: Role.PATIENT,
          lgpdConsentAt: consentDate,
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
          ...(consentDate
            ? {
                consentRecords: {
                  create: {
                    purpose: "clinical_account_terms_privacy",
                    version: "1.0",
                    granted: true,
                    ipHash: hashIp(ip),
                    userAgent: req.headers.get("user-agent")?.slice(0, 200) || null,
                  },
                },
              }
            : {}),
        },
      });
    }
  }

  const ctx = await auth.$context;
  const session = await ctx.internalAdapter.createSession(user.id, false);
  const cookieName = ctx.authCookies.sessionToken.name;
  const cookieSecret = process.env.BETTER_AUTH_SECRET || ctx.secret;
  const signedValue = cookieSecret ? signBetterAuthCookieValue(session.token, cookieSecret) : session.token;
  const isSecure = (process.env.APP_URL || "").startsWith("https://");

  const res = NextResponse.json({
    ok: true,
    redirect: "/conta",
    requiresConsent: !user.lgpdConsentAt,
  });
  res.cookies.set(cookieName, signedValue, {
    httpOnly: true,
    sameSite: "lax",
    secure: isSecure,
    path: "/",
    maxAge: 60 * 60 * 24 * 14,
  });
  return res;
}
