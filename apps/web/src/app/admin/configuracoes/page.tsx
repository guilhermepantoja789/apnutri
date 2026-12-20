import { prisma } from "@apnutri/db";
import { AdminShell } from "@/components/admin-shell";
import { PageHeader } from "@/components/admin/ui";
import { requireStaff } from "@/lib/session";
import SegurancaClient from "./ui";

export const dynamic = "force-dynamic";

export default async function ConfigPage() {
  const session = await requireStaff({ allowWithout2fa: true });
  const user = await prisma.user.findUnique({
    where: { id: session.user.id },
    select: { email: true, twoFactorEnabled: true },
  });

  return (
    <AdminShell>
      <PageHeader
        title="Segurança & 2FA"
        description="Proteja o acesso ao painel administrativo com autenticação em dois fatores (TOTP) e revise boas práticas."
        breadcrumbs={[{ label: "Painel", href: "/admin" }, { label: "Segurança" }]}
      />
      <SegurancaClient
        twoFactorEnabled={Boolean(user?.twoFactorEnabled)}
        email={user?.email || session.user.email}
      />
    </AdminShell>
  );
}
