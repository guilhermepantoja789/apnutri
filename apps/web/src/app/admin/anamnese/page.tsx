import { AdminShell } from "@/components/admin-shell";
import { PageHeader, StatusBadge } from "@/components/admin/ui";
import { prisma } from "@apnutri/db";
import { CLINICAL_QUESTIONNAIRE_LIBRARY } from "@apnutri/nutrition";
import { requireStaff } from "@/lib/session";
import { normalizeFormQuestions } from "@/lib/questionnaires";
import { AnamneseAdminClient, type AdminAnamnesisFormDto } from "./ui";

export const dynamic = "force-dynamic";

export default async function AnamneseAdmin({
  searchParams,
}: {
  searchParams: Promise<{ form?: string; imported?: string }>;
}) {
  await requireStaff();
  const params = await searchParams;

  const [forms, responseCount, patients] = await Promise.all([
    prisma.anamnesisForm.findMany({
      orderBy: [{ active: "desc" }, { createdAt: "desc" }],
      include: {
        _count: { select: { responses: true } },
      },
    }),
    prisma.anamnesisResponse.count(),
    prisma.user.findMany({
      where: { role: "PATIENT", deletedAt: null },
      select: { id: true, name: true, phone: true },
      orderBy: { name: "asc" },
      take: 150,
    }),
  ]);

  const serializedForms: AdminAnamnesisFormDto[] = forms.map((f) => ({
    id: f.id,
    title: f.title,
    description: f.description || "",
    templateKey: f.templateKey,
    shareScoreWithPatient: f.shareScoreWithPatient,
    active: f.active,
    createdAtLabel: f.createdAt.toLocaleDateString("pt-BR"),
    responsesCount: f._count.responses,
    questions: normalizeFormQuestions(f.questions),
  }));

  const selectedFormId =
    params.form && serializedForms.some((f) => f.id === params.form)
      ? params.form
      : serializedForms[0]?.id || null;

  const libraryItems = CLINICAL_QUESTIONNAIRE_LIBRARY.map((tpl) => ({
    key: tpl.key,
    shortName: tpl.shortName,
    title: tpl.title,
    description: tpl.description,
    category: tpl.category,
    estimatedMinutes: tpl.estimatedMinutes,
    questionsCount: tpl.questions.length,
    maxScore: tpl.scoringConfig.maxScore,
    unitLabel: tpl.unitLabel,
    domainsCount: tpl.scoringConfig.domains.length,
  }));

  return (
    <AdminShell>
      <PageHeader
        title="Anamnese & Questionários Clínicos"
        description="Importe questionários validados com escore automático em 1 clique ou personalize seus próprios formulários pré-consulta."
        breadcrumbs={[{ label: "Painel", href: "/admin" }, { label: "Anamnese" }]}
        badge={
          <StatusBadge tone="info">
            {serializedForms.length} formulário(s) · {responseCount} resposta(s)
          </StatusBadge>
        }
      />

      <AnamneseAdminClient
        initialForms={serializedForms}
        initialSelectedFormId={selectedFormId}
        initialImportedKey={params.imported || null}
        library={libraryItems}
        patients={patients}
      />
    </AdminShell>
  );
}
