import { AdminShell } from "@/components/admin-shell";
import { PageHeader } from "@/components/admin/ui";
import { getSettings } from "@/lib/settings";
import { requireAdmin } from "@/lib/session";
import { MarketingFormClient } from "./ui";

export const dynamic = "force-dynamic";

export default async function MarketingPage() {
  await requireAdmin();
  const { marketing, lgpd } = await getSettings();

  return (
    <AdminShell>
      <PageHeader
        title="Marketing & LGPD"
        description="Gerencie tags de analytics, pixels de anúncios com Consent Mode v2 e o aviso de privacidade LGPD."
        breadcrumbs={[{ label: "Painel", href: "/admin" }, { label: "Marketing & LGPD" }]}
      />
      <MarketingFormClient marketing={marketing} lgpd={lgpd} />
    </AdminShell>
  );
}
