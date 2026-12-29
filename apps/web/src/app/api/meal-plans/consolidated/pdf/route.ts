import { createReadStream } from "fs";
import { Readable } from "stream";
import { NextRequest, NextResponse } from "next/server";
import { getAuthenticatedApiUser } from "@/lib/session";
import { isSecretaryRole, isStaffRole } from "@/lib/admin-labels";
import { prisma } from "@apnutri/db";
import { getSettings } from "@/lib/settings";
import { getOrRenderConsolidatedMealPlanPdf, getOrRenderMealPlanPdf } from "@/lib/pdf-cache";
import { computePlanVariantWeights, getActiveMealPlans } from "@/lib/meal-plans";
import { rateLimit } from "@/lib/rate-limit";
import type { PdfMealPlanRecipe } from "@/lib/meal-plan-pdf";

function extractRecipes(recipesJson: unknown): PdfMealPlanRecipe[] {
  const raw = (recipesJson as { recipes?: unknown[] } | null)?.recipes;
  return Array.isArray(raw) ? (raw as PdfMealPlanRecipe[]) : [];
}

/**
 * Generates a consolidated PDF containing all active meal plan variations of a patient
 * along with the weighted 7-day shopping list.
 * - Patients may only fetch their own consolidated PDF.
 * - Staff (ADMIN / NUTRITIONIST) may pass `?patientId=...`.
 */
export async function GET(req: NextRequest) {
  const auth = await getAuthenticatedApiUser();
  if (!auth) return NextResponse.json({ error: "Não autenticado" }, { status: 401 });
  if (isSecretaryRole(auth.user.role)) {
    return NextResponse.json({ error: "Acesso restrito à equipe clínica" }, { status: 403 });
  }

  if (!(await rateLimit(`pdf:${auth.user.id}`, 20, 60))) {
    return NextResponse.json({ error: "Muitas gerações de PDF. Aguarde alguns segundos." }, { status: 429 });
  }

  const isStaff = isStaffRole(auth.user.role);
  const requestedPatientId = req.nextUrl.searchParams.get("patientId")?.trim();
  const targetPatientId = requestedPatientId || auth.user.id;

  if (!isStaff && targetPatientId !== auth.user.id) {
    return NextResponse.json({ error: "Sem permissão" }, { status: 403 });
  }

  const [patient, activePlans, settings] = await Promise.all([
    prisma.user.findUnique({ where: { id: targetPatientId }, select: { id: true, name: true } }),
    getActiveMealPlans(targetPatientId),
    getSettings(),
  ]);

  if (!patient) {
    return NextResponse.json({ error: "Paciente não encontrado" }, { status: 404 });
  }

  if (activePlans.length === 0) {
    return NextResponse.json({ error: "Nenhum plano alimentar ativo encontrado" }, { status: 404 });
  }

  const forceDownload = req.nextUrl.searchParams.get("download") === "1";
  const disposition = forceDownload ? "attachment" : "inline";

  if (activePlans.length === 1) {
    const plan = activePlans[0];
    const cachedPdf = await getOrRenderMealPlanPdf(plan.id, {
      clinicName: settings.branding.clinicName,
      tagline: settings.branding.tagline,
      primaryColor: settings.branding.primaryColor,
      accentColor: settings.branding.accentColor,
      patientName: patient.name,
      title: plan.title,
      variantLabel: plan.variantLabel,
      weekdays: plan.weekdays,
      notes: plan.notes,
      createdAt: plan.updatedAt,
      waterMl: plan.waterMl,
      targetKcal: plan.targetKcal,
      targetProteinG: plan.targetProteinG,
      targetCarbsG: plan.targetCarbsG,
      targetFatG: plan.targetFatG,
      recipes: extractRecipes(plan.recipesJson),
      meals: plan.meals,
    });
    const safeSlug = plan.title.toLowerCase().replace(/[^a-z0-9]+/g, "-").slice(0, 40) || "plano";
    const stream = Readable.toWeb(createReadStream(cachedPdf.filePath)) as unknown as ReadableStream<Uint8Array>;
    return new NextResponse(stream, {
      status: 200,
      headers: {
        "Content-Type": "application/pdf",
        "Content-Disposition": `${disposition}; filename="${safeSlug}.pdf"`,
        "Content-Length": String(cachedPdf.size),
        "X-Content-Type-Options": "nosniff",
        "Cache-Control": "private, no-store",
        ETag: cachedPdf.etag,
        "X-Pdf-Cache": cachedPdf.fromCache ? "HIT" : "MISS",
      },
    });
  }

  const weights = computePlanVariantWeights(activePlans);
  const latestUpdatedAt = activePlans.reduce(
    (acc, p) => (p.updatedAt > acc ? p.updatedAt : acc),
    activePlans[0].updatedAt,
  );

  const cachedPdf = await getOrRenderConsolidatedMealPlanPdf(targetPatientId, {
    clinicName: settings.branding.clinicName,
    tagline: settings.branding.tagline,
    primaryColor: settings.branding.primaryColor,
    accentColor: settings.branding.accentColor,
    patientName: patient.name,
    createdAt: latestUpdatedAt,
    variants: weights.map((w) => ({
      id: w.plan.id,
      title: w.plan.title,
      variantLabel: w.plan.variantLabel,
      weekdays: w.plan.weekdays,
      days: w.days,
      notes: w.plan.notes,
      waterMl: w.plan.waterMl,
      targetKcal: w.plan.targetKcal,
      targetProteinG: w.plan.targetProteinG,
      targetCarbsG: w.plan.targetCarbsG,
      targetFatG: w.plan.targetFatG,
      recipes: extractRecipes(w.plan.recipesJson),
      meals: w.plan.meals,
    })),
  });

  const safeSlug = patient.name.toLowerCase().replace(/[^a-z0-9]+/g, "-").slice(0, 32) || "paciente";
  const stream = Readable.toWeb(createReadStream(cachedPdf.filePath)) as unknown as ReadableStream<Uint8Array>;
  return new NextResponse(stream, {
    status: 200,
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `${disposition}; filename="planejamento-${safeSlug}.pdf"`,
      "Content-Length": String(cachedPdf.size),
      "X-Content-Type-Options": "nosniff",
      "Cache-Control": "private, no-store",
      ETag: cachedPdf.etag,
      "X-Pdf-Cache": cachedPdf.fromCache ? "HIT" : "MISS",
    },
  });
}
