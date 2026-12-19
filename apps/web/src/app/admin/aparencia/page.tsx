import { AdminShell } from "@/components/admin-shell";
import { getSettings } from "@/lib/settings";
import { requireAdmin } from "@/lib/session";
import { saveJsonSettings } from "@/app/admin/actions";

export default async function AparenciaPage() {
  await requireAdmin();
  const { branding, content } = await getSettings();
  return (
    <AdminShell>
      <h1 className="font-heading text-4xl">Aparência e conteúdo</h1>
      <p className="mt-2 text-[var(--muted)]">Cores, textos e FAQ entram no ar sem redeploy. O PWA herda nome e theme-color.</p>
      <form action={saveJsonSettings} className="card mt-6 grid gap-3 p-6">
        <input type="hidden" name="section" value="branding" />
        <label className="text-sm">Branding (JSON)</label>
        <textarea className="input min-h-64 font-mono text-xs" name="json" defaultValue={JSON.stringify(branding, null, 2)} />
        <button className="btn btn-primary">Salvar branding</button>
      </form>
      <form action={saveJsonSettings} className="card mt-6 grid gap-3 p-6">
        <input type="hidden" name="section" value="content" />
        <label className="text-sm">Conteúdo do site (JSON)</label>
        <textarea className="input min-h-80 font-mono text-xs" name="json" defaultValue={JSON.stringify(content, null, 2)} />
        <button className="btn btn-primary">Salvar conteúdo</button>
      </form>
    </AdminShell>
  );
}
