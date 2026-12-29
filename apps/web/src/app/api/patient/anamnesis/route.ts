import { NextRequest, NextResponse } from "next/server";
import { Prisma, prisma } from "@apnutri/db";
import { getAuthenticatedApiUser } from "@/lib/session";
import { isSecretaryRole } from "@/lib/rbac";
import { revalidatePath } from "next/cache";
import {
  buildPatientSafeResponseSummary,
  computeAnamnesisScoreSummary,
  normalizeFormQuestions,
} from "@/lib/questionnaires";

export async function POST(req: NextRequest) {
  const auth = await getAuthenticatedApiUser();
  if (!auth) {
    return NextResponse.json({ error: "Não autenticado" }, { status: 401 });
  }
  if (isSecretaryRole(auth.user.role)) {
    return NextResponse.json({ error: "Acesso restrito à equipe clínica" }, { status: 403 });
  }

  let body: Record<string, unknown>;
  try {
    body = (await req.json()) as Record<string, unknown>;
  } catch {
    return NextResponse.json({ error: "JSON inválido" }, { status: 400 });
  }

  const formId = typeof body.formId === "string" ? body.formId.trim() : "";
  const rawAnswers = body.answers;

  if (!formId) {
    return NextResponse.json({ error: "Formulário não informado." }, { status: 400 });
  }
  if (!rawAnswers || typeof rawAnswers !== "object" || Array.isArray(rawAnswers)) {
    return NextResponse.json({ error: "Respostas inválidas." }, { status: 400 });
  }

  const form = await prisma.anamnesisForm.findUnique({
    where: { id: formId },
    select: {
      id: true,
      title: true,
      active: true,
      questions: true,
      templateKey: true,
      scoringConfig: true,
      shareScoreWithPatient: true,
    },
  });

  if (!form || !form.active) {
    return NextResponse.json(
      { error: "Formulário não encontrado ou indisponível." },
      { status: 404 },
    );
  }

  const questions = normalizeFormQuestions(form.questions);
  const inputAnswers = rawAnswers as Record<string, unknown>;
  const sanitizedAnswers: Record<string, string> = {};

  for (const q of questions) {
    const val = inputAnswers[q.id];
    sanitizedAnswers[q.id] =
      val === undefined || val === null ? "" : String(val).trim().slice(0, 4000);
  }

  const scoreSummary = computeAnamnesisScoreSummary(form, sanitizedAnswers);

  const created = await prisma.anamnesisResponse.create({
    data: {
      formId: form.id,
      patientId: auth.user.id,
      answers: sanitizedAnswers as unknown as Prisma.InputJsonValue,
      scoreSummary: scoreSummary
        ? (scoreSummary as unknown as Prisma.InputJsonValue)
        : Prisma.DbNull,
    },
    select: {
      id: true,
      submittedAt: true,
    },
  });

  revalidatePath("/conta/anamnese");
  revalidatePath(`/admin/pacientes/${auth.user.id}`);

  const patientSummary = buildPatientSafeResponseSummary(
    scoreSummary,
    form.shareScoreWithPatient,
  );

  return NextResponse.json(
    {
      ok: true,
      responseId: created.id,
      submittedAt: created.submittedAt.toISOString(),
      message:
        "Respostas enviadas com sucesso! Sua nutricionista analisará tudo antes da consulta.",
      patientSummary,
    },
    { status: 201 },
  );
}
