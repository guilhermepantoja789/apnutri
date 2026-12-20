import { NextRequest, NextResponse } from "next/server";
import { getAuthenticatedApiUser } from "@/lib/session";
import { isStaffRole } from "@/lib/admin-labels";
import { prisma } from "@apnutri/db";
import { deleteUploadFile, saveUpload } from "@/lib/uploads";
import { FOOD_IMAGE_ALLOWED_EXTS, MAX_FOOD_IMAGE_BYTES } from "@/lib/food-images";

export async function POST(req: NextRequest, context: { params: Promise<{ id: string }> }) {
  const auth = await getAuthenticatedApiUser();
  if (!auth || !isStaffRole(auth.user.role)) {
    return NextResponse.json({ error: "Acesso restrito" }, { status: 403 });
  }

  const { id } = await context.params;
  const existing = await prisma.food.findUnique({ where: { id } });
  if (!existing) return NextResponse.json({ error: "Alimento não encontrado" }, { status: 404 });

  const formData = await req.formData();
  const file = formData.get("file");
  if (!(file instanceof File)) {
    return NextResponse.json({ error: "Selecione uma imagem válida (PNG, JPG ou WebP)." }, { status: 400 });
  }

  try {
    const newPath = await saveUpload(file, "foods", {
      allowedExts: FOOD_IMAGE_ALLOWED_EXTS,
      maxBytes: MAX_FOOD_IMAGE_BYTES,
      resize: { width: 400, height: 400, fit: "cover", format: "webp", quality: 82 },
    });

    const food = await prisma.food.update({
      where: { id },
      data: { imagePath: newPath, imageSource: "UPLOAD" },
      include: {
        measures: { orderBy: [{ isDefault: "desc" }, { grams: "asc" }] },
        aliases: { orderBy: { term: "asc" } },
        substitutionGroup: true,
      },
    });

    if (existing.imagePath && existing.imagePath !== newPath) {
      await deleteUploadFile(existing.imagePath, "foods");
    }

    return NextResponse.json({ food, imagePath: newPath });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Erro ao processar imagem." },
      { status: 400 },
    );
  }
}

export async function DELETE(_req: NextRequest, context: { params: Promise<{ id: string }> }) {
  const auth = await getAuthenticatedApiUser();
  if (!auth || !isStaffRole(auth.user.role)) {
    return NextResponse.json({ error: "Acesso restrito" }, { status: 403 });
  }

  const { id } = await context.params;
  const existing = await prisma.food.findUnique({ where: { id } });
  if (!existing) return NextResponse.json({ error: "Alimento não encontrado" }, { status: 404 });

  const food = await prisma.food.update({
    where: { id },
    data: { imagePath: null, imageSource: null },
    include: {
      measures: { orderBy: [{ isDefault: "desc" }, { grams: "asc" }] },
      aliases: { orderBy: { term: "asc" } },
      substitutionGroup: true,
    },
  });

  await deleteUploadFile(existing.imagePath, "foods");
  return NextResponse.json({ food });
}
