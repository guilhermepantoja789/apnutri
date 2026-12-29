import { NextRequest, NextResponse } from "next/server";
import { Prisma, prisma } from "@apnutri/db";
import {
  CLINICAL_QUESTIONNAIRE_LIBRARY,
  isClinicalQuestionnaireKey,
} from "@apnutri/nutrition";
import { getAuthenticatedApiUser } from "@/lib/session";
import { isStaffRole } from "@/lib/admin-labels";
import { buildImportFormPayload, normalizeFormQuestions } from "@/lib/questionnaires";

export async function GET() {
  const auth = await getAuthenticatedApiUser();
  if (!auth) {
    return NextResponse.json({ error: "Não autenticado" }, { status: 401 });
  }
  if (!isStaffRole(auth.user.role)) {
    return NextResponse.json({ error: "Acesso restrito à equipe clínica" }, { status: 403 });
  }

  const forms = await prisma.anamnesisForm.findMany({
    orderBy: [{ active: "desc" }, { createdAt: "desc" }],
    include: {
      _count: { select: { responses: true } },
    },
  });

  return NextResponse.json({
    forms: forms.map((f) => ({
      id: f.id,
      title: f.title,
      description: f.description,
      templateKey: f.templateKey,
      scoringConfig: f.scoringConfig,
      shareScoreWithPatient: f.shareScoreWithPatient,
      active: f.active,
      createdAt: f.createdAt.toISOString(),
      questions: normalizeFormQuestions(f.questions),
      responsesCount: f._count.responses,
    })),
    library: CLINICAL_QUESTIONNAIRE_LIBRARY.map((tpl) => ({
      key: tpl.key,
      shortName: tpl.shortName,
      title: tpl.title,
      description: tpl.description,
      category: tpl.category,
      estimatedMinutes: tpl.estimatedMinutes,
      questionsCount: tpl.questions.length,
      maxScore: tpl.scoringConfig.maxScore,
      unitLabel: tpl.unitLabel,
    })),
  });
}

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

  const templateKey = typeof body.templateKey === "string" ? body.templateKey.trim() : "";
  const shareScoreWithPatient = Boolean(body.shareScoreWithPatient);

  if (templateKey) {
    if (!isClinicalQuestionnaireKey(templateKey)) {
      return NextResponse.json({ error: "Template clínico inválido" }, { status: 400 });
    }

    const payload = buildImportFormPayload(templateKey, { shareScoreWithPatient });
    const created = await prisma.anamnesisForm.create({
      data: {
        title: typeof body.title === "string" && body.title.trim() ? body.title.trim() : payload.title,
        description:
          typeof body.description === "string" && body.description.trim()
            ? body.description.trim()
            : payload.description,
        questions: payload.questions as unknown as Prisma.InputJsonValue,
        templateKey: payload.templateKey,
        scoringConfig: payload.scoringConfig as unknown as Prisma.InputJsonValue,
        shareScoreWithPatient: payload.shareScoreWithPatient,
        active: true,
      },
      include: {
        _count: { select: { responses: true } },
      },
    });

    return NextResponse.json(
      {
        ok: true,
        form: {
          id: created.id,
          title: created.title,
          description: created.description,
          templateKey: created.templateKey,
          scoringConfig: created.scoringConfig,
          shareScoreWithPatient: created.shareScoreWithPatient,
          active: created.active,
          createdAt: created.createdAt.toISOString(),
          questions: normalizeFormQuestions(created.questions),
          responsesCount: created._count.responses,
        },
      },
      { status: 201 },
    );
  }

  const title = typeof body.title === "string" ? body.title.trim() : "";
  const description = typeof body.description === "string" ? body.description.trim() : "";
  const questions = normalizeFormQuestions(body.questions);

  if (!title) {
    return NextResponse.json({ error: "Informe o título do formulário." }, { status: 400 });
  }
  if (questions.length === 0) {
    return NextResponse.json({ error: "Informe pelo menos uma pergunta válida." }, { status: 400 });
  }

  const created = await prisma.anamnesisForm.create({
    data: {
      title,
      description: description || null,
      questions: questions as unknown as Prisma.InputJsonValue,
      templateKey: null,
      scoringConfig: Prisma.DbNull,
      shareScoreWithPatient: false,
      active: true,
    },
    include: {
      _count: { select: { responses: true } },
    },
  });

  return NextResponse.json(
    {
      ok: true,
      form: {
        id: created.id,
        title: created.title,
        description: created.description,
        templateKey: created.templateKey,
        scoringConfig: created.scoringConfig,
        shareScoreWithPatient: created.shareScoreWithPatient,
        active: created.active,
        createdAt: created.createdAt.toISOString(),
        questions: normalizeFormQuestions(created.questions),
        responsesCount: created._count.responses,
      },
    },
    { status: 201 },
  );
}
