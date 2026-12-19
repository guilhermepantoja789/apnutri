import { AdminShell } from "@/components/admin-shell";
import { prisma } from "@apnutri/db";
import { requireAdmin } from "@/lib/session";
import { saveFlow } from "@/app/admin/actions";
import { notFound } from "next/navigation";

export default async function FlowEditPage({ params }: { params: Promise<{ id: string }> }) {
  await requireAdmin();
  const { id } = await params;
  const flow = await prisma.flow.findUnique({ where: { id } });
  if (!flow) notFound();
  return (
    <AdminShell>
      <h1 className="font-heading text-4xl">{flow.name}</h1>
      <form action={saveFlow} className="card mt-6 grid gap-3 p-6">
        <input type="hidden" name="id" value={flow.id} />
        <input className="input" name="name" defaultValue={flow.name} />
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" name="active" defaultChecked={flow.active} /> Ativo
        </label>
        <textarea
          className="input min-h-[28rem] font-mono text-xs"
          name="definition"
          defaultValue={JSON.stringify(flow.definition, null, 2)}
        />
        <p className="text-sm text-[var(--muted)]">
          Nós: message, buttons, list, question, action, condition. Ações: list_appointment_types, list_available_days,
          list_slots, create_appointment, list_my_appointments, cancel_appointment, send_latest_plan, start_anamnesis,
          anamnesis_next, send_pix, join_waitlist, followup_next, goto_flow:slug.
        </p>
        <button className="btn btn-primary">Salvar fluxo</button>
      </form>
    </AdminShell>
  );
}
