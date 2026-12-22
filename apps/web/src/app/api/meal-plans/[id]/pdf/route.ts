import { createReadStream } from "fs";
import { Readable } from "stream";
import { NextRequest, NextResponse } from "next/server";
import { getAuthenticatedApiUser } from "@/lib/session";
import { isStaffRole } from "@/lib/admin-labels";
import { prisma } from "@apnutri/db";
import { getSettings } from "@/lib/settings";
import { getOrRenderMealPlanPdf } from "@/lib/pdf-cache";
import { rateLimit } from "@/lib/rate-limit";

export async function GET(req: NextRequest, context: { params: Promise<{ id: string }> }) {
  const auth = await getAuthenticatedApiUser();
  if (!auth) return NextResponse.json({ error: "Não autenticado" }, { status: 401 });

  if (!(await rateLimit(`pdf:${auth.user.id}`, 20, 60))) {
    return NextResponse.json({ error: "Muitas gerações de PDF. Aguarde alguns segundos." }, { status: 429 });
  }

  const { id } = await context.params;
  const plan = await prisma.mealPlan.findUnique({
    where: { id },
    include: {
      patient: { select: { id: true, name: true } },
      meals: {
        orderBy: { sortOrder: "asc" },
        include: {
          items: {
            orderBy: { sortOrder: "asc" },
            include: {
              food: {
                select: {
                  id: true,
                  name: true,
                  category: true,
                  energyKcal: true,
                  proteinG: true,
                  carbsG: true,
                  fatG: true,
                  fiberG: true,
                },
              },
              measure: { select: { label: true } },
              substitutions: {
                include: {
                  food: { select: { name: true } },
                  measure: { select: { label: true } },
                },
              },
            },
          },
        },
      },
    },
  });
  if (!plan) return NextResponse.json({ error: "Plano não encontrado" }, { status: 404 });

  const isStaff = isStaffRole(auth.user.role);
  if (!isStaff && (plan.patientId !== auth.user.id || !plan.publishedAt)) {
    return NextResponse.json({ error: "Sem permissão" }, { status: 403 });
  }

  const settings = await getSettings();
  const recipes = Array.isArray((plan.recipesJson as { recipes?: unknown[] } | null)?.recipes)
    ? ((plan.recipesJson as { recipes: Array<{ title: string; prepTimeMin: number; ingredients: string[]; steps: string[]; tip?: string }> }).recipes)
    : [];

  const cachedPdf = await getOrRenderMealPlanPdf(plan.id, {
    clinicName: settings.branding.clinicName,
    tagline: settings.branding.tagline,
    primaryColor: settings.branding.primaryColor,
    accentColor: settings.branding.accentColor,
    patientName: plan.patient?.name || "Template",
    title: plan.title,
    notes: plan.notes,
    createdAt: plan.updatedAt,
    waterMl: plan.waterMl,
    targetKcal: plan.targetKcal,
    targetProteinG: plan.targetProteinG,
    targetCarbsG: plan.targetCarbsG,
    targetFatG: plan.targetFatG,
    recipes,
    meals: plan.meals,
  });

  const safeSlug = plan.title.toLowerCase().replace(/[^a-z0-9]+/g, "-").slice(0, 40) || "plano";
  const forceDownload = req.nextUrl.searchParams.get("download") === "1";
  const disposition = forceDownload ? "attachment" : "inline";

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
