import { NextRequest, NextResponse } from "next/server";
import { getAuthenticatedApiUser } from "@/lib/session";
import { isStaffRole } from "@/lib/admin-labels";
import { prisma } from "@apnutri/db";
import { getSettings } from "@/lib/settings";
import { renderMealPlanPdfBuffer } from "@/lib/meal-plan-pdf";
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
              food: true,
              measure: true,
              substitutions: { include: { food: true, measure: true } },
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

  const pdfBuffer = await renderMealPlanPdfBuffer({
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
  return new NextResponse(new Uint8Array(pdfBuffer), {
    status: 200,
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `${disposition}; filename="${safeSlug}.pdf"`,
      "X-Content-Type-Options": "nosniff",
      "Cache-Control": "private, no-store",
    },
  });
}
