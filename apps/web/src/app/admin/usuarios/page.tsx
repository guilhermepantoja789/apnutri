import Link from "next/link";
import { Users, Shield, UserRound, UserX, Lock, Search, ArrowRight, Stethoscope } from "lucide-react";
import { prisma } from "@apnutri/db";
import { AdminShell } from "@/components/admin-shell";
import { EmptyState, InlineNotice, PageHeader, StatCard, StatusBadge } from "@/components/admin/ui";
import { getInitials, getStatusMeta, ROLE_META, type AppRole } from "@/lib/admin-labels";
import { requireAdmin } from "@/lib/session";
import { CreateUserModal } from "./ui";

export const dynamic = "force-dynamic";

export default async function AdminUsuariosPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string; role?: string; status?: string; new?: string; deleted?: string }>;
}) {
  await requireAdmin();
  const { q = "", role = "all", status = "active", new: newParam, deleted } = await searchParams;
  const trimmedQ = q.trim();

  const where: Record<string, unknown> = {};
  if (role === "ADMIN" || role === "NUTRITIONIST" || role === "SECRETARY" || role === "PATIENT") where.role = role;
  if (status === "active") where.deletedAt = null;
  else if (status === "disabled") where.deletedAt = { not: null };

  if (trimmedQ) {
    where.OR = [
      { name: { contains: trimmedQ, mode: "insensitive" } },
      { email: { contains: trimmedQ, mode: "insensitive" } },
      { phone: { contains: trimmedQ } },
    ];
  }

  const [users, totalUsers, adminsCount, nutritionistsCount, secretariesCount, activePatientsCount, disabledCount, with2faCount] =
    await Promise.all([
      prisma.user.findMany({
        where,
        orderBy: [{ deletedAt: "asc" }, { createdAt: "desc" }],
        take: 100,
        include: {
          _count: {
            select: {
              appointments: true,
              mealPlans: true,
              sessions: true,
              measurements: true,
            },
          },
        },
      }),
      prisma.user.count(),
      prisma.user.count({ where: { role: "ADMIN", deletedAt: null } }),
      prisma.user.count({ where: { role: "NUTRITIONIST", deletedAt: null } }),
      prisma.user.count({ where: { role: "SECRETARY", deletedAt: null } }),
      prisma.user.count({ where: { role: "PATIENT", deletedAt: null } }),
      prisma.user.count({ where: { deletedAt: { not: null } } }),
      prisma.user.count({ where: { deletedAt: null, twoFactorEnabled: true } }),
    ]);

  const defaultOpenModal =
    newParam === "1" ||
    newParam === "patient" ||
    newParam === "nutritionist" ||
    newParam === "secretary" ||
    newParam === "admin";
  const defaultModalRole: AppRole =
    newParam === "admin"
      ? "ADMIN"
      : newParam === "nutritionist"
        ? "NUTRITIONIST"
        : newParam === "secretary"
          ? "SECRETARY"
          : "PATIENT";
  const hasFilters = Boolean(trimmedQ || role !== "all" || status !== "active");

  return (
    <AdminShell>
      <PageHeader
        title="Gestão de Usuários"
        description="Gerencie contas de administradores, nutricionistas, secretárias e pacientes, permissões, segurança (senha, sessões, 2FA) e dependências vinculadas."
        breadcrumbs={[{ label: "Painel", href: "/admin" }, { label: "Usuários" }]}
        actions={<CreateUserModal defaultOpen={defaultOpenModal} defaultRole={defaultModalRole} />}
      />

      {deleted === "1" && (
        <InlineNotice tone="success" title="Usuário excluído permanentemente" className="mb-5">
          A conta e suas dependências diretas foram removidas com segurança e a ação foi registrada no log de auditoria.
        </InlineNotice>
      )}

      {/* KPIs */}
      <div className="mb-6 grid gap-3 sm:grid-cols-2 lg:grid-cols-6">
        <StatCard label="Total de contas" value={totalUsers} icon={<Users className="h-4 w-4" />} />
        <StatCard label="Administradores" value={adminsCount} hint="Ativos" icon={<Shield className="h-4 w-4" />} tone="brand" />
        <StatCard label="Nutricionistas" value={nutritionistsCount} hint={`${secretariesCount} secretária(s)`} icon={<Stethoscope className="h-4 w-4" />} />
        <StatCard label="Pacientes ativos" value={activePatientsCount} icon={<UserRound className="h-4 w-4" />} />
        <StatCard
          label="Desativados"
          value={disabledCount}
          hint="Soft delete"
          icon={<UserX className="h-4 w-4" />}
          tone={disabledCount > 0 ? "warning" : "default"}
        />
        <StatCard label="Com 2FA ativo" value={with2faCount} icon={<Lock className="h-4 w-4" />} />
      </div>

      {/* Filters */}
      <form className="card mb-5 grid gap-3 p-4 md:grid-cols-[1fr_180px_180px_auto]" method="get">
        <div className="relative">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--muted)]" />
          <input
            className="input !pl-9"
            name="q"
            defaultValue={trimmedQ}
            placeholder="Buscar por nome, e-mail ou WhatsApp…"
          />
        </div>
        <select name="role" defaultValue={role} className="input">
          <option value="all">Todos os papéis</option>
          <option value="ADMIN">Administradores</option>
          <option value="NUTRITIONIST">Nutricionistas</option>
          <option value="SECRETARY">Secretárias</option>
          <option value="PATIENT">Pacientes</option>
        </select>
        <select name="status" defaultValue={status} className="input">
          <option value="active">Somente ativos</option>
          <option value="disabled">Desativados</option>
          <option value="all">Todos os status</option>
        </select>
        <div className="flex gap-2">
          <button type="submit" className="btn btn-primary btn-sm">
            Filtrar
          </button>
          {hasFilters && (
            <Link href="/admin/usuarios" className="btn btn-ghost btn-sm">
              Limpar
            </Link>
          )}
        </div>
      </form>

      {/* Users list */}
      {users.length === 0 ? (
        <EmptyState
          icon={<Users className="h-6 w-6" />}
          title={hasFilters ? "Nenhum usuário encontrado para este filtro" : "Nenhum usuário cadastrado"}
          description={
            hasFilters
              ? "Tente limpar a busca ou alternar os filtros de papel e status para visualizar outras contas."
              : "Aqui ficam listados todos os administradores e pacientes da aplicação com acesso ao gerenciamento completo."
          }
          action={hasFilters ? { label: "Limpar filtros", href: "/admin/usuarios" } : <CreateUserModal />}
        />
      ) : (
        <>
          {/* Mobile card list (zero horizontal table scroll) */}
          <div className="space-y-3 md:hidden">
            {users.map((u) => {
              const roleMeta = getStatusMeta(ROLE_META, u.role);
              const isDisabled = Boolean(u.deletedAt);
              return (
                <div key={u.id} className="card p-4 space-y-3">
                  <div className="flex items-start gap-3">
                    <div
                      className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-xs font-bold ${
                        isDisabled
                          ? "bg-stone-200 text-stone-600"
                          : u.role === "ADMIN"
                            ? "bg-[var(--brand)] text-white"
                            : u.role === "NUTRITIONIST"
                              ? "bg-emerald-700 text-white"
                              : u.role === "SECRETARY"
                                ? "bg-amber-600 text-white"
                                : "bg-[color-mix(in_oklab,var(--accent)_18%,transparent)] text-[var(--accent)]"
                      }`}
                    >
                      {getInitials(u.name)}
                    </div>
                    <div className="min-w-0 flex-1">
                      <Link
                        href={`/admin/usuarios/${u.id}`}
                        className="block truncate font-semibold text-sm text-[var(--ink)]"
                      >
                        {u.name}
                      </Link>
                      <p className="truncate text-xs text-[var(--muted)]">
                        {u.email}
                        {u.phone ? ` · ${u.phone}` : ""}
                      </p>
                      <div className="mt-2 flex flex-wrap items-center gap-1.5">
                        <StatusBadge tone={roleMeta.tone}>{roleMeta.label}</StatusBadge>
                        <StatusBadge tone={isDisabled ? "danger" : "success"} dot>
                          {isDisabled ? "Desativado" : "Ativo"}
                        </StatusBadge>
                        {u.twoFactorEnabled && <StatusBadge tone="info">2FA</StatusBadge>}
                      </div>
                    </div>
                  </div>
                  <div className="flex items-center justify-between gap-2 border-t border-[color-mix(in_oklab,var(--ink)_7%,transparent)] pt-3 text-xs text-[var(--muted)]">
                    <span>
                      {u._count.appointments} cons. · {u._count.mealPlans} plano(s)
                    </span>
                    <div className="flex items-center gap-1.5">
                      {u.role === "PATIENT" && !isDisabled && (
                        <Link
                          href={`/admin/pacientes/${u.id}`}
                          className="btn btn-outline btn-sm !px-2.5 text-xs"
                        >
                          <Stethoscope className="h-3.5 w-3.5" />
                          Prontuário
                        </Link>
                      )}
                      <Link
                        href={`/admin/usuarios/${u.id}`}
                        className="btn btn-ghost btn-sm !px-2.5 text-xs"
                      >
                        Gerenciar
                        <ArrowRight className="h-3.5 w-3.5" />
                      </Link>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>

          {/* Desktop data table */}
          <div className="card hidden overflow-hidden md:block">
            <div className="overflow-x-auto">
              <table className="w-full min-w-[760px] text-left text-sm">
              <thead className="border-b border-[color-mix(in_oklab,var(--ink)_8%,transparent)] bg-[var(--paper)]/60 text-xs uppercase tracking-wider text-[var(--muted)]">
                <tr>
                  <th className="px-4 py-3 font-semibold">Usuário</th>
                  <th className="px-4 py-3 font-semibold">Papel & Status</th>
                  <th className="px-4 py-3 font-semibold">Dependências</th>
                  <th className="px-4 py-3 font-semibold">Cadastro</th>
                  <th className="px-4 py-3 text-right font-semibold">Ações</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[color-mix(in_oklab,var(--ink)_6%,transparent)]">
                {users.map((u) => {
                  const roleMeta = getStatusMeta(ROLE_META, u.role);
                  const isDisabled = Boolean(u.deletedAt);
                  return (
                    <tr key={u.id} className="transition hover:bg-[var(--paper)]/40">
                      <td className="px-4 py-3.5">
                        <div className="flex items-center gap-3">
                          <div
                            className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-xs font-bold ${
                              isDisabled
                                ? "bg-stone-200 text-stone-600"
                                : u.role === "ADMIN"
                                  ? "bg-[var(--brand)] text-white"
                                  : u.role === "NUTRITIONIST"
                                    ? "bg-emerald-700 text-white"
                                    : u.role === "SECRETARY"
                                      ? "bg-amber-600 text-white"
                                      : "bg-[color-mix(in_oklab,var(--accent)_18%,transparent)] text-[var(--accent)]"
                            }`}
                          >
                            {getInitials(u.name)}
                          </div>
                          <div className="min-w-0">
                            <Link
                              href={`/admin/usuarios/${u.id}`}
                              className="block truncate font-semibold text-[var(--ink)] hover:text-[var(--brand)] hover:underline"
                            >
                              {u.name}
                            </Link>
                            <p className="truncate text-xs text-[var(--muted)]">
                              {u.email}
                              {u.phone ? ` · ${u.phone}` : ""}
                            </p>
                          </div>
                        </div>
                      </td>
                      <td className="px-4 py-3.5">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <StatusBadge tone={roleMeta.tone}>{roleMeta.label}</StatusBadge>
                          <StatusBadge tone={isDisabled ? "danger" : "success"} dot>
                            {isDisabled ? "Desativado" : "Ativo"}
                          </StatusBadge>
                          {u.twoFactorEnabled && <StatusBadge tone="info">2FA</StatusBadge>}
                        </div>
                      </td>
                      <td className="px-4 py-3.5 text-xs text-[var(--muted)]">
                        <p>
                          {u._count.appointments} consulta(s) · {u._count.mealPlans} plano(s)
                        </p>
                        <p className="mt-0.5">
                          {u._count.measurements} medida(s) · {u._count.sessions} sessão(ões) ativa(s)
                        </p>
                      </td>
                      <td className="px-4 py-3.5 text-xs text-[var(--muted)]">
                        {u.createdAt.toLocaleDateString("pt-BR")}
                      </td>
                      <td className="px-4 py-3.5 text-right">
                        <div className="inline-flex items-center gap-2">
                          {u.role === "PATIENT" && !isDisabled && (
                            <Link
                              href={`/admin/pacientes/${u.id}`}
                              className="inline-flex items-center gap-1 rounded-lg border border-[color-mix(in_oklab,var(--ink)_10%,transparent)] bg-white px-2.5 py-1.5 text-xs font-medium text-[var(--ink)] hover:bg-[var(--paper)]"
                              title="Abrir prontuário clínico"
                            >
                              <Stethoscope className="h-3.5 w-3.5" />
                              Prontuário
                            </Link>
                          )}
                          <Link
                            href={`/admin/usuarios/${u.id}`}
                            className="inline-flex items-center gap-1 rounded-lg bg-[color-mix(in_oklab,var(--brand)_12%,transparent)] px-2.5 py-1.5 text-xs font-semibold text-[var(--brand)] hover:bg-[color-mix(in_oklab,var(--brand)_20%,transparent)]"
                          >
                            Gerenciar
                            <ArrowRight className="h-3.5 w-3.5" />
                          </Link>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          </div>
        </>
      )}
    </AdminShell>
  );
}
