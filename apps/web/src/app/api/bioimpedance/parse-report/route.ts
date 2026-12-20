import { NextRequest, NextResponse } from "next/server";
import { getAuthenticatedApiUser } from "@/lib/session";
import { isStaffRole } from "@/lib/admin-labels";
import { getAiConfigFromEnv, parseBiaReport } from "@apnutri/ai";
import { saveUpload } from "@/lib/uploads";
import { rateLimit } from "@/lib/rate-limit";

const ALLOWED_BIA_EXT = new Set(["pdf", "png", "jpg", "jpeg", "webp"]);

export async function POST(req: NextRequest) {
  const auth = await getAuthenticatedApiUser();
  if (!auth || !isStaffRole(auth.user.role)) {
    return NextResponse.json({ error: "Acesso restrito" }, { status: 403 });
  }
  if (!(await rateLimit(`bia:report:${auth.user.id}`, 20, 600))) {
    return NextResponse.json({ error: "Limite de extrações atingido. Aguarde alguns minutos." }, { status: 429 });
  }

  const config = getAiConfigFromEnv();
  if (!config) {
    return NextResponse.json(
      { error: "IA não configurada. Configure Ollama local ou AI_API_KEY no .env para extrair laudos PDF/foto." },
      { status: 400 },
    );
  }

  const formData = await req.formData();
  const file = formData.get("file");
  if (!(file instanceof File)) {
    return NextResponse.json({ error: "Envie um PDF ou imagem do laudo de bioimpedância." }, { status: 400 });
  }

  try {
    const reportFilePath = await saveUpload(file, "bia-reports", { allowedExts: ALLOWED_BIA_EXT });
    const buf = Buffer.from(await file.arrayBuffer());
    const mimeType = file.type || (file.name.toLowerCase().endsWith(".pdf") ? "application/pdf" : "image/jpeg");

    const extracted = await parseBiaReport(config, {
      mimeType,
      base64Data: buf.toString("base64"),
    });

    return NextResponse.json({ record: extracted, reportFilePath });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Erro ao processar laudo de bioimpedância." },
      { status: 400 },
    );
  }
}
