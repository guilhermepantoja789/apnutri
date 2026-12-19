import { AdminShell } from "@/components/admin-shell";
import { PageHeader, StatusBadge } from "@/components/admin/ui";
import { prisma } from "@apnutri/db";
import { requireAdmin } from "@/lib/session";
import { AnamneseBuilderClient, type AnamnesisQuestion } from "./ui";

export const dynamic = "force-dynamic";

export default async function AnamneseAdmin() {
  await requireAdmin();
  const [form, responseCount] = await Promise.all([
    prisma.anamnesisForm.findFirst({ orderBy: { createdAt: "desc" } }),
    prisma.anamnesisResponse.count(),
  ]);

  const rawQuestions: AnamnesisQuestion[] = Array.isArray(form?.questions)
    ? (form.questions as unknown as AnamnesisQuestion[])
    : [];

  return (
    <AdminShell>
      <PageHeader
        title="Formulário de Anamnese"
        description="Monte e personalize as perguntas enviadas aos pacientes antes da consulta — sem precisar editar JSON."
        breadcrumbs={[{ label: "Painel", href: "/admin" }, { label: "Anamnese" }]}
        badge={<StatusBadge tone="info">{responseCount} resposta(s) recebida(s)</StatusBadge>}
      />
      <AnamneseBuilderClient
        formId={form?.id}
        initialTitle={form?.title || "Anamnese inicial"}
        initialDescription={form?.description || ""}
        initialQuestions={rawQuestions}
      />
    </AdminShell>
  );
}
