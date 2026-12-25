import { NextRequest, NextResponse } from "next/server";
import { getAuthenticatedApiUser } from "@/lib/session";
import { isStaffRole } from "@/lib/admin-labels";
import { saveUpload } from "@/lib/uploads";
import { FOOD_IMAGE_ALLOWED_EXTS } from "@/lib/food-images";
import { rateLimit } from "@/lib/rate-limit";

const MAX_VITRINE_IMAGE_BYTES = 8 * 1024 * 1024; // 8 MB

export async function POST(req: NextRequest) {
  const auth = await getAuthenticatedApiUser();
  if (!auth || !isStaffRole(auth.user.role)) {
    return NextResponse.json({ error: "Acesso restrito" }, { status: 403 });
  }

  if (!(await rateLimit(`vitrine:upload:${auth.user.id}`, 40, 60))) {
    return NextResponse.json({ error: "Muitos envios. Aguarde alguns segundos." }, { status: 429 });
  }

  const formData = await req.formData();
  const file = formData.get("file");
  if (!(file instanceof File)) {
    return NextResponse.json({ error: "Selecione uma imagem válida (PNG, JPG ou WebP)." }, { status: 400 });
  }

  try {
    const coverPath = await saveUpload(file, "vitrine", {
      allowedExts: FOOD_IMAGE_ALLOWED_EXTS,
      maxBytes: MAX_VITRINE_IMAGE_BYTES,
      resize: { width: 1200, height: 1200, fit: "inside", format: "webp", quality: 84 },
    });

    return NextResponse.json({ coverPath }, { status: 201 });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Erro ao processar a imagem da indicação." },
      { status: 400 },
    );
  }
}
