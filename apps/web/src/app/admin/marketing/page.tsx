import { AdminShell } from "@/components/admin-shell";
import { getSettings } from "@/lib/settings";
import { requireAdmin } from "@/lib/session";
import { saveJsonSettings } from "@/app/admin/actions";

export default async function MarketingPage() {
  await requireAdmin();
  const { marketing, lgpd } = await getSettings();
  return (
    <AdminShell>
      <h1 className="font-heading text-4xl">Marketing</h1>
      <p className="mt-2 max-w-2xl text-[var(--muted)]">
        Preencha os IDs quando for anunciar. Sem ID, nada dispara. O banner de consentimento liga Consent Mode v2
        (analytics vs ads). Eventos: page_view, sign_up, schedule, purchase, generate_lead.
      </p>
      <form action={saveJsonSettings} className="card mt-6 grid gap-3 p-6">
        <input type="hidden" name="section" value="marketing" />
        <textarea className="input min-h-64 font-mono text-xs" name="json" defaultValue={JSON.stringify(marketing, null, 2)} />
        <button className="btn btn-primary">Salvar tags</button>
      </form>
      <form action={saveJsonSettings} className="card mt-6 grid gap-3 p-6">
        <input type="hidden" name="section" value="lgpd" />
        <textarea className="input min-h-40 font-mono text-xs" name="json" defaultValue={JSON.stringify(lgpd, null, 2)} />
        <button className="btn btn-ghost">Salvar texto LGPD</button>
      </form>
    </AdminShell>
  );
}
