import { notFound } from "next/navigation";
import { AdminShell } from "@/components/admin-shell";
import { PageHeader, StatusBadge } from "@/components/admin/ui";
import { prisma } from "@apnutri/db";
import { requireAdmin } from "@/lib/session";
import { FLOW_TRIGGER_LABELS } from "@/lib/admin-labels";
import { FlowEditorClient } from "./ui";

export const dynamic = "force-dynamic";

export default async function FlowEditPage({ params }: { params: Promise<{ id: string }> }) {
  await requireAdmin();
  const { id } = await params;
  const flow = await prisma.flow.findUnique({ where: { id } });
  if (!flow) notFound();

  return (
    <AdminShell>
      <PageHeader
        title={flow.name}
        description={FLOW_TRIGGER_LABELS[flow.trigger] || flow.trigger}
        breadcrumbs={[
          { label: "Painel", href: "/admin" },
          { label: "Fluxos", href: "/admin/fluxos" },
          { label: flow.name },
        ]}
        badge={
          <StatusBadge tone={flow.active ? "success" : "neutral"} dot>
            {flow.active ? "Ativo" : "Inativo"}
          </StatusBadge>
        }
      />
      <FlowEditorClient
        flowId={flow.id}
        initialName={flow.name}
        initialActive={flow.active}
        initialDefinition={(flow.definition as Record<string, unknown>) || {}}
      />
    </AdminShell>
  );
}
