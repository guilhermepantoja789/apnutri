import Link from "next/link";
import { ExternalLink } from "lucide-react";
import { AdminShell } from "@/components/admin-shell";
import { PageHeader } from "@/components/admin/ui";
import { getSettings } from "@/lib/settings";
import { requireAdmin } from "@/lib/session";
import { AparenciaFormClient } from "./ui";

export const dynamic = "force-dynamic";

export default async function AparenciaPage() {
  await requireAdmin();
  const { branding, content } = await getSettings();

  return (
    <AdminShell>
      <PageHeader
        title="Aparência & Conteúdo do Site"
        description="Configure identidade visual, paleta de cores, textos da página inicial, serviços e perguntas frequentes sem precisar mexer em código."
        breadcrumbs={[{ label: "Painel", href: "/admin" }, { label: "Aparência & Site" }]}
        actions={
          <Link href="/" target="_blank" className="btn btn-ghost btn-sm">
            <ExternalLink className="h-3.5 w-3.5" />
            Abrir site público
          </Link>
        }
      />
      <AparenciaFormClient branding={branding} content={content} />
    </AdminShell>
  );
}
