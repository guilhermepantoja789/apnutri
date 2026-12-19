import { AdminShell } from "@/components/admin-shell";
import { prisma, formatWhen } from "@apnutri/db";
import { requireAdmin } from "@/lib/session";
import { LogoutButton } from "@/components/logout-button";

export default async function AdminHome() {
  await requireAdmin();
  const [upcoming, pendingPix, wait, patients] = await Promise.all([
    prisma.appointment.count({
      where: { start: { gte: new Date() }, status: { in: ["SCHEDULED", "CONFIRMED"] } },
    }),
    prisma.appointment.count({ where: { paymentStatus: { in: ["PENDING", "SUBMITTED"] } } }),
    prisma.waitlistEntry.count({ where: { status: "ACTIVE" } }),
    prisma.user.count({ where: { role: "PATIENT", deletedAt: null } }),
  ]);
  const next = await prisma.appointment.findMany({
    where: { start: { gte: new Date() }, status: { in: ["SCHEDULED", "CONFIRMED"] } },
    include: { patient: true, type: true },
    orderBy: { start: "asc" },
    take: 6,
  });
  return (
    <AdminShell>
      <div className="flex items-start justify-between">
        <h1 className="font-heading text-4xl">Painel</h1>
        <LogoutButton />
      </div>
      <div className="mt-6 grid gap-4 sm:grid-cols-4">
        {[
          ["Próximas", upcoming],
          ["Pix pendente", pendingPix],
          ["Espera", wait],
          ["Pacientes", patients],
        ].map(([l, n]) => (
          <div key={String(l)} className="card p-5">
            <p className="text-sm text-[var(--muted)]">{l}</p>
            <p className="font-heading text-3xl">{n}</p>
          </div>
        ))}
      </div>
      <h2 className="font-heading mt-10 text-2xl">Agenda</h2>
      <div className="mt-4 space-y-3">
        {next.map((a) => (
          <div key={a.id} className="card p-4">
            <p className="font-medium">
              {formatWhen(a.start)} · {a.patient.name}
            </p>
            <p className="text-sm text-[var(--muted)]">
              {a.type.name} · {a.status} · {a.paymentStatus}
            </p>
          </div>
        ))}
      </div>
    </AdminShell>
  );
}
