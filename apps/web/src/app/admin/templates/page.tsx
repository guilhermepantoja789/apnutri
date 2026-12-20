import Link from "next/link";
import { BookOpen, Plus, FileDown } from "lucide-react";
import { AdminShell } from "@/components/admin-shell";
import { EmptyState, PageHeader } from "@/components/admin/ui";
import { prisma } from "@apnutri/db";
import { requireStaff } from "@/lib/session";
import { createStructuredMealPlan } from "@/app/admin/actions";

export const dynamic = "force-dynamic";

export default async function TemplatesPage() {
  await requireStaff();
  const templates = await prisma.mealPlan.findMany({
    where: { isTemplate: true },
    include: { meals: { include: { items: true } } },
    orderBy: { updatedAt: "desc" },
  });

  return (
    <AdminShell>
      <PageHeader
        title="Templates de Cardápio"
        description="Modelos reutilizáveis de planos alimentares para aplicar e adaptar rapidamente a qualquer paciente."
        breadcrumbs={[{ label: "Painel", href: "/admin" }, { label: "Templates" }]}
        actions={
          <form action={createStructuredMealPlan} className="flex flex-wrap items-center gap-2">
            <input type="hidden" name="isTemplate" value="true" />
            <input className="input !w-60 !py-1.5 text-sm" name="title" placeholder="Ex.: Emagrecimento 1600 kcal" required />
            <button type="submit" className="btn btn-primary btn-sm">
              <Plus className="h-4 w-4" />
              Criar template
            </button>
          </form>
        }
      />

      {templates.length === 0 ? (
        <EmptyState
          icon={<BookOpen className="h-6 w-6" />}
          title="Nenhum template de cardápio criado"
          description="Templates aceleram o atendimento permitindo clonar estruturas completas de refeições e substituições para novos pacientes."
          hint="Digite um nome no campo acima e clique em Criar template para abrir o construtor visual."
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
                  <a href={`/api/meal-plans/${t.id}/pdf`} target="_blank" rel="noreferrer" className="btn btn-ghost btn-sm">
                    <FileDown className="h-3.5 w-3.5" />
                    Visualizar PDF
                  </a>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </AdminShell>
  );
}
