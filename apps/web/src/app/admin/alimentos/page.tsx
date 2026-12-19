import { Apple } from "lucide-react";
import { AdminShell } from "@/components/admin-shell";
import { InlineNotice, PageHeader, StatCard } from "@/components/admin/ui";
import { prisma } from "@apnutri/db";
import { requireAdmin } from "@/lib/session";
import { FoodCatalogClient } from "./ui";

export const dynamic = "force-dynamic";

export default async function AlimentosAdminPage() {
  await requireAdmin();
  const [counts, groups] = await Promise.all([
    prisma.food.groupBy({ by: ["source"], _count: { id: true } }),
    prisma.substitutionGroup.findMany({ orderBy: { sortOrder: "asc" } }),
  ]);

  const stats = Object.fromEntries(counts.map((c) => [c.source, c._count.id]));
  const total = counts.reduce((acc, c) => acc + c._count.id, 0);

  return (
    <AdminShell>
      <PageHeader
        title="Base Nutricional Unificada"
        description="Gerencie alimentos TACO, IBGE, Open Food Facts, USDA e receitas próprias utilizadas nos cardápios e no diário."
        breadcrumbs={[{ label: "Painel", href: "/admin" }, { label: "Alimentos" }]}
      />

      {total === 0 && (
        <InlineNotice tone="warning" title="Base TACO/IBGE ainda não importada" className="mb-5">
          Execute <code>npm run db:import-foods</code> ou <code>npm run db:seed</code> no servidor para carregar a
          tabela TACO e medidas caseiras IBGE automaticamente.
        </InlineNotice>
      )}

      <div className="mb-6 grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
        <StatCard label="TACO (Unicamp)" value={stats.TACO || 0} icon={<Apple className="h-4 w-4" />} />
        <StatCard label="IBGE / Clínicos" value={stats.IBGE || 0} />
        <StatCard label="Open Food Facts" value={stats.OFF || 0} />
        <StatCard label="USDA" value={stats.USDA || 0} />
        <StatCard label="Próprios" value={stats.CUSTOM || 0} tone="brand" />
      </div>

      <FoodCatalogClient groups={groups} />
    </AdminShell>
  );
}
