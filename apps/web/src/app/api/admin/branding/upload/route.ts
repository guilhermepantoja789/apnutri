import { NextResponse } from "next/server";
import { getAuthenticatedApiUser } from "@/lib/session";
import { saveUpload } from "@/lib/uploads";

const ALLOWED_MIME = new Set(["image/png", "image/jpeg", "image/jpg", "image/webp"]);
const MAX_BYTES = 5 * 1024 * 1024;

export async function POST(req: Request) {
  const auth = await getAuthenticatedApiUser();
  if (!auth) {
    return NextResponse.json({ error: "Não autenticado." }, { status: 401 });
  }
  if (auth.user.role !== "ADMIN") {
    return NextResponse.json({ error: "Acesso restrito." }, { status: 403 });
  }

  try {
    const formData = await req.formData();
    const file = formData.get("file");
    if (!(file instanceof File) || file.size === 0) {
      return NextResponse.json({ error: "Selecione uma imagem PNG, JPG ou WebP." }, { status: 400 });
    }
    if (file.size > MAX_BYTES) {
      return NextResponse.json({ error: "A imagem deve ter no máximo 5 MB." }, { status: 400 });
    }
    if (file.type && !ALLOWED_MIME.has(file.type.toLowerCase())) {
      return NextResponse.json({ error: "Formato não suportado. Use PNG, JPG ou WebP." }, { status: 400 });
    }

    const url = await saveUpload(file, "branding");
    return NextResponse.json({ ok: true, url });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Erro ao enviar a imagem.";
    return NextResponse.json({ error: message }, { status: 400 });
  }
}
