import { NextResponse } from "next/server";
import { getSession } from "@/lib/session";
import { getAiConfigFromEnv, testAiConnection } from "@apnutri/ai";

export async function POST() {
  const session = await getSession();
  if (!session || (session.user as { role?: string }).role !== "ADMIN") {
    return NextResponse.json({ error: "Acesso restrito" }, { status: 403 });
  }

  const config = getAiConfigFromEnv();
  if (!config) {
    return NextResponse.json(
      { ok: false, error: "AI_API_KEY / GEMINI_API_KEY não configurada no .env" },
      { status: 400 },
    );
  }

  const result = await testAiConnection(config);
  return NextResponse.json(result, { status: result.ok ? 200 : 502 });
}
