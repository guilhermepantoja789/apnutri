import { NextRequest, NextResponse } from "next/server";
import { getAuthenticatedApiUser } from "@/lib/session";
import { emitWebhookEvent } from "@/lib/webhooks";

export async function POST(req: NextRequest) {
  const auth = await getAuthenticatedApiUser();
  if (!auth || auth.user.role !== "ADMIN") {
    return NextResponse.json({ error: "Acesso restrito" }, { status: 403 });
  }
  const body = (await req.json().catch(() => ({}))) as { note?: string };
  await emitWebhookEvent("test.ping", {
    source: "apnutri-admin",
    note: body.note || "Teste de integração n8n / webhook",
  });
  return NextResponse.json({ ok: true, queued: true });
}
