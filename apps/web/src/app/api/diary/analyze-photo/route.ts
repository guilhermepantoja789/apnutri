import { NextRequest, NextResponse } from "next/server";
import { getAuthenticatedApiUser } from "@/lib/session";
import { isSecretaryRole } from "@/lib/rbac";
import { AI_MEAL_PLAN_REQUIRED_MESSAGE, hasAssignedMealPlan } from "@/lib/ai-access";
import { optimizeImageForAiVision, resolvePlateItemNutrition } from "@/lib/ai-food-evolution";
import {
  buildDailyLimitReachedMessage,
  getPlateAiQuotaStatus,
  releasePlateAiQuotaSlot,
  reservePlateAiQuotaSlot,
} from "@/lib/ai-plate-quota";
import { analyzePlatePhoto, getAiConfigFromEnv } from "@apnutri/ai";
import { Channel, FoodLogSource, prisma } from "@apnutri/db";
import { deleteUploadFile, saveUpload } from "@/lib/uploads";
import { rateLimit } from "@/lib/rate-limit";

const ALLOWED_PHOTO_EXT = new Set(["jpg", "jpeg", "png", "webp"]);

export async function GET() {
  const auth = await getAuthenticatedApiUser();
  if (!auth) return NextResponse.json({ error: "Não autenticado" }, { status: 401 });
  if (isSecretaryRole(auth.user.role)) {
    return NextResponse.json({ error: "Acesso restrito à equipe clínica" }, { status: 403 });
  }

  const quota = await getPlateAiQuotaStatus(auth.user.id);
  return NextResponse.json({ quota });
}

