import { AdminShell } from "@/components/admin-shell";
import { prisma } from "@apnutri/db";
import { requireAdmin } from "@/lib/session";
import { saveType } from "@/app/admin/actions";

export default async function TiposPage() {
  await requireAdmin();
  const types = await prisma.appointmentType.findMany({ orderBy: { sortOrder: "asc" } });
  return (
    <AdminShell>
      <h1 className="font-heading text-4xl">Tipos de consulta</h1>
      {types.map((t) => (
        <form key={t.id} action={saveType} className="card mt-4 grid gap-3 p-6 md:grid-cols-2">
          <input type="hidden" name="id" value={t.id} />
          <input className="input" name="name" defaultValue={t.name} />
          <input className="input" name="slug" defaultValue={t.slug} />
          <input className="input md:col-span-2" name="description" defaultValue={t.description || ""} />
          <input className="input" name="durationMin" type="number" defaultValue={t.durationMin} />
          <input className="input" name="bufferMin" type="number" defaultValue={t.bufferMin} />
          <input className="input" name="price" type="number" step="0.01" defaultValue={t.priceCents / 100} />
          <select name="modality" className="input" defaultValue={t.modality}>
            <option value="PRESENTIAL">Presencial</option>
            <option value="ONLINE">Online</option>
          </select>
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" name="active" defaultChecked={t.active} /> Ativo
          </label>
          <button className="btn btn-primary">Salvar</button>
        </form>
      ))}
      <form action={saveType} className="card mt-8 grid gap-3 p-6">
        <h2 className="font-heading text-2xl">Novo tipo</h2>
        <input className="input" name="name" placeholder="Nome" required />
        <input className="input" name="slug" placeholder="slug" required />
        <input className="input" name="durationMin" type="number" defaultValue={40} />
        <input className="input" name="price" type="number" step="0.01" defaultValue={0} />
        <button className="btn btn-primary">Criar</button>
      </form>
    </AdminShell>
  );
}
