import { prisma } from "@apnutri/db";
import { AdminShell } from "@/components/admin-shell";
import { InlineNotice, PageHeader } from "@/components/admin/ui";
import { requireReceptionAccess } from "@/lib/session";
import SegurancaClient from "./ui";

export const dynamic = "force-dynamic";

export default async function ConfigPage({
  searchParams,
}: {
  searchParams: Promise<{ require2fa?: string }>;
}) {
  const session = await requireReceptionAccess({ allowWithout2fa: true });
  const [user, params] = await Promise.all([
    prisma.user.findUnique({
      where: { id: session.user.id },
      select: { email: true, twoFactorEnabled: true },
    }),
    searchParams,
  ]);
  const twoFactorEnabled = Boolean(user?.twoFactorEnabled);

  return (
    <AdminShell allowWithout2fa>
      <PageHeader
        title="Segurança & 2FA"
        description="Proteja o acesso ao painel administrativo com autenticação em dois fatores (TOTP) e revise boas práticas."
        breadcrumbs={[{ label: "Painel", href: "/admin" }, { label: "Segurança" }]}
      />
      {params.require2fa === "1" && !twoFactorEnabled && (
        <div className="mb-6">
          <InlineNotice tone="warning">
            A autenticação em dois fatores (2FA) é obrigatória para contas da equipe em produção. Ative o 2FA abaixo
            para liberar o acesso completo ao painel.
          </InlineNotice>
        </div>
      )}
      <SegurancaClient
        twoFactorEnabled={twoFactorEnabled}
        email={user?.email || session.user.email}
      />
    </AdminShell>
  );
}
