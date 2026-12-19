import { AdminShell } from "@/components/admin-shell";
import { prisma } from "@apnutri/db";
import { requireAdmin } from "@/lib/session";
import Link from "next/link";

export default async function FluxosPage() {
  await requireAdmin();
  const flows = await prisma.flow.findMany({ orderBy: { name: "asc" } });
  return (
    <AdminShell>
      <h1 className="font-heading text-4xl">Fluxos</h1>
      <p className="mt-2 text-[var(--muted)]">O mesmo motor atende WhatsApp e o chat do site.</p>
      <div className="mt-6 grid gap-3">
        {flows.map((f) => (
          <Link key={f.id} href={`/admin/fluxos/${f.id}`} className="card p-4">
            <p className="font-medium">{f.name}</p>
            <p className="text-sm text-[var(--muted)]">
              {f.slug} · {f.trigger} · {f.active ? "ativo" : "off"}
            </p>
          </Link>
        ))}
      </div>
    </AdminShell>
  );
}
