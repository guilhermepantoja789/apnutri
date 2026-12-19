import { AdminShell } from "@/components/admin-shell";
import { prisma, minutesToLabel } from "@apnutri/db";
import { requireAdmin } from "@/lib/session";
import { deleteAvailability, saveAvailability, saveBlock } from "@/app/admin/actions";

const days = ["Dom", "Seg", "Ter", "Qua", "Qui", "Sex", "Sáb"];

export default async function DisponibilidadePage() {
  await requireAdmin();
  const rules = await prisma.availabilityRule.findMany({ orderBy: [{ weekday: "asc" }, { startMin: "asc" }] });
  const blocks = await prisma.blockedSlot.findMany({ orderBy: { start: "asc" }, take: 40 });
  return (
    <AdminShell>
      <h1 className="font-heading text-4xl">Horários</h1>
      <form action={saveAvailability} className="card mt-6 grid gap-3 p-6 md:grid-cols-4">
        <select name="weekday" className="input">
          {days.map((d, i) => (
            <option key={d} value={i}>
              {d}
            </option>
          ))}
        </select>
        <input className="input" name="startMin" placeholder="Início em minutos (ex. 480)" defaultValue="480" />
        <input className="input" name="endMin" placeholder="Fim (ex. 1080)" defaultValue="1080" />
        <button className="btn btn-primary">Adicionar faixa</button>
      </form>
      <div className="mt-4 space-y-2">
        {rules.map((r) => (
          <form key={r.id} action={deleteAvailability} className="card flex items-center justify-between p-4">
            <p>
              {days[r.weekday]} · {minutesToLabel(r.startMin)}–{minutesToLabel(r.endMin)}
            </p>
            <input type="hidden" name="id" value={r.id} />
            <button className="btn btn-ghost">Remover</button>
          </form>
        ))}
      </div>
      <form action={saveBlock} className="card mt-8 grid gap-3 p-6">
        <h2 className="font-heading text-2xl">Bloqueio</h2>
        <input className="input" type="datetime-local" name="start" required />
        <input className="input" type="datetime-local" name="end" required />
        <input className="input" name="reason" placeholder="Motivo" />
        <button className="btn btn-primary">Bloquear</button>
      </form>
      <ul className="mt-4 text-sm text-[var(--muted)]">
        {blocks.map((b) => (
          <li key={b.id}>
            {b.start.toLocaleString("pt-BR")} → {b.end.toLocaleString("pt-BR")} · {b.reason} ({b.source})
          </li>
        ))}
      </ul>
    </AdminShell>
  );
}
