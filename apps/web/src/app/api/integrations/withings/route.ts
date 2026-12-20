import { NextRequest, NextResponse } from "next/server";
import { createHmac, randomBytes, timingSafeEqual } from "crypto";
import { decryptSecret, encryptNullable, encryptSecret, MeasurementSource, prisma } from "@apnutri/db";
import { getAuthenticatedApiUser } from "@/lib/session";
import { emitWebhookEvent } from "@/lib/webhooks";
import { getRedis } from "@/lib/queue";
import { getClientIp, rateLimit } from "@/lib/rate-limit";

const WITHINGS_STATE_COOKIE = "apnutri_withings_state";

function safeEqual(a: string, b: string): boolean {
  const ba = Buffer.from(a, "utf8");
  const bb = Buffer.from(b, "utf8");
  if (ba.length !== bb.length) return false;
  return timingSafeEqual(ba, bb);
}

function verifyWithingsWebhookSecret(req: NextRequest, rawBody: string): boolean {
  const secret = process.env.WITHINGS_WEBHOOK_SECRET?.trim();
  if (!secret) return false;

  const sigHeader = req.headers.get("x-withings-signature") || req.headers.get("x-hub-signature-256");
  if (sigHeader) {
    const provided = sigHeader.startsWith("sha256=") ? sigHeader.slice(7) : sigHeader;
    const expected = createHmac("sha256", secret).update(rawBody).digest("hex");
    return safeEqual(provided, expected);
  }

  const token = req.headers.get("x-webhook-secret") || req.nextUrl.searchParams.get("token") || "";
  if (!token) return false;
  return safeEqual(token, secret);
}

/**
 * GET: Returns Withings OAuth connect URL (when WITHINGS_CLIENT_ID is set) or handles OAuth callback (?code=&state=).
 * POST: Receives authenticated Withings webhook notification when a connected patient steps on a Withings scale.
 */
export async function GET(req: NextRequest) {
  const auth = await getAuthenticatedApiUser();
  if (!auth) return NextResponse.json({ error: "Não autenticado" }, { status: 401 });

  const url = req.nextUrl;
  const code = url.searchParams.get("code");
  const state = url.searchParams.get("state");

  const clientId = process.env.WITHINGS_CLIENT_ID;
  const clientSecret = process.env.WITHINGS_CLIENT_SECRET;
  const appUrl = (process.env.APP_URL || "http://localhost:3000").replace(/\/$/, "");
  const redirectUri = `${appUrl}/api/integrations/withings`;

  if (code && state) {
    if (!clientId || !clientSecret) return NextResponse.redirect(`${appUrl}/conta/dados?withings=unconfigured`);

    // Verify CSRF state nonce against both HttpOnly cookie and Redis binding to authenticated user
    const cookieState = req.cookies.get(WITHINGS_STATE_COOKIE)?.value || "";
    const redisKey = `oauth:withings:state:${state}`;
    const boundUserId = await getRedis().get(redisKey).catch(() => null);
    await getRedis().del(redisKey).catch(() => null);

    if (!cookieState || !safeEqual(cookieState, state) || boundUserId !== auth.user.id) {
      return NextResponse.redirect(`${appUrl}/conta/dados?withings=invalid_state`);
    }

    const tokenRes = await fetch("https://wbsapi.withings.net/v2/oauth2", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        action: "requesttoken",
        grant_type: "authorization_code",
        client_id: clientId,
        client_secret: clientSecret,
        code,
        redirect_uri: redirectUri,
      }),
      signal: AbortSignal.timeout(15_000),
      redirect: "error",
    });
    const json = (await tokenRes.json()) as {
      status?: number;
      body?: { userid?: string; access_token?: string; refresh_token?: string; expires_in?: number };
    };
    const clearCookie = (res: NextResponse) => {
      res.cookies.delete(WITHINGS_STATE_COOKIE);
      return res;
    };

    if (json.status === 0 && json.body?.access_token) {
      await prisma.patientProfile.upsert({
        where: { userId: auth.user.id },
        update: {
          withingsUserId: String(json.body.userid || ""),
          withingsAccessToken: encryptSecret(json.body.access_token),
          withingsRefreshToken: encryptNullable(json.body.refresh_token),
          withingsTokenExpiry: new Date(Date.now() + (json.body.expires_in || 10800) * 1000),
        },
        create: {
          userId: auth.user.id,
          withingsUserId: String(json.body.userid || ""),
          withingsAccessToken: encryptSecret(json.body.access_token),
          withingsRefreshToken: encryptNullable(json.body.refresh_token),
          withingsTokenExpiry: new Date(Date.now() + (json.body.expires_in || 10800) * 1000),
        },
      });
      return clearCookie(NextResponse.redirect(`${appUrl}/conta/dados?withings=connected`));
    }
    return clearCookie(NextResponse.redirect(`${appUrl}/conta/dados?withings=error`));
  }

  if (!clientId) {
    return NextResponse.json({ configured: false, authUrl: null });
  }

  const nonce = randomBytes(24).toString("base64url");
  await getRedis().set(`oauth:withings:state:${nonce}`, auth.user.id, "EX", 600);

  const authUrl = new URL("https://account.withings.com/oauth2_user/authorize2");
  authUrl.searchParams.set("response_type", "code");
  authUrl.searchParams.set("client_id", clientId);
  authUrl.searchParams.set("scope", "user.metrics");
  authUrl.searchParams.set("redirect_uri", redirectUri);
  authUrl.searchParams.set("state", nonce);

  const res = NextResponse.json({ configured: true, authUrl: authUrl.toString() });
  res.cookies.set(WITHINGS_STATE_COOKIE, nonce, {
    httpOnly: true,
    sameSite: "lax",
    secure: appUrl.startsWith("https://"),
    path: "/api/integrations/withings",
    maxAge: 600,
  });
  return res;
}

