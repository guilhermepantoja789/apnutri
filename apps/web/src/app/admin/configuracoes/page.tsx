import { AdminShell } from "@/components/admin-shell";
import { requireAdmin } from "@/lib/session";
import SegurancaClient from "./ui";

export default async function ConfigPage() {
  await requireAdmin();
  return (
    <AdminShell>
      <h1 className="font-heading text-4xl">Segurança</h1>
      <p className="mt-2 text-[var(--muted)]">Ative o 2FA TOTP na conta da nutricionista. O Cloudflare Access pode ainda proteger /admin.</p>
      <SegurancaClient />
    </AdminShell>
  );
}
