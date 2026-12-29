import Link from "next/link";
import {
  CalendarDays,
  QrCode,
  Clock3,
  Users,
  MessageSquare,
  ShieldCheck,
  ArrowRight,
  UserPlus,
  Newspaper,
  CheckCircle2,
  AlertTriangle,
  Stethoscope,
  CalendarClock,
  UserRound,
} from "lucide-react";
import { AdminShell } from "@/components/admin-shell";
import { EmptyState, PageHeader, SectionCard, StatCard, StatusBadge } from "@/components/admin/ui";
import { prisma, formatWhen } from "@apnutri/db";
import { requireReceptionAccess } from "@/lib/session";
import { isSecretaryRole } from "@/lib/rbac";
import { getSystemDiagnostics } from "@/lib/setup-diagnostics";
import {
  APPOINTMENT_STATUS_META,
  getStatusMeta,
  PAYMENT_STATUS_META,
  shouldShowPaymentBadge,
} from "@/lib/admin-labels";

export const dynamic = "force-dynamic";

export default async function AdminHome() {
  const session = await requireReceptionAccess();
  const isAdmin = session.role === "ADMIN";
  const isSecretary = isSecretaryRole(session.role);

  const [
    upcoming,
    pendingPix,
    wait,
    patients,
    totalUsers,
    unreadAgg,
    nextAppointments,
    diagnostics,
  ] = await Promise.all([
    prisma.appointment.count({
      where: { start: { gte: new Date() }, status: { in: ["SCHEDULED", "CONFIRMED"] } },
    }),
    prisma.appointment.count({
      where: {
        status: { not: "CANCELLED" },
        OR: [
          { paymentStatus: "SUBMITTED" },
          { paymentStatus: { in: ["PENDING", "REJECTED"] }, pixPayload: { not: null } },
        ],
      },
    }),
    prisma.waitlistEntry.count({ where: { status: "ACTIVE" } }),
    prisma.user.count({ where: { role: "PATIENT", deletedAt: null } }),
    isAdmin ? prisma.user.count({ where: { deletedAt: null } }) : Promise.resolve(0),
    isSecretary
      ? Promise.resolve({ _sum: { unreadByAdmin: 0 } })
      : prisma.directThread.aggregate({ _sum: { unreadByAdmin: true } }),
    prisma.appointment.findMany({
      where: { start: { gte: new Date() }, status: { in: ["REQUESTED", "SCHEDULED", "CONFIRMED"] } },
      include: {
        patient: { select: { id: true, name: true } },
        nutritionist: { select: { id: true, name: true } },
        type: true,
      },
      orderBy: { start: "asc" },
      take: 6,
    }),
    isAdmin ? getSystemDiagnostics(session.user.id) : Promise.resolve(null),
  ]);

  const unreadMessages = unreadAgg._sum.unreadByAdmin || 0;
  const pendingEssential = diagnostics ? diagnostics.checks.filter((c) => c.required && c.status !== "ok") : [];

  const quickActions = isAdmin
    ? [
        { href: "/admin/setup", label: "Verificar Setup & Saúde", sub: "Banco, Redis, IA, canais", icon: ShieldCheck },
        { href: "/admin/usuarios", label: "Gerenciar Usuários", sub: "Contas, papéis, sessões", icon: Users },
        { href: "/admin/pix", label: "Configurar Pix", sub: "Chave e QR Code EMV", icon: QrCode },
        { href: "/admin/feed", label: "Feed & Cardápio", sub: "Acervo de pratos e dicas", icon: Newspaper },
      ]
    : isSecretary
      ? [
          { href: "/admin/agenda", label: "Abrir Agenda", sub: "Agendar, remarcar e dar baixa Pix", icon: CalendarDays },
          { href: "/admin/espera", label: "Lista de Espera", sub: "Gerenciar fila de vagas", icon: Clock3 },
          { href: "/admin/pacientes", label: "Cadastro de Pacientes", sub: "Contatos e profissional", icon: UserRound },
          { href: "/admin/disponibilidade", label: "Horários & Bloqueios", sub: "Faixas por profissional", icon: CalendarClock },
        ]
      : [
          { href: "/admin/agenda", label: "Abrir Agenda", sub: "Consultas e confirmações", icon: CalendarDays },
          { href: "/admin/pacientes", label: "Prontuários", sub: "Medidas, metas e planos", icon: Stethoscope },
          { href: "/admin/mensagens", label: "Mensagens 1:1", sub: "Responder pacientes", icon: MessageSquare },
          { href: "/admin/feed", label: "Feed & Cardápio", sub: "Acervo de pratos e dicas", icon: Newspaper },
        ];

  return (
    <AdminShell>
      <PageHeader
        title={isAdmin ? "Painel Administrativo" : isSecretary ? "Painel de Recepção" : "Painel Clínico"}
        description={
          isAdmin
            ? "Visão geral da saúde da aplicação, gestão de usuários e operação diária da clínica."
            : isSecretary
              ? "Gestão operacional de agenda, confirmações, lista de espera, cadastros básicos e recebimentos Pix."
              : "Visão geral da agenda, pacientes, prontuários e mensagens da clínica."
        }
        actions={
          isAdmin && diagnostics ? (
            <>
              <Link href="/admin/setup" className="btn btn-ghost btn-sm">
                <ShieldCheck className="h-4 w-4" />
                Setup ({diagnostics.summary.readinessPct}%)
              </Link>
              <Link href="/admin/usuarios?new=1" className="btn btn-primary btn-sm">
                <UserPlus className="h-4 w-4" />
                Novo usuário
              </Link>
            </>
          ) : isSecretary ? (
            <Link href="/admin/agenda" className="btn btn-primary btn-sm">
              <CalendarDays className="h-4 w-4" />
              Abrir Agenda
            </Link>
          ) : (
            <Link href="/admin/pacientes" className="btn btn-primary btn-sm">
              <Stethoscope className="h-4 w-4" />
              Ver pacientes
            </Link>
          )
        }
      />

      {/* Setup readiness banner (ADMIN only) */}
      {isAdmin && diagnostics && (
        pendingEssential.length > 0 ? (
          <div className="card mb-6 border-amber-200/90 bg-gradient-to-br from-amber-50/75 to-[var(--surface)] p-5">
            <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
              <div className="space-y-1.5">
                <div className="flex items-center gap-2">
                  <AlertTriangle className="h-4 w-4 text-amber-600" />
                  <p className="text-xs font-bold uppercase tracking-wider text-amber-900">
                    Setup da aplicação: {diagnostics.summary.readinessPct}% concluído
                  </p>
                </div>
                <h2 className="font-heading text-xl text-[var(--ink)]">
                  Faltam {pendingEssential.length} item(ns) essencial(is) para deixar tudo pronto
                </h2>
                <div className="flex flex-wrap gap-2 pt-1">
                  {pendingEssential.slice(0, 4).map((item) => (
                    <Link
                      key={item.id}
                      href={item.actionHref || "/admin/setup"}
                      className="inline-flex items-center gap-1 rounded-full border border-amber-200 bg-white px-3 py-1 text-xs font-medium text-amber-950 hover:border-amber-400"
                    >
                      {item.title}
                      <ArrowRight className="h-3 w-3" />
                    </Link>
                  ))}
                </div>
              </div>
              <Link href="/admin/setup" className="btn btn-primary btn-sm shrink-0">
                Abrir Central de Setup
                <ArrowRight className="h-4 w-4" />
              </Link>
            </div>
            <div className="mt-4 h-2 w-full overflow-hidden rounded-full bg-amber-950/10">
              <div
                className="h-full rounded-full bg-[var(--brand)] transition-all"
                style={{ width: `${diagnostics.summary.readinessPct}%` }}
              />
            </div>
          </div>
        ) : (
          <div className="mb-6 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-emerald-200 bg-emerald-50/75 px-4 py-3 text-xs text-emerald-950">
            <div className="flex items-center gap-2 font-medium">
              <CheckCircle2 className="h-4 w-4 text-emerald-600" />
              Todos os {diagnostics.summary.essentialTotal} itens essenciais do sistema estão configurados e operacionais.
            </div>
            <Link href="/admin/setup" className="font-semibold text-emerald-800 hover:underline">
              Ver diagnóstico completo →
            </Link>
          </div>
        )
      )}

      {/* KPIs */}
      <div className={`grid gap-3 sm:grid-cols-2 ${isSecretary ? "lg:grid-cols-4" : "lg:grid-cols-5"}`}>
        {isAdmin ? (
          <StatCard
            label="Usuários ativos"
            value={totalUsers}
            hint={`${patients} paciente(s)`}
            icon={<Users className="h-4 w-4" />}
            href="/admin/usuarios"
            tone="brand"
          />
        ) : (
          <StatCard
            label="Pacientes ativos"
            value={patients}
            hint={isSecretary ? "Cadastro básico" : "Com prontuário"}
            icon={isSecretary ? <UserRound className="h-4 w-4" /> : <Stethoscope className="h-4 w-4" />}
            href="/admin/pacientes"
            tone="brand"
          />
        )}
        <StatCard
          label="Próximas consultas"
          value={upcoming}
          hint="Agendadas ou confirmadas"
          icon={<CalendarDays className="h-4 w-4" />}
          href="/admin/agenda"
        />
        <StatCard
          label="Pix pendente"
          value={pendingPix}
          hint={pendingPix > 0 ? "Aguardando baixa" : "Tudo em dia"}
          icon={<QrCode className="h-4 w-4" />}
          href="/admin/agenda?payment=pending"
          tone={pendingPix > 0 ? "warning" : "default"}
        />
        {!isSecretary && (
          <StatCard
            label="Mensagens 1:1"
            value={unreadMessages}
            hint={unreadMessages > 0 ? "Não lidas" : "Inbox em dia"}
            icon={<MessageSquare className="h-4 w-4" />}
            href="/admin/mensagens"
          />
        )}
        <StatCard
          label="Lista de espera"
          value={wait}
          hint="Aguardando vaga"
          icon={<Clock3 className="h-4 w-4" />}
          href="/admin/espera"
        />
      </div>

      {/* Main 2-column area */}
      <div className="mt-6 grid gap-6 lg:grid-cols-[1fr_320px]">
        <SectionCard
          title="Próximas Consultas"
          description="Atendimentos futuros agendados ou confirmados."
          actions={
            <Link href="/admin/agenda" className="btn btn-ghost btn-sm">
              Ver agenda completa
            </Link>
          }
        >
          {nextAppointments.length === 0 ? (
            <EmptyState
              compact
              icon={<CalendarDays className="h-5 w-5" />}
              title="Nenhuma consulta futura agendada"
              description="Assim que os pacientes agendarem pelo site ou WhatsApp, as próximas consultas aparecerão aqui com status e confirmação de pagamento."
              action={{ label: "Configurar horários", href: "/admin/disponibilidade" }}
              secondaryAction={!isSecretary ? { label: "Ver tipos de consulta", href: "/admin/tipos" } : undefined}
            />
          ) : (
            <div className="divide-y divide-[color-mix(in_oklab,var(--ink)_7%,transparent)]">
              {nextAppointments.map((a) => {
                const st = getStatusMeta(APPOINTMENT_STATUS_META, a.status);
                const pay = getStatusMeta(PAYMENT_STATUS_META, a.paymentStatus);
                const showPayBadge = shouldShowPaymentBadge({
                  status: a.status,
                  paymentStatus: a.paymentStatus,
                  pixPayload: a.pixPayload,
                });
                return (
                  <div key={a.id} className="flex flex-wrap items-center justify-between gap-3 py-3.5 first:pt-0 last:pb-0">
                    <div>
                      {isSecretary ? (
                        <p className="font-semibold text-sm text-[var(--ink)]">{a.patient.name}</p>
                      ) : (
                        <Link
                          href={`/admin/pacientes/${a.patientId}`}
                          className="font-semibold text-sm text-[var(--ink)] hover:text-[var(--brand)] hover:underline"
                        >
                          {a.patient.name}
                        </Link>
                      )}
                      <p className="text-xs text-[var(--muted)]">
                        {formatWhen(a.start)} · {a.type.name}
                        {a.nutritionist ? ` · ${a.nutritionist.name}` : ""}
                      </p>
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5">
                      <StatusBadge tone={st.tone}>{st.label}</StatusBadge>
                      {showPayBadge && <StatusBadge tone={pay.tone}>Pix: {pay.label}</StatusBadge>}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </SectionCard>

        <SectionCard title="Ações Rápidas" description="Atalhos mais usados no dia a dia.">
          <div className="space-y-2">
            {quickActions.map((item) => {
              const Icon = item.icon;
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  className="flex items-center justify-between gap-3 rounded-xl border border-[color-mix(in_oklab,var(--ink)_8%,transparent)] bg-[var(--paper)]/55 px-3.5 py-3 transition hover:border-[color-mix(in_oklab,var(--brand)_35%,transparent)] hover:bg-white"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-[color-mix(in_oklab,var(--brand)_12%,transparent)] text-[var(--brand)]">
                      <Icon className="h-4 w-4" />
                    </div>
                    <div className="min-w-0">
                      <p className="truncate text-xs font-semibold text-[var(--ink)]">{item.label}</p>
                      <p className="truncate text-[11px] text-[var(--muted)]">{item.sub}</p>
                    </div>
                  </div>
                  <ArrowRight className="h-3.5 w-3.5 shrink-0 text-[var(--muted)]" />
                </Link>
              );
            })}
          </div>
        </SectionCard>
      </div>
    </AdminShell>
  );
}
