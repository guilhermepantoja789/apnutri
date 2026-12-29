import { AdminShell } from "@/components/admin-shell";
import { requireStaff } from "@/lib/session";
import { prisma } from "@apnutri/db";
import {
  ensurePrescriptionTemplatesSeeded,
  normalizeTemplateItems,
} from "@/lib/prescriptions";
import { FormulaLibraryClient } from "./ui";

export const dynamic = "force-dynamic";

export default async function AdminReceituarioPage() {
  await requireStaff();
  await ensurePrescriptionTemplatesSeeded();

  const [templates, vitrineItems] = await Promise.all([
    prisma.prescriptionTemplate.findMany({
      orderBy: [{ active: "desc" }, { clinicalGoal: "asc" }, { title: "asc" }],
      take: 150,
    }),
    prisma.recommendationItem.findMany({
      where: { published: true, archived: false },
      select: {
        id: true,
        title: true,
        brand: true,
        category: true,
        dosageNote: true,
        timingLabel: true,
        cautionNote: true,
      },
      orderBy: [{ featured: "desc" }, { title: "asc" }],
      take: 100,
    }),
  ]);

  return (
    <AdminShell>
      <FormulaLibraryClient
        initialTemplates={templates.map((t) => ({
          id: t.id,
          slug: t.slug,
          title: t.title,
          clinicalGoal: t.clinicalGoal,
          description: t.description,
          generalNotes: t.generalNotes,
          items: normalizeTemplateItems(t.itemsJson),
          active: t.active,
          isSystem: t.isSystem,
          updatedAtLabel: t.updatedAt.toLocaleDateString("pt-BR"),
        }))}
        vitrineItems={vitrineItems}
      />
    </AdminShell>
  );
}
