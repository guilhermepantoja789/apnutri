import { AdminShell } from "@/components/admin-shell";
import { prisma } from "@apnutri/db";
import { requireAdmin } from "@/lib/session";
import { saveAnamnesisForm } from "@/app/admin/actions";

export default async function AnamneseAdmin() {
  await requireAdmin();
  const form = await prisma.anamnesisForm.findFirst({ orderBy: { createdAt: "desc" } });
  return (
    <AdminShell>
      <h1 className="font-heading text-4xl">Anamnese</h1>
      <form action={saveAnamnesisForm} className="card mt-6 grid gap-3 p-6">
        {form && <input type="hidden" name="id" value={form.id} />}
        <input className="input" name="title" defaultValue={form?.title || "Anamnese inicial"} />
        <input className="input" name="description" defaultValue={form?.description || ""} />
        <textarea
          className="input min-h-80 font-mono text-xs"
          name="questions"
          defaultValue={JSON.stringify(form?.questions || [], null, 2)}
        />
        <button className="btn btn-primary">Salvar perguntas</button>
      </form>
    </AdminShell>
  );
}
