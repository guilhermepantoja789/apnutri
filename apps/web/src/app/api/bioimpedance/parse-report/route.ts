import { NextRequest, NextResponse } from "next/server";
import { getAuthenticatedApiUser } from "@/lib/session";
import { isStaffRole } from "@/lib/admin-labels";
import { getAiConfigFromEnv, parseBiaReport } from "@apnutri/ai";
import { saveUpload } from "@/lib/uploads";

export async function POST(req: NextRequest) {
  const auth = await getAuthenticatedApiUser();
  if (!auth || !isStaffRole(auth.user.role)) {
    return NextResponse.json({ error: "Acesso restrito" }, { status: 403 });
  }

  const config = getAiConfigFromEnv();
  if (!config) {
    return NextResponse.json(
      { error: "IA não configurada. Configure AI_API_KEY (Gemini 3.8 Flash) no .env para extrair laudos PDF/foto." },
      { status: 400 },
    );
  }

  const formData = await req.formData();
  const file = formData.get("file");
  if (!(file instanceof File)) {
    return NextResponse.json({ error: "Envie um PDF ou imagem do laudo de bioimpedância." }, { status: 400 });
  }

  const reportFilePath = await saveUpload(file, "bia-reports");
  const buf = Buffer.from(await file.arrayBuffer());
  const mimeType = file.type || (file.name.endsWith(".pdf") ? "application/pdf" : "image/jpeg");

  const extracted = await parseBiaReport(config, {
    mimeType,
    base64Data: buf.toString("base64"),
  });

  return NextResponse.json({ record: extracted, reportFilePath });
}