export async function POST(req: NextRequest) {
  const ip = getClientIp(req);
  if (!(await rateLimit(`withings:wh:${ip}`, 30, 60))) {
    return NextResponse.json({ error: "Limite de requisições excedido" }, { status: 429 });
  }

  const rawBody = await req.text();
  if (!verifyWithingsWebhookSecret(req, rawBody)) {
    return NextResponse.json({ error: "Assinatura ou segredo inválido" }, { status: 401 });
  }

  const contentType = req.headers.get("content-type") || "";
  let userid = "";
  let startdate = "";
  let enddate = "";

  if (contentType.includes("application/x-www-form-urlencoded")) {
    const params = new URLSearchParams(rawBody);
    userid = String(params.get("userid") || "");
    startdate = String(params.get("startdate") || "");
    enddate = String(params.get("enddate") || "");
  } else {
    let body: Record<string, string> = {};
    try {
      body = JSON.parse(rawBody || "{}") as Record<string, string>;
    } catch {
      body = {};
    }
    userid = String(body.userid || "");
    startdate = String(body.startdate || "");
    enddate = String(body.enddate || "");
  }

  if (!userid) return NextResponse.json({ ok: true });
  const profile = await prisma.patientProfile.findFirst({
    where: { withingsUserId: userid, user: { deletedAt: null } },
  });
  if (!profile?.withingsAccessToken) return NextResponse.json({ ok: true });

  const accessToken = decryptSecret(profile.withingsAccessToken);
  const measureRes = await fetch("https://wbsapi.withings.net/measure", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${accessToken}`,
      "Content-Type": "application/x-www-form-urlencoded",
    },
    body: new URLSearchParams({
      action: "getmeas",
      ...(startdate ? { startdate } : {}),
      ...(enddate ? { enddate } : {}),
      category: "1",
    }),
    signal: AbortSignal.timeout(15_000),
    redirect: "error",
  });
  const data = (await measureRes.json()) as {
    status?: number;
    body?: { measuregrps?: Array<{ date: number; measures: Array<{ type: number; value: number; unit: number }> }> };
  };

  if (data.status === 0 && data.body?.measuregrps?.[0]) {
    const grp = data.body.measuregrps[0];
    const recordedAt = new Date(grp.date * 1000);
    const existing = await prisma.measurement.findFirst({
      where: { patientId: profile.userId, source: MeasurementSource.WITHINGS, recordedAt },
      select: { id: true },
    });
    if (!existing) {
      const read = (t: number) => {
        const m = grp.measures.find((x) => x.type === t);
        return m ? Math.round(m.value * Math.pow(10, m.unit) * 10) / 10 : null;
      };
      await prisma.measurement.create({
        data: {
          patientId: profile.userId,
          recordedAt,
          source: MeasurementSource.WITHINGS,
          deviceModel: "Withings Smart Scale",
          weightKg: read(1),
          bodyFatPct: read(6),
          fatMassKg: read(8),
          leanMassKg: read(5),
          skeletalMuscleKg: read(76),
          totalBodyWaterL: read(77),
          boneMassKg: read(88),
        },
      });
      await emitWebhookEvent("measurement.recorded", { patientId: profile.userId, source: "WITHINGS" });
    }
  }

  return NextResponse.json({ ok: true });
}
