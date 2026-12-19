import { AdminShell } from "@/components/admin-shell";
import { prisma } from "@apnutri/db";
import { requireAdmin } from "@/lib/session";
import Link from "next/link";

export default async function PacientesPage({ searchParams }: { searchParams: Promise<{ q?: string }> }) {
  await requireAdmin();
  const { q } = await searchParams;
  const list = await prisma.user.findMany({
    where: {
      role: "PATIENT",
      deletedAt: null,
      ...(q
        ? {
            OR: [
              { name: { contains: q, mode: "insensitive" } },
              { email: { contains: q, mode: "insensitive" } },
              { phone: { contains: q } },
            ],
          }
        : {}),
    },
    orderBy: { createdAt: "desc" },
    take: 50,
  });
  return (
    <AdminShell>
      <h1 className="font-heading text-4xl">Pacientes</h1>
      <form className="mt-4">
        <input className="input max-w-sm" name="q" defaultValue={q} placeholder="Buscar nome, e-mail ou WhatsApp" />
      </form>
      <div className="mt-6 space-y-2">
        {list.map((u) => (
          <Link key={u.id} href={`/admin/pacientes/${u.id}`} className="card block p-4 hover:bg-[var(--paper)]">
            <p className="font-medium">{u.name}</p>
            <p className="text-sm text-[var(--muted)]">
              {u.email} {u.phone ? `· ${u.phone}` : ""}
            </p>
          </Link>
        ))}
      </div>
    </AdminShell>
  );
}
