import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@apnutri/db";
import { googleClient, pullBusyFromGoogle } from "@/lib/google-calendar";
import { requireAdmin } from "@/lib/session";

export async function GET(req: NextRequest) {
  const session = await requireAdmin();
  const baseUrl = process.env.APP_URL || "http://localhost:3000";
  const oauthError = req.nextUrl.searchParams.get("error");
  if (oauthError) {
    return NextResponse.redirect(new URL(`/admin/calendario?erro=${encodeURIComponent(oauthError)}`, baseUrl));
  }

  const code = req.nextUrl.searchParams.get("code");
  const state = req.nextUrl.searchParams.get("state");
  const client = googleClient();
  if (!code || !state || state !== session.user.id || !client) {
    return NextResponse.redirect(new URL("/admin/calendario?erro=state", baseUrl));
  }

  let tokens;
  try {
    ({ tokens } = await client.getToken(code));
  } catch {
    return NextResponse.redirect(new URL("/admin/calendario?erro=exchange", baseUrl));
  }

  const existing = await prisma.googleCalendarConnection.findUnique({ where: { userId: state } });
  const refreshToken = tokens.refresh_token || existing?.refreshToken;
  if (!tokens.access_token || !refreshToken) {
    return NextResponse.redirect(new URL("/admin/calendario?erro=token", baseUrl));
  }

  await prisma.googleCalendarConnection.upsert({
    where: { userId: state },
    update: {
      accessToken: tokens.access_token,
      refreshToken,
      expiry: new Date(tokens.expiry_date || Date.now() + 3600_000),
    },
    create: {
      userId: state,
      accessToken: tokens.access_token,
      refreshToken,
      expiry: new Date(tokens.expiry_date || Date.now() + 3600_000),
    },
  });
  await prisma.siteSettings.update({
    where: { id: "default" },
    data: { integrations: { googleCalendarConnected: true, whatsappConnected: Boolean(process.env.WHATSAPP_TOKEN) } },
  });
  await pullBusyFromGoogle(state).catch(() => null);
  return NextResponse.redirect(new URL("/admin/calendario?conectado=1", baseUrl));
}
