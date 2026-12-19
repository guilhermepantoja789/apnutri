import Link from "next/link";
import { AdminShell } from "@/components/admin-shell";
import { prisma } from "@apnutri/db";
import { requireAdmin } from "@/lib/session";
import { createStructuredMealPlan } from "@/app/admin/actions";

export default async function TemplatesPage() {
  await requireAdmin();
  const templates = await prisma.mealPlan.findMany({
    where: { isTemplate: true },
    include: { meals: { include: { items: true } } },
    orderBy: { updatedAt: "desc" },
  });

  return (
    <AdminShell>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-heading text-4xl">Templates de Cardápio</h1>
          <p className="text-sm text-[var(--muted)]">Modelos reutilizáveis para aplicar rapidamente a qualquer paciente.</p>
        </div>
        <form action={createStructuredMealPlan} className="flex gap-2">
          <input type="hidden" name="isTemplate" value="true" />
          <input className="input !w-56" name="title" placeholder="Ex.: Emagrecimento 1600 kcal" required />
          <button className="btn btn-primary">+ Criar template</button>
        </form>
      </div>

      <div className="mt-6 grid gap-4 md:grid-cols-2">
        {templates.map((t) => (
          <div key={t.id} className="card p-5 flex flex-col justify-between gap-3">
            <div>
              <h2 className="font-heading text-2xl">{t.title}</h2>
              <p className="text-xs text-[var(--muted)] mt-1">
                {t.meals.length} refeições · Meta {Math.round(t.targetKcal || 0)} kcal (P {Math.round(t.targetProteinG || 0)}g / C{" "}
                {Math.round(t.targetCarbsG || 0)}g / G {Math.round(t.targetFatG || 0)}g)
              </p>
            </div>
            <div className="flex gap-2">
              <Link href={`/admin/templates/${t.id}`} className="btn btn-primary !py-1.5 text-xs">
                Editar no Construtor
              </Link>
              <a href={`/api/meal-plans/${t.id}/pdf`} target="_blank" className="btn btn-ghost !py-1.5 text-xs">
                Visualizar PDF
              </a>
            </div>
          </div>
        ))}
        {templates.length === 0 && (
          <p className="text-sm text-[var(--muted)]">Nenhum template cadastrado ainda.</p>
        )}
      </div>
    </AdminShell>
  );
}