export async function POST(req: NextRequest) {
  const auth = await getAuthenticatedApiUser();
  if (!auth) return NextResponse.json({ error: "Não autenticado" }, { status: 401 });
  if (isSecretaryRole(auth.user.role)) {
    return NextResponse.json({ error: "Acesso restrito à equipe clínica" }, { status: 403 });
  }

  if (!(await rateLimit(`diary:photo:${auth.user.id}`, 15, 600))) {
    return NextResponse.json({ error: "Limite de análises atingido. Aguarde alguns minutos." }, { status: 429 });
  }

  if (!(await hasAssignedMealPlan(auth.user.id))) {
    return NextResponse.json({ error: AI_MEAL_PLAN_REQUIRED_MESSAGE }, { status: 403 });
  }

  const config = getAiConfigFromEnv();
  if (config) {
    // Pre-check daily quota BEFORE uploading/resizing image or calling Gemini (APN-18)
    const preQuota = await getPlateAiQuotaStatus(auth.user.id);
    if (preQuota.limit <= 0 || preQuota.used >= preQuota.limit) {
      return NextResponse.json(
        {
          error: buildDailyLimitReachedMessage(preQuota),
          code: "AI_DAILY_LIMIT_REACHED",
          quota: preQuota,
        },
        { status: 429 },
      );
    }
  }

  const formData = await req.formData();
  const file = formData.get("file");
  const mealName = String(formData.get("mealName") || "").trim().slice(0, 80);
  const description = String(formData.get("description") ?? formData.get("caption") ?? "")
    .trim()
    .slice(0, 500);
  const rawLoggedAt = String(formData.get("loggedAt") || "").trim();
  const parsedLoggedAt = rawLoggedAt ? new Date(rawLoggedAt) : null;
  const loggedAt =
    parsedLoggedAt && !Number.isNaN(parsedLoggedAt.getTime()) ? parsedLoggedAt : undefined;

  if (!(file instanceof File)) {
    return NextResponse.json({ error: "Envie uma foto da refeição." }, { status: 400 });
  }

  let photoPath: string;
  try {
    photoPath = await saveUpload(file, "meals", {
      allowedExts: ALLOWED_PHOTO_EXT,
      resize: { width: 1200, height: 1200, fit: "inside", format: "webp", quality: 82 },
    });
  } catch (err) {
    return NextResponse.json({ error: err instanceof Error ? err.message : "Imagem inválida" }, { status: 400 });
  }

  if (!config) {
    const entry = await prisma.foodLogEntry.create({
      data: {
        patientId: auth.user.id,
        ...(loggedAt ? { loggedAt } : {}),
        mealName: mealName || "Refeição (foto)",
        customLabel: description || "Foto registrada (aguardando estimativa)",
        grams: 0,
        photoPath,
        source: FoodLogSource.AI_PHOTO,
        confirmed: false,
        notes: description || null,
      },
    });
    return NextResponse.json({
      aiEnabled: false,
      descriptionUsed: Boolean(description),
      photoPath,
      entries: [entry],
      message: "Foto salva no diário. Configure AI_API_KEY para estimativa automática de macros.",
    });
  }

  const reservation = await reservePlateAiQuotaSlot({
    userId: auth.user.id,
    channel: Channel.WEB,
    model: config.model,
  });

  if (!reservation.allowed) {
    await deleteUploadFile(photoPath, "meals").catch(() => null);
    return NextResponse.json(
      {
        error: buildDailyLimitReachedMessage(reservation.quota),
        code: "AI_DAILY_LIMIT_REACHED",
        quota: reservation.quota,
      },
      { status: 429 },
    );
  }

  // Strip EXIF/GPS metadata and resize <=1024px BEFORE sending to external AI provider (LGPD + Gemini cost efficiency)
  let analysis;
  try {
    const rawBuf = Buffer.from(await file.arrayBuffer());
    const strippedBuf = await optimizeImageForAiVision(rawBuf);
    analysis = await analyzePlatePhoto(
      config,
      { mimeType: "image/jpeg", base64Data: strippedBuf.toString("base64") },
      description || undefined,
    );
  } catch (err) {
    // Release reserved slot so upstream AI provider failures do not consume the patient's daily quota
    await releasePlateAiQuotaSlot(reservation.reservationId);
    await deleteUploadFile(photoPath, "meals").catch(() => null);
    return NextResponse.json(
      {
        error:
          err instanceof Error
            ? `Não foi possível concluir a análise por IA agora: ${err.message}`
            : "Não foi possível concluir a análise por IA agora.",
      },
      { status: 502 },
    );
  }

  const created = [];
  let totalKcal = 0;
  let aiEstimatedCount = 0;

  for (const item of analysis.items) {
    const resolved = await resolvePlateItemNutrition(item);
    totalKcal += resolved.energyKcal;
    if (
      resolved.resolution === "AI_ESTIMATED_NEW" ||
      resolved.resolution === "AI_ESTIMATED_EPHEMERAL" ||
      resolved.resolution === "CATALOG_AI_EVOLUTIONARY"
    ) {
      aiEstimatedCount++;
    }

    const entry = await prisma.foodLogEntry.create({
      data: {
        patientId: auth.user.id,
        ...(loggedAt ? { loggedAt } : {}),
        mealName: mealName || analysis.mealGuess || "Refeição",
        foodId: resolved.foodId,
        customLabel: resolved.customLabel,
        quantity: 1,
        grams: resolved.grams,
        energyKcal: resolved.energyKcal,
        proteinG: resolved.proteinG,
        carbsG: resolved.carbsG,
        fatG: resolved.fatG,
        fiberG: resolved.fiberG,
        photoPath,
        source: FoodLogSource.AI_PHOTO,
        confirmed: false,
        notes: resolved.notes,
      },
      include: { food: true },
    });
    created.push(entry);
  }

  return NextResponse.json({
    aiEnabled: true,
    descriptionUsed: Boolean(description),
    photoPath,
    summaryNote: analysis.summaryNote,
    totalKcal: Math.round(totalKcal),
    aiEstimatedCount,
    quota: reservation.quota,
    entries: created,
  });
}
