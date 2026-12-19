import { AdminShell } from "@/components/admin-shell";
import { prisma, formatWhen } from "@apnutri/db";
import { requireAdmin } from "@/lib/session";

export default async function EsperaAdmin() {
  await requireAdmin();
  const list = await prisma.waitlistEntry.findMany({
    include: { patient: true, type: true },
    orderBy: { createdAt: "asc" },
  });
  return (
    <AdminShell>
      <h1 className="font-heading text-4xl">Lista de espera</h1>
      <div className="mt-6 space-y-3">
        {list.map((w) => (
          <div key={w.id} className="card p-4">
            <p className="font-medium">
              {w.patient.name} · {w.type.name}
            </p>
            <p className="text-sm text-[var(--muted)]">
              {w.status} · desde {formatWhen(w.createdAt)}
              {w.offerExpiresAt ? ` · oferta até ${formatWhen(w.offerExpiresAt)}` : ""}
            </p>
          </div>
        ))}
      </div>
    </AdminShell>
  );
}
