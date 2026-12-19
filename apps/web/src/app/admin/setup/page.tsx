import { AdminShell } from "@/components/admin-shell";
import { PageHeader } from "@/components/admin/ui";
import { requireAdmin } from "@/lib/session";
import { getSystemDiagnostics } from "@/lib/setup-diagnostics";
import { SetupDiagnosticsClient } from "./ui";

export const dynamic = "force-dynamic";

export default async function AdminSetupPage() {
  const session = await requireAdmin();
  const diagnostics = await getSystemDiagnostics(session.user.id);

  return (
    <AdminShell>
      <PageHeader
        title="Setup & Saúde do Sistema"
        description="Valide em um só lugar se infraestrutura, dados iniciais da clínica, pagamentos e integrações estão configurados corretamente."
        breadcrumbs={[{ label: "Painel", href: "/admin" }, { label: "Setup & Saúde" }]}
      />
      <SetupDiagnosticsClient
        checks={diagnostics.checks}
        summary={diagnostics.summary}
        checkedAt={diagnostics.checkedAt}
      />
    </AdminShell>
  );
}
