import { NextRequest, NextResponse } from "next/server";
import { getSession } from "@/lib/session";
import { MeasurementSource, prisma } from "@apnutri/db";
import { emitWebhookEvent } from "@/lib/webhooks";

/**
 * GET: Returns Withings OAuth connect URL (when WITHINGS_CLIENT_ID is set) or handles OAuth callback (?code=&state=).
 * POST: Receives Withings webhook notification when a connected patient steps on a Withings scale.
 */
export async function GET(req: NextRequest) {
  const url = req.nextUrl;
  const code = url.searchParams.get("code");
  const state = url.searchParams.get("state");

  const clientId = process.env.WITHINGS_CLIENT_ID;
  const clientSecret = process.env.WITHINGS_CLIENT_SECRET;
  const appUrl = (process.env.APP_URL || "http://localhost:3000").replace(/\/$/, "");
  const redirectUri = `${appUrl}/api/integrations/withings`;

  if (code && state) {
    if (!clientId || !clientSecret) return NextResponse.redirect(`${appUrl}/conta/dados?withings=unconfigured`);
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
    });
    const json = (await tokenRes.json()) as {
      status?: number;
      body?: { userid?: string; access_token?: string; refresh_token?: string; expires_in?: number };
    };
    if (json.status === 0 && json.body?.access_token) {
      await prisma.patientProfile.upsert({
        where: { userId: state },
        update: {
          withingsUserId: String(json.body.userid || ""),
          withingsAccessToken: json.body.access_token,
          withingsRefreshToken: json.body.refresh_token || null,
          withingsTokenExpiry: new Date(Date.now() + (json.body.expires_in || 10800) * 1000),
        },
        create: {
          userId: state,
          withingsUserId: String(json.body.userid || ""),
          withingsAccessToken: json.body.access_token,
          withingsRefreshToken: json.body.refresh_token || null,
          withingsTokenExpiry: new Date(Date.now() + (json.body.expires_in || 10800) * 1000),
        },
      });
      return NextResponse.redirect(`${appUrl}/conta/dados?withings=connected`);
    }
    return NextResponse.redirect(`${appUrl}/conta/dados?withings=error`);
  }

  const session = await getSession();
  if (!session) return NextResponse.json({ error: "Não autenticado" }, { status: 401 });
  if (!clientId) {
    return NextResponse.json({ configured: false, authUrl: null });
  }

  const authUrl = new URL("https://account.withings.com/oauth2_user/authorize2");
  authUrl.searchParams.set("response_type", "code");
  authUrl.searchParams.set("client_id", clientId);
  authUrl.searchParams.set("scope", "user.metrics");
  authUrl.searchParams.set("redirect_uri", redirectUri);
  authUrl.searchParams.set("state", session.user.id);

  return NextResponse.json({ configured: true, authUrl: authUrl.toString() });
}

export async function POST(req: NextRequest) {
  const contentType = req.headers.get("content-type") || "";
  let userid = "";
  let startdate = "";
  let enddate = "";

  if (contentType.includes("application/x-www-form-urlencoded")) {
    const form = await req.formData();
    userid = String(form.get("userid") || "");
    startdate = String(form.get("startdate") || "");
    enddate = String(form.get("enddate") || "");
  } else {
    const body = (await req.json().catch(() => ({}))) as Record<string, string>;
    userid = String(body.userid || "");
    startdate = String(body.startdate || "");
    enddate = String(body.enddate || "");
  }

  if (!userid) return NextResponse.json({ ok: true });
  const profile = await prisma.patientProfile.findFirst({ where: { withingsUserId: userid } });
  if (!profile?.withingsAccessToken) return NextResponse.json({ ok: true });

  const measureRes = await fetch("https://wbsapi.withings.net/measure", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${profile.withingsAccessToken}`,
      "Content-Type": "application/x-www-form-urlencoded",
    },
    body: new URLSearchParams({
      action: "getmeas",
      ...(startdate ? { startdate } : {}),
      ...(enddate ? { enddate } : {}),
      category: "1",
    }),
  });
  const data = (await measureRes.json()) as {
    status?: number;
    body?: { measuregrps?: Array<{ date: number; measures: Array<{ type: number; value: number; unit: number }> }> };
  };

  if (data.status === 0 && data.body?.measuregrps?.[0]) {
    const grp = data.body.measuregrps[0];
    const read = (t: number) => {
      const m = grp.measures.find((x) => x.type === t);
      return m ? Math.round(m.value * Math.pow(10, m.unit) * 10) / 10 : null;
    };
    await prisma.measurement.create({
      data: {
        patientId: profile.userId,
        recordedAt: new Date(grp.date * 1000),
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

  return NextResponse.json({ ok: true });
}
