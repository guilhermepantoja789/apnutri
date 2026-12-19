import { AdminShell } from "@/components/admin-shell";
import { prisma } from "@apnutri/db";
import { requireAdmin } from "@/lib/session";
import { FoodCatalogClient } from "./ui";

export default async function AlimentosAdminPage() {
  await requireAdmin();
  const [counts, groups] = await Promise.all([
    prisma.food.groupBy({ by: ["source"], _count: { id: true } }),
    prisma.substitutionGroup.findMany({ orderBy: { sortOrder: "asc" } }),
  ]);

  const stats = Object.fromEntries(counts.map((c) => [c.source, c._count.id]));

  return (
    <AdminShell>
      <h1 className="font-heading text-4xl">Base Nutricional Unificada</h1>
      <p className="mt-1 text-sm text-[var(--muted)]">
        TACO ({stats.TACO || 0}) · IBGE/Clínicos ({stats.IBGE || 0}) · Open Food Facts ({stats.OFF || 0}) · USDA ({stats.USDA || 0}) ·
        Próprios ({stats.CUSTOM || 0})
      </p>
      <div className="mt-6">
        <FoodCatalogClient groups={groups} />
      </div>
    </AdminShell>
  );
}
