import { NextRequest, NextResponse } from "next/server";
import { encryptSecret, prisma } from "@apnutri/db";
import { googleClient, pullBusyFromGoogle } from "@/lib/google-calendar";
import { requireClinicalAccess } from "@/lib/session";
import { getRedis } from "@/lib/queue";
import { invalidateSettingsCache } from "@/lib/cache";

export async function GET(req: NextRequest) {
  const session = await requireClinicalAccess();
  const baseUrl = process.env.APP_URL || "http://localhost:3000";
  const oauthError = req.nextUrl.searchParams.get("error");
  if (oauthError) {
    return NextResponse.redirect(new URL(`/admin/calendario?erro=${encodeURIComponent(oauthError)}`, baseUrl));
  }

  const code = req.nextUrl.searchParams.get("code");
  const state = req.nextUrl.searchParams.get("state");
  const client = googleClient();
  if (!code || !state || !client) {
    return NextResponse.redirect(new URL("/admin/calendario?erro=state", baseUrl));
  }

  const redisKey = `oauth:google:state:${state}`;
  const boundUserId = await getRedis().get(redisKey).catch(() => null);
  await getRedis().del(redisKey).catch(() => null);

  if (!boundUserId || boundUserId !== session.user.id) {
    return NextResponse.redirect(new URL("/admin/calendario?erro=state", baseUrl));
  }

  let tokens;
  try {
    ({ tokens } = await client.getToken(code));
  } catch {
    return NextResponse.redirect(new URL("/admin/calendario?erro=exchange", baseUrl));
  }

  const existing = await prisma.googleCalendarConnection.findUnique({ where: { userId: session.user.id } });
  const encryptedAccess = tokens.access_token ? encryptSecret(tokens.access_token) : null;
  const encryptedRefresh = tokens.refresh_token ? encryptSecret(tokens.refresh_token) : existing?.refreshToken;
  if (!encryptedAccess || !encryptedRefresh) {
    return NextResponse.redirect(new URL("/admin/calendario?erro=token", baseUrl));
  }

  await prisma.googleCalendarConnection.upsert({
    where: { userId: session.user.id },
    update: {
      accessToken: encryptedAccess,
      refreshToken: encryptedRefresh,
      expiry: new Date(tokens.expiry_date || Date.now() + 3600_000),
    },
    create: {
      userId: session.user.id,
      accessToken: encryptedAccess,
      refreshToken: encryptedRefresh,
      expiry: new Date(tokens.expiry_date || Date.now() + 3600_000),
    },
  });
  await prisma.siteSettings.update({
    where: { id: "default" },
    data: { integrations: { googleCalendarConnected: true, whatsappConnected: Boolean(process.env.WHATSAPP_TOKEN) } },
  });
  await invalidateSettingsCache();
  await pullBusyFromGoogle(session.user.id).catch(() => null);
  return NextResponse.redirect(new URL("/admin/calendario?conectado=1", baseUrl));
}
