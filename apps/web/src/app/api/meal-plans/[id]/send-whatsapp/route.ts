import { NextRequest, NextResponse } from "next/server";
import { getAuthenticatedApiUser } from "@/lib/session";
import { isStaffRole } from "@/lib/admin-labels";
import { prisma, signFileAccessToken } from "@apnutri/db";
import { getSettings } from "@/lib/settings";
import { renderMealPlanPdfBuffer } from "@/lib/meal-plan-pdf";
import { saveBufferUpload } from "@/lib/uploads";
import {
  getConfigFromEnv,
  sendDocumentByLink,
  sendDocumentByMediaId,
  sendText,
  uploadMetaMedia,
} from "@apnutri/whatsapp";
import { sendPushToUser } from "@/lib/push";
import { emitWebhookEvent } from "@/lib/webhooks";
import { invalidatePatientPlanSnapshotCache } from "@/lib/cache";
import { invalidateConsolidatedMealPlanPdfCache, invalidateMealPlanPdfCache } from "@/lib/pdf-cache";

export async function POST(_req: NextRequest, context: { params: Promise<{ id: string }> }) {
  const auth = await getAuthenticatedApiUser();
  if (!auth || !isStaffRole(auth.user.role)) {
    return NextResponse.json({ error: "Acesso restrito" }, { status: 403 });
  }

  const { id } = await context.params;
  const plan = await prisma.mealPlan.findUnique({
    where: { id },
    include: {
      patient: true,
      meals: {
        orderBy: { sortOrder: "asc" },
        include: {
          items: {
            orderBy: { sortOrder: "asc" },
            include: {
              food: true,
              substitutionGroup: {
                include: {
                  foods: {
                    where: { active: true, verified: true },
                    orderBy: [{ priority: "desc" }, { name: "asc" }],
                    take: 8,
                    include: {
                      measures: { orderBy: [{ isDefault: "desc" }, { grams: "asc" }] },
                    },
                  },
                },
              },
              measure: true,
              substitutions: { include: { food: true, measure: true } },
            },
          },
        },
      },
    },
  });
  if (!plan || !plan.patient) {
    return NextResponse.json({ error: "Plano ou paciente não encontrado" }, { status: 404 });
  }

  const settings = await getSettings();
  const pdfBuffer = await renderMealPlanPdfBuffer({
    clinicName: settings.branding.clinicName,
    tagline: settings.branding.tagline,
    primaryColor: settings.branding.primaryColor,
    accentColor: settings.branding.accentColor,
    patientName: plan.patient.name,
    title: plan.title,
    variantLabel: plan.variantLabel,
    weekdays: plan.weekdays,
    notes: plan.notes,
    createdAt: new Date(),
    waterMl: plan.waterMl,
    targetKcal: plan.targetKcal,
    targetProteinG: plan.targetProteinG,
    targetCarbsG: plan.targetCarbsG,
    targetFatG: plan.targetFatG,
    meals: plan.meals,
  });

  const filePath = await saveBufferUpload(pdfBuffer, "pdf", "plans");
  await prisma.mealPlan.update({
    where: { id },
    data: {
      filePath,
      isActive: !plan.isTemplate && Boolean(plan.patientId),
      publishedAt: plan.publishedAt || new Date(),
      sentWhatsappAt: new Date(),
    },
  });

  void invalidateMealPlanPdfCache(id);
  void invalidateConsolidatedMealPlanPdfCache(plan.patientId);
  void invalidatePatientPlanSnapshotCache(plan.patientId);

  let whatsappSent = false;
  const wa = getConfigFromEnv();
  const appUrl = (process.env.APP_URL || "http://localhost:3000").replace(/\/$/, "");
  if (wa && plan.patient.phone) {
    const filename = `${plan.title.slice(0, 40)}.pdf`;
    const caption = `Seu novo plano alimentar "${plan.title}" está disponível também no app (${appUrl}/conta/plano).`;
    try {
      if ((wa.provider || "meta") === "meta") {
        // Upload directly to Meta Media API so clinical PDFs are NEVER publicly exposed
        const mediaId = await uploadMetaMedia(wa, pdfBuffer, "application/pdf", filename);
        await sendDocumentByMediaId(wa, plan.patient.phone, mediaId, filename, caption);
      } else {
        // Short-lived signed URL (5 min) for Evolution/WAHA
        const relativePath = filePath.replace(/^\/api\/files\//, "");
        const token = signFileAccessToken(relativePath, 300);
        await sendDocumentByLink(wa, plan.patient.phone, `${appUrl}${filePath}?token=${encodeURIComponent(token)}`, filename, caption);
      }
      whatsappSent = true;
    } catch (err) {
      console.error("[send-whatsapp] falha ao enviar PDF do plano, tentando texto:", err);
      await sendText(
        wa,
        plan.patient.phone,
        `Seu plano alimentar "${plan.title}" foi publicado! Acesse no app: ${appUrl}/conta/plano`,
      ).catch((textErr) => {
        console.error("[send-whatsapp] falha ao enviar texto de fallback:", textErr);
      });
    }
  }

  await sendPushToUser(
    plan.patient.id,
    "Novo plano alimentar",
    `"${plan.title}" já está disponível com lista de substituições e compras.`,
    "/conta/plano",
  );
  await emitWebhookEvent("mealplan.published", {
    mealPlanId: plan.id,
    patientId: plan.patient.id,
    title: plan.title,
    filePath,
  });

  return NextResponse.json({ ok: true, filePath, whatsappSent });
}
