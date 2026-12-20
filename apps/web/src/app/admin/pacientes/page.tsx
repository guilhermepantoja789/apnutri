import Link from "next/link";
import { UserRound, Search, UserPlus, ArrowRight, MessageSquare } from "lucide-react";
import { AdminShell } from "@/components/admin-shell";
import { EmptyState, PageHeader } from "@/components/admin/ui";
import { prisma } from "@apnutri/db";
import { requireStaff } from "@/lib/session";
import { getInitials } from "@/lib/admin-labels";

export const dynamic = "force-dynamic";

export default async function PacientesPage({ searchParams }: { searchParams: Promise<{ q?: string }> }) {
  const session = await requireStaff();
  const isAdmin = session.role === "ADMIN";
  const { q = "" } = await searchParams;
  const trimmedQ = q.trim();

  const list = await prisma.user.findMany({
    where: {
      role: "PATIENT",
      deletedAt: null,
      ...(trimmedQ
        ? {
            OR: [
              { name: { contains: trimmedQ, mode: "insensitive" } },
              { email: { contains: trimmedQ, mode: "insensitive" } },
              { phone: { contains: trimmedQ } },
            ],
          }
        : {}),
    },
    include: {
      _count: { select: { appointments: true, mealPlans: true, measurements: true } },
    },
    orderBy: { createdAt: "desc" },
    take: 60,
  });

  return (
    <AdminShell>
      <PageHeader
        title="Pacientes"
        description="Acesse o prontuário nutricional, medidas, cálculos energéticos, planos alimentares e diário de cada paciente."
        breadcrumbs={[{ label: "Painel", href: "/admin" }, { label: "Pacientes" }]}
        actions={
          isAdmin ? (
            <Link href="/admin/usuarios?new=patient" className="btn btn-primary btn-sm">
              <UserPlus className="h-4 w-4" />
              Novo paciente
            </Link>
          ) : null
        }
      />

      <form className="card mb-5 flex flex-wrap items-center gap-2 p-4" method="get">
        <div className="relative flex-1 min-w-[220px]">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--muted)]" />
          <input
            className="input !pl-9"
            name="q"
            defaultValue={trimmedQ}
            placeholder="Buscar paciente por nome, e-mail ou WhatsApp…"
          />
        </div>
        <button type="submit" className="btn btn-primary btn-sm">
          Buscar
        </button>
        {trimmedQ && (
          <Link href="/admin/pacientes" className="btn btn-ghost btn-sm">
            Limpar
          </Link>
        )}
      </form>

      {list.length === 0 ? (
        <EmptyState
          icon={<UserRound className="h-6 w-6" />}
          title={trimmedQ ? `Nenhum paciente encontrado para "${trimmedQ}"` : "Nenhum paciente cadastrado ainda"}
          description={
            trimmedQ
              ? "Tente buscar por outro nome, e-mail ou telefone, ou limpe o filtro."
              : "Pacientes cadastrados pelo site ou criados manualmente no painel de usuários aparecerão aqui para acesso ao prontuário completo."
          }
          action={
            trimmedQ
              ? { label: "Limpar busca", href: "/admin/pacientes" }
              : isAdmin
                ? { label: "Cadastrar primeiro paciente", href: "/admin/usuarios?new=patient" }
                : undefined
          }
        />
      ) : (
        <div className="grid gap-3 md:grid-cols-2">
          {list.map((u) => (
            <div
              key={u.id}
              className="card flex items-center justify-between gap-3 p-4 transition hover:border-[color-mix(in_oklab,var(--brand)_35%,transparent)]"
            >
              <Link href={`/admin/pacientes/${u.id}`} className="flex min-w-0 flex-1 items-center gap-3">
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[color-mix(in_oklab,var(--brand)_14%,transparent)] text-xs font-bold text-[var(--brand)]">
                  {getInitials(u.name)}
                </div>
                <div className="min-w-0">
                  <p className="truncate font-semibold text-sm text-[var(--ink)]">{u.name}</p>
                  <p className="truncate text-xs text-[var(--muted)]">
                    {u.email}
                    {u.phone ? ` · ${u.phone}` : ""}
                  </p>
                  <p className="mt-1 text-[11px] text-[var(--muted)]">
                    {u._count.appointments} consulta(s) · {u._count.mealPlans} plano(s) · {u._count.measurements}{" "}
                    medida(s)
                  </p>
                </div>
              </Link>
              <div className="flex shrink-0 items-center gap-1.5">
                <Link
                  href={`/admin/mensagens?patientId=${u.id}`}
                  className="rounded-xl p-2 text-[var(--muted)] hover:bg-[var(--paper)] hover:text-[var(--brand)]"
                  title="Abrir chat 1:1"
                >
                  <MessageSquare className="h-4 w-4" />
                </Link>
                <Link
                  href={`/admin/pacientes/${u.id}`}
                  className="inline-flex items-center gap-1 rounded-xl bg-[color-mix(in_oklab,var(--brand)_10%,transparent)] px-3 py-1.5 text-xs font-semibold text-[var(--brand)] hover:bg-[color-mix(in_oklab,var(--brand)_18%,transparent)]"
                >
                  Prontuário
                  <ArrowRight className="h-3.5 w-3.5" />
                </Link>
              </div>
            </div>
          ))}
        </div>
      )}
    </AdminShell>
  );
}
