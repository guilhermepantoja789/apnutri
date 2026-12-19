import { NextRequest, NextResponse } from "next/server";
import { getSession } from "@/lib/session";
import { analyzePlatePhoto, getAiConfigFromEnv } from "@apnutri/ai";
import { FoodLogSource, prisma, searchFoods } from "@apnutri/db";
import { nutrientsForGrams } from "@apnutri/nutrition";
import { saveUpload } from "@/lib/uploads";

export async function POST(req: NextRequest) {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "Não autenticado" }, { status: 401 });

  const formData = await req.formData();
  const file = formData.get("file");
  const mealName = String(formData.get("mealName") || "");
  const caption = String(formData.get("caption") || "");

  if (!(file instanceof File)) {
    return NextResponse.json({ error: "Envie uma foto da refeição." }, { status: 400 });
  }

  const photoPath = await saveUpload(file, "meals");
  const config = getAiConfigFromEnv();
  if (!config) {
    // Still save photo in diary even if AI key is not set yet
    const entry = await prisma.foodLogEntry.create({
      data: {
        patientId: session.user.id,
        mealName: mealName || "Refeição (foto)",
        customLabel: caption || "Foto registrada (aguardando estimativa)",
        grams: 0,
        photoPath,
        source: FoodLogSource.AI_PHOTO,
        confirmed: false,
      },
    });
    return NextResponse.json({
      aiEnabled: false,
      photoPath,
      entries: [entry],
      message: "Foto salva no diário. Configure AI_API_KEY para estimativa automática de macros.",
    });
  }

  const buf = Buffer.from(await file.arrayBuffer());
  const analysis = await analyzePlatePhoto(
    config,
    { mimeType: file.type || "image/jpeg", base64Data: buf.toString("base64") },
    caption || undefined,
  );

  const created = [];
  for (const item of analysis.items) {
    const matches = await searchFoods({ query: item.searchTerm || item.name, limit: 1 });
    const food = matches[0];
    const calc = food ? nutrientsForGrams(food, item.estimatedGrams) : null;
    const entry = await prisma.foodLogEntry.create({
      data: {
        patientId: session.user.id,
        mealName: mealName || analysis.mealGuess || "Refeição",
        foodId: food?.id || null,
        customLabel: food ? null : item.name,
        quantity: 1,
        grams: item.estimatedGrams,
        energyKcal: calc?.energyKcal ?? 0,
        proteinG: calc?.proteinG ?? 0,
        carbsG: calc?.carbsG ?? 0,
        fatG: calc?.fatG ?? 0,
        fiberG: calc?.fiberG ?? 0,
        photoPath,
        source: FoodLogSource.AI_PHOTO,
        confirmed: false,
        notes: item.notes || `Estimativa IA (${item.confidence})`,
      },
      include: { food: true },
    });
    created.push(entry);
  }

  return NextResponse.json({
    aiEnabled: true,
    photoPath,
    summaryNote: analysis.summaryNote,
    entries: created,
  });
}
