import { AdminShell } from "@/components/admin-shell";
import { InlineNotice } from "@/components/admin/ui";
import { prisma } from "@apnutri/db";
import { requireStaff } from "@/lib/session";
import { FoodCatalogClient } from "./ui";

export const dynamic = "force-dynamic";

export default async function AlimentosAdminPage() {
  await requireStaff();
  const [counts, groups, categoriesRaw, withImageCount, aiPendingCount] = await Promise.all([
    prisma.food.groupBy({ by: ["source"], where: { active: true }, _count: { id: true } }),
    prisma.substitutionGroup.findMany({ orderBy: { sortOrder: "asc" } }),
    prisma.food.groupBy({ by: ["category"], where: { active: true }, orderBy: { category: "asc" } }),
    prisma.food.count({ where: { active: true, imagePath: { not: null } } }),
    prisma.food.count({ where: { active: true, source: "AI_ESTIMATED", verified: false } }),
  ]);

  const stats = Object.fromEntries(counts.map((c) => [c.source, c._count.id]));
  const total = counts.reduce((acc, c) => acc + c._count.id, 0);
  const categories = categoriesRaw.map((c) => c.category).filter(Boolean);

  return (
    <AdminShell>
      {total === 0 && (
        <InlineNotice tone="warning" title="Base TACO/IBGE ainda não importada" className="mb-5">
          Execute <code>npm run db:import-foods</code> ou <code>npm run db:seed</code> no servidor para carregar a
          tabela TACO e medidas caseiras IBGE automaticamente.
        </InlineNotice>
      )}

      <FoodCatalogClient
        groups={groups.map((g) => ({ id: g.id, name: g.name, slug: g.slug }))}
        categories={categories}
        stats={{
          total,
          withImage: withImageCount,
          TACO: stats.TACO || 0,
          IBGE: stats.IBGE || 0,
          OFF: stats.OFF || 0,
          USDA: stats.USDA || 0,
          CUSTOM: stats.CUSTOM || 0,
          AI_ESTIMATED: stats.AI_ESTIMATED || 0,
          aiPending: aiPendingCount,
        }}
      />
    </AdminShell>
  );
}
