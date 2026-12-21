import Link from "next/link";
import { BookOpen } from "lucide-react";
import { AdminShell } from "@/components/admin-shell";
import { EmptyState, PageHeader } from "@/components/admin/ui";
import { PdfActionButton } from "@/components/pdf-action-button";
import { prisma } from "@apnutri/db";
import { requireStaff } from "@/lib/session";
import { AssignTemplateButton, CreateTemplateButton, TemplateCardActions } from "./ui";

export const dynamic = "force-dynamic";

export default async function TemplatesPage() {
  await requireStaff();
  const [templates, patients] = await Promise.all([
    prisma.mealPlan.findMany({
      where: { isTemplate: true },
      include: { meals: { include: { items: true } } },
      orderBy: { updatedAt: "desc" },
    }),
    prisma.user.findMany({
      where: { role: "PATIENT", deletedAt: null },
      select: { id: true, name: true, email: true },
      orderBy: { name: "asc" },
      take: 150,
    }),
  ]);

  return (
    <AdminShell>
      <PageHeader
        title="Templates de Cardápio"
        description="Modelos reutilizáveis de planos alimentares para aplicar e adaptar rapidamente a qualquer paciente."
        breadcrumbs={[{ label: "Painel", href: "/admin" }, { label: "Templates" }]}
        actions={<CreateTemplateButton />}
      />

      {templates.length === 0 ? (
        <EmptyState
          icon={<BookOpen className="h-6 w-6" />}
          title="Nenhum template de cardápio criado"
          description="Templates aceleram o atendimento permitindo clonar estruturas completas de refeições e substituições para novos pacientes."
          hint="Clique em Novo template no topo para criar seu primeiro modelo no construtor."
        />
      ) : (
        <div className="grid gap-4 md:grid-cols-2">
          {templates.map((t) => {
            const totalItems = t.meals.reduce((acc, m) => acc + m.items.length, 0);
            return (
              <div key={t.id} className="card flex flex-col justify-between gap-4 p-5">
                <div>
                  <h2 className="font-heading text-2xl">{t.title}</h2>
                  <p className="mt-1 text-xs text-[var(--muted)]">
                    {t.meals.length} refeição(ões) · {totalItems} item(ns) · Meta {Math.round(t.targetKcal || 0)} kcal (P{" "}
                    {Math.round(t.targetProteinG || 0)}g / C {Math.round(t.targetCarbsG || 0)}g / G{" "}
                    {Math.round(t.targetFatG || 0)}g)
                  </p>
                </div>
                <div className="flex flex-wrap gap-2">
                  <Link href={`/admin/templates/${t.id}`} className="btn btn-primary btn-sm">
                    Editar no Construtor
                  </Link>
                  <AssignTemplateButton templateId={t.id} templateTitle={t.title} patients={patients} />
                  <PdfActionButton
                    href={`/api/meal-plans/${t.id}/pdf`}
                    shareTitle={t.title}
                    className="btn btn-ghost btn-sm"
                  />
                  <TemplateCardActions templateId={t.id} templateTitle={t.title} />
                </div>
              </div>
            );
          })}
        </div>
      )}
    </AdminShell>
  );
}
