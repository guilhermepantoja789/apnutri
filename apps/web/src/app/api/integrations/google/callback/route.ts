import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@apnutri/db";
import { googleClient, pullBusyFromGoogle } from "@/lib/google-calendar";
import { requireAdmin } from "@/lib/session";

export async function GET(req: NextRequest) {
  await requireAdmin();
  const code = req.nextUrl.searchParams.get("code");
  const state = req.nextUrl.searchParams.get("state");
  const client = googleClient();
  if (!code || !state || !client) return NextResponse.redirect(new URL("/admin/calendario?erro=1", process.env.APP_URL || "http://localhost:3000"));
  const { tokens } = await client.getToken(code);
  if (!tokens.access_token || !tokens.refresh_token) {
    return NextResponse.redirect(new URL("/admin/calendario?erro=token", process.env.APP_URL || "http://localhost:3000"));
  }
  await prisma.googleCalendarConnection.upsert({
    where: { userId: state },
    update: {
      accessToken: tokens.access_token,
      refreshToken: tokens.refresh_token,
      expiry: new Date(tokens.expiry_date || Date.now() + 3600_000),
    },
    create: {
      userId: state,
      accessToken: tokens.access_token,
      refreshToken: tokens.refresh_token,
      expiry: new Date(tokens.expiry_date || Date.now() + 3600_000),
    },
  });
  await prisma.siteSettings.update({
    where: { id: "default" },
    data: { integrations: { googleCalendarConnected: true, whatsappConnected: Boolean(process.env.WHATSAPP_TOKEN) } },
  });
  await pullBusyFromGoogle(state).catch(() => null);
  return NextResponse.redirect(new URL("/admin/calendario", process.env.APP_URL || "http://localhost:3000"));
}
