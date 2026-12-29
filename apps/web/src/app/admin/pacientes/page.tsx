import Link from "next/link";
import { UserRound, Search, ArrowRight, MessageSquare, Stethoscope } from "lucide-react";
import { AdminShell } from "@/components/admin-shell";
import { EmptyState, InlineNotice, PageHeader, StatusBadge } from "@/components/admin/ui";
import { prisma, listActiveProfessionals } from "@apnutri/db";
import { requireReceptionAccess } from "@/lib/session";
import { isSecretaryRole } from "@/lib/rbac";
import { getSettings } from "@/lib/settings";
import { getInitials } from "@/lib/admin-labels";
import { EditBasicPatientButton, RegisterBasicPatientModal } from "./ui";

export const dynamic = "force-dynamic";

export default async function PacientesPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string; erro?: string; profissional?: string }>;
}) {
  const session = await requireReceptionAccess();
  const isAdmin = session.role === "ADMIN";
  const isSecretary = isSecretaryRole(session.role);
  const { q = "", erro, profissional } = await searchParams;
  const trimmedQ = q.trim();

  const [activeProfessionals, settings] = await Promise.all([
    listActiveProfessionals(),
    getSettings(),
  ]);

  const sharePatientsAcrossClinic = Boolean(settings.integrations.sharePatientsAcrossClinic);
  const professionalOptions = activeProfessionals.map((p) => ({ id: p.id, name: p.name }));
  const professionalNameById = new Map(activeProfessionals.map((p) => [p.id, p.name]));

  const where: Record<string, unknown> = {
    role: "PATIENT",
    deletedAt: null,
  };

  if (session.role === "NUTRITIONIST" && !sharePatientsAcrossClinic) {
    where.OR = [
      { profile: { is: null } },
      { profile: { primaryNutritionistId: null } },
      { profile: { primaryNutritionistId: session.user.id } },
    ];
  } else if ((isAdmin || isSecretary) && profissional && profissional !== "all") {
    where.profile = { primaryNutritionistId: profissional };
  }

  if (trimmedQ) {
    const searchCondition = {
      OR: [
        { name: { contains: trimmedQ, mode: "insensitive" } },
        { email: { contains: trimmedQ, mode: "insensitive" } },
        { phone: { contains: trimmedQ } },
      ],
    };
    if (where.OR) {
      where.AND = [{ OR: where.OR }, searchCondition];
      delete where.OR;
    } else {
      where.OR = searchCondition.OR;
    }
  }

  const list = await prisma.user.findMany({
    where,
    select: {
      id: true,
      name: true,
      email: true,
      phone: true,
      profile: {
        select: {
          primaryNutritionistId: true,
        },
      },
      _count: isSecretary
        ? { select: { appointments: true } }
        : { select: { appointments: true, mealPlans: true, measurements: true } },
    },
    orderBy: { createdAt: "desc" },
    take: 60,
  });

  return (
    <AdminShell>
      <PageHeader
        title="Pacientes"
        description={
          isSecretary
            ? "Diretório básico de pacientes para agendamento, contato e atribuição de profissional (sem dados clínicos)."
            : "Acesse o prontuário nutricional, medidas, cálculos energéticos, planos alimentares e diário de cada paciente."
        }
        breadcrumbs={[{ label: "Painel", href: "/admin" }, { label: "Pacientes" }]}
        actions={
          <RegisterBasicPatientModal
            professionals={professionalOptions}
            defaultNutritionistId={
              session.role === "NUTRITIONIST" ? session.user.id : activeProfessionals[0]?.id ?? null
            }
          />
        }
      />

      {erro === "restrito" && (
        <div className="mb-5">
          <InlineNotice tone="warning" title="Acesso restrito ao prontuário">
            Este paciente está vinculado a outro profissional da clínica.
          </InlineNotice>
        </div>
      )}

      {(isAdmin || isSecretary) && activeProfessionals.length > 1 && (
        <div className="mb-4 flex flex-wrap items-center gap-2">
          <span className="inline-flex items-center gap-1 text-xs font-semibold text-[var(--muted)] mr-1">
            <Stethoscope className="h-3.5 w-3.5" />
            Profissional:
          </span>
          <Link
            href={trimmedQ ? `/admin/pacientes?q=${encodeURIComponent(trimmedQ)}` : "/admin/pacientes"}
            className={`rounded-full px-3 py-1 text-xs font-semibold transition ${
              !profissional || profissional === "all"
                ? "bg-[var(--brand)] text-white shadow-sm"
                : "border border-[color-mix(in_oklab,var(--ink)_10%,transparent)] bg-[var(--surface)] text-[var(--ink)] hover:bg-white"
            }`}
          >
            Todos
          </Link>
          {activeProfessionals.map((prof) => (
            <Link
              key={prof.id}
              href={`/admin/pacientes?profissional=${prof.id}${trimmedQ ? `&q=${encodeURIComponent(trimmedQ)}` : ""}`}
              className={`rounded-full px-3 py-1 text-xs font-semibold transition ${
                profissional === prof.id
                  ? "bg-[var(--brand)] text-white shadow-sm"
                  : "border border-[color-mix(in_oklab,var(--ink)_10%,transparent)] bg-[var(--surface)] text-[var(--ink)] hover:bg-white"
              }`}
            >
              {prof.name}
            </Link>
          ))}
        </div>
      )}

      <form className="card mb-5 flex flex-wrap items-center gap-2 p-4" method="get">
        {profissional && profissional !== "all" && (
          <input type="hidden" name="profissional" value={profissional} />
        )}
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
              : "Pacientes cadastrados pelo site ou pela recepção aparecerão aqui."
          }
          action={
            trimmedQ
              ? { label: "Limpar busca", href: "/admin/pacientes" }
              : undefined
          }
        />
      ) : (
        <div className="grid gap-3 md:grid-cols-2">
          {list.map((u) => {
            const assignedNutritionistName = u.profile?.primaryNutritionistId
              ? professionalNameById.get(u.profile.primaryNutritionistId) || null
              : null;
            const counts = u._count as { appointments: number; mealPlans?: number; measurements?: number };

            if (isSecretary) {
              return (
                <div
                  key={u.id}
                  className="card flex flex-wrap items-center justify-between gap-3 p-4"
                >
                  <div className="flex min-w-0 flex-1 items-center gap-3">
                    <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[color-mix(in_oklab,var(--brand)_14%,transparent)] text-xs font-bold text-[var(--brand)]">
                      {getInitials(u.name)}
                    </div>
                    <div className="min-w-0">
                      <p className="truncate font-semibold text-sm text-[var(--ink)]">{u.name}</p>
                      <p className="truncate text-xs text-[var(--muted)]">
                        {u.email}
                        {u.phone ? ` · ${u.phone}` : ""}
                      </p>
                      <div className="mt-1 flex flex-wrap items-center gap-1.5 text-[11px] text-[var(--muted)]">
                        <span>{counts.appointments} consulta(s)</span>
                        {assignedNutritionistName && (
                          <StatusBadge tone="info">{assignedNutritionistName}</StatusBadge>
                        )}
                      </div>
                    </div>
                  </div>
                  <EditBasicPatientButton
                    patient={{
                      id: u.id,
                      name: u.name,
                      email: u.email,
                      phone: u.phone,
                      primaryNutritionistId: u.profile?.primaryNutritionistId ?? null,
                    }}
                    professionals={professionalOptions}
                  />
                </div>
              );
            }

            return (
              <div
                key={u.id}
                className="card flex items-center justify-between gap-3 p-4 transition hover:border-[color-mix(in_oklab,var(--brand)_35%,transparent)]"
              >
                <Link href={`/admin/pacientes/${u.id}`} className="flex min-w-0 flex-1 items-center gap-3">
                  <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[color-mix(in_oklab,var(--brand)_14%,transparent)] text-xs font-bold text-[var(--brand)]">
                    {getInitials(u.name)}
                  </div>
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <p className="truncate font-semibold text-sm text-[var(--ink)]">{u.name}</p>
                      {assignedNutritionistName && activeProfessionals.length > 1 && (
                        <StatusBadge tone="info">{assignedNutritionistName}</StatusBadge>
                      )}
                    </div>
                    <p className="truncate text-xs text-[var(--muted)]">
                      {u.email}
                      {u.phone ? ` · ${u.phone}` : ""}
                    </p>
                    <p className="mt-1 text-[11px] text-[var(--muted)]">
                      {counts.appointments} consulta(s) · {counts.mealPlans ?? 0} plano(s) · {counts.measurements ?? 0}{" "}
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
            );
          })}
        </div>
      )}
    </AdminShell>
  );
}
