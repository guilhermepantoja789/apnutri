import { NextRequest, NextResponse } from "next/server";
import { getSession } from "@/lib/session";
import { emitWebhookEvent } from "@/lib/webhooks";

export async function POST(req: NextRequest) {
  const session = await getSession();
  if (!session || (session.user as { role?: string }).role !== "ADMIN") {
    return NextResponse.json({ error: "Acesso restrito" }, { status: 403 });
  }
  const body = (await req.json().catch(() => ({}))) as { note?: string };
  await emitWebhookEvent("test.ping", {
    source: "apnutri-admin",
    note: body.note || "Teste de integração n8n / webhook",
  });
  return NextResponse.json({ ok: true, queued: true });
}
