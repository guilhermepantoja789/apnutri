import { NextRequest, NextResponse } from "next/server";
import { encryptSecret, prisma } from "@apnutri/db";
import { getAuthenticatedApiUser } from "@/lib/session";
import { assertValidPushEndpoint } from "@/lib/push";
import { getClientIp, rateLimit } from "@/lib/rate-limit";

export async function POST(req: NextRequest) {
  const auth = await getAuthenticatedApiUser();
  if (!auth) return NextResponse.json({ error: "Não autenticado" }, { status: 401 });

  const ip = getClientIp(req);
  if (!(await rateLimit(`push:sub:${auth.user.id}:${ip}`, 20, 600))) {
    return NextResponse.json({ error: "Muitas tentativas" }, { status: 429 });
  }

  const body = (await req.json().catch(() => ({}))) as {
    endpoint?: string;
    keys?: { p256dh?: string; auth?: string };
  };
  const endpoint = String(body.endpoint || "").trim();
  const p256dh = String(body.keys?.p256dh || "").trim();
  const authKey = String(body.keys?.auth || "").trim();
  if (!endpoint || !p256dh || !authKey || endpoint.length > 2048 || p256dh.length > 512 || authKey.length > 256) {
    return NextResponse.json({ error: "Assinatura push inválida" }, { status: 400 });
  }

  try {
    await assertValidPushEndpoint(endpoint);
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Endpoint push não autorizado" },
      { status: 400 },
    );
  }

  const encP256dh = encryptSecret(p256dh);
  const encAuth = encryptSecret(authKey);

  await prisma.pushSubscription.upsert({
    where: { endpoint },
    update: { userId: auth.user.id, p256dh: encP256dh, auth: encAuth },
    create: { userId: auth.user.id, endpoint, p256dh: encP256dh, auth: encAuth },
  });
  return NextResponse.json({ ok: true });
}
