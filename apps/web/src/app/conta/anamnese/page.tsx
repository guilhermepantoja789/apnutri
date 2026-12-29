import { ClipboardList } from "lucide-react";
import { PatientShell } from "@/components/patient-shell";
import { requirePatient } from "@/lib/session";
import { prisma } from "@apnutri/db";
import {
  buildPatientSafeResponseSummary,
  normalizeFormQuestions,
  parseStoredScoreSummary,
} from "@/lib/questionnaires";
import {
  PatientAnamnesisPortalClient,
  type PatientAnamnesisFormDto,
} from "./ui";

export const dynamic = "force-dynamic";

export default async function AnamnesePage({
  searchParams,
}: {
  searchParams: Promise<{ form?: string }>;
}) {
  const session = await requirePatient();
  const params = await searchParams;

  const [activeForms, recentResponses] = await Promise.all([
    prisma.anamnesisForm.findMany({
      where: { active: true },
      orderBy: { createdAt: "desc" },
    }),
    prisma.anamnesisResponse.findMany({
      where: { patientId: session.user.id },
      orderBy: { submittedAt: "desc" },
      take: 30,
    }),
  ]);

  const latestByFormId = new Map<
    string,
    { submittedAtLabel: string; patientSummary: ReturnType<typeof buildPatientSafeResponseSummary> }
  >();
  const formById = new Map(activeForms.map((f) => [f.id, f]));

  for (const r of recentResponses) {
    if (latestByFormId.has(r.formId)) continue;
    const form = formById.get(r.formId);
    const parsedScore = parseStoredScoreSummary(r.scoreSummary);
    latestByFormId.set(r.formId, {
      submittedAtLabel: r.submittedAt.toLocaleString("pt-BR"),
      patientSummary: buildPatientSafeResponseSummary(
        parsedScore,
        Boolean(form?.shareScoreWithPatient),
      ),
    });
  }

  const serializedForms: PatientAnamnesisFormDto[] = activeForms.map((f) => {
    const last = latestByFormId.get(f.id);
    return {
      id: f.id,
      title: f.title,
      description: f.description || "",
      templateKey: f.templateKey,
      shareScoreWithPatient: f.shareScoreWithPatient,
      questions: normalizeFormQuestions(f.questions),
      lastSubmittedAtLabel: last?.submittedAtLabel || null,
      lastPatientSummary: last?.patientSummary || null,
    };
  });

  const initialFormId =
    params.form && serializedForms.some((f) => f.id === params.form)
      ? params.form
      : serializedForms[0]?.id || null;

  return (
    <PatientShell>
      <div className="space-y-4">
        <div className="hidden md:block">
          <h1 className="font-heading text-4xl">Anamnese & Questionários</h1>
          <p className="mt-1 text-sm text-[var(--muted)]">
            Preencha suas informações antes da consulta para um atendimento ainda mais personalizado.
          </p>
        </div>

        {serializedForms.length > 0 && initialFormId ? (
          <PatientAnamnesisPortalClient
            forms={serializedForms}
            initialFormId={initialFormId}
          />
        ) : (
          <div className="card flex flex-col items-center justify-center px-6 py-12 text-center">
            <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-2xl bg-[color-mix(in_oklab,var(--brand)_12%,transparent)] text-[var(--brand)]">
              <ClipboardList className="h-6 w-6" />
            </div>
            <h2 className="font-heading text-2xl">Nenhum formulário ativo</h2>
            <p className="mt-1.5 text-sm text-[var(--muted)]">
              Quando a nutricionista liberar o questionário de anamnese, ele aparecerá aqui.
            </p>
          </div>
        )}
      </div>
    </PatientShell>
  );
}
