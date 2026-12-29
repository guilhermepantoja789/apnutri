import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@apnutri/db";
import { getConfigFromEnv, sendText } from "@apnutri/whatsapp";
import { getAuthenticatedApiUser } from "@/lib/session";
import { isStaffRole } from "@/lib/admin-labels";
import { sendPushToUser } from "@/lib/push";
import {
  buildQuestionnairePortalPath,
  buildQuestionnaireShareMessage,
} from "@/lib/questionnaires";

export async function POST(req: NextRequest) {
  const auth = await getAuthenticatedApiUser();
  if (!auth) {
    return NextResponse.json({ error: "Não autenticado" }, { status: 401 });
  }
  if (!isStaffRole(auth.user.role)) {
    return NextResponse.json({ error: "Acesso restrito à equipe clínica" }, { status: 403 });
  }

  let body: Record<string, unknown>;
  try {
    body = (await req.json()) as Record<string, unknown>;
  } catch {
    return NextResponse.json({ error: "JSON inválido" }, { status: 400 });
  }

  const formId = typeof body.formId === "string" ? body.formId.trim() : "";
  const patientId = typeof body.patientId === "string" ? body.patientId.trim() : "";
  const sendWhatsapp = body.sendWhatsapp !== false;

  if (!formId || !patientId) {
    return NextResponse.json(
      { error: "Informe o formulário e o paciente para envio." },
      { status: 400 },
    );
  }

  const [form, patient] = await Promise.all([
    prisma.anamnesisForm.findUnique({
      where: { id: formId },
      select: { id: true, title: true, active: true },
    }),
    prisma.user.findUnique({
      where: { id: patientId },
      select: { id: true, name: true, phone: true, deletedAt: true },
    }),
  ]);

  if (!form) {
    return NextResponse.json({ error: "Questionário não encontrado." }, { status: 404 });
  }
  if (!patient || patient.deletedAt) {
    return NextResponse.json({ error: "Paciente não encontrado." }, { status: 404 });
  }

  const appUrl = (process.env.APP_URL || "http://localhost:3000").replace(/\/$/, "");
  const portalPath = buildQuestionnairePortalPath(form.id);
  const portalUrl = `${appUrl}${portalPath}`;
  const shareMessage = buildQuestionnaireShareMessage(form.title, portalUrl, patient.name);

  let whatsappSent = false;
  if (sendWhatsapp && patient.phone) {
    const wa = getConfigFromEnv();
    if (wa) {
      try {
        await sendText(wa, patient.phone, shareMessage);
        whatsappSent = true;
      } catch (err) {
        console.error("[questionnaires/send] falha ao enviar via WhatsApp:", err);
      }
    }
  }

  let pushSent = false;
  try {
    await sendPushToUser(
      patient.id,
      "Novo questionário pré-consulta",
      `Responda "${form.title}" no seu portal antes da consulta.`,
      portalPath,
    );
    pushSent = true;
  } catch {
    pushSent = false;
  }

  const digitsPhone = (patient.phone || "").replace(/\D/g, "");
  const whatsappWebUrl = digitsPhone
    ? `https://wa.me/${digitsPhone}?text=${encodeURIComponent(shareMessage)}`
    : null;

  return NextResponse.json({
    ok: true,
    portalPath,
    portalUrl,
    shareMessage,
    whatsappSent,
    pushSent,
    whatsappWebUrl,
  });
}
