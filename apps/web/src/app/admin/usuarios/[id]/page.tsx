import Link from "next/link";
import { notFound } from "next/navigation";
import { Stethoscope, MessageSquare, MonitorSmartphone, Database, History } from "lucide-react";
import { prisma } from "@apnutri/db";
import { AdminShell } from "@/components/admin-shell";
import { EmptyState, PageHeader, SectionCard, StatusBadge } from "@/components/admin/ui";
import { getStatusMeta, ROLE_META } from "@/lib/admin-labels";
import { requireAdmin } from "@/lib/session";
import { revokeUserSession } from "../actions";
import { UserDetailsForms } from "./ui";

export const dynamic = "force-dynamic";

export default async function AdminUsuarioDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const session = await requireAdmin();
  const { id } = await params;

  const user = await prisma.user.findUnique({
    where: { id },
    include: {
      profile: { select: { withingsUserId: true } },
      googleCalendar: { select: { id: true, calendarId: true } },
      sessions: { orderBy: { createdAt: "desc" }, take: 20 },
      auditLogs: { orderBy: { createdAt: "desc" }, take: 15 },
      _count: {
        select: {
          appointments: true,
          waitlist: true,
          anamnesis: true,
          notes: true,
          authoredNotes: true,
          measurements: true,
          energyCalculations: true,
          goals: true,
          mealPlans: true,
          followUps: true,
          flowSessions: true,
          pushSubscriptions: true,
          paymentProofs: true,
          foodLogs: true,
          hydrationLogs: true,
          directMessages: true,
          feedPosts: true,
          feedComments: true,
          challengeParticipations: true,
          communityPosts: true,
          auditLogs: true,
        },
      },
    },
  });

  if (!user) notFound();

  const authoredOtherNotes = await prisma.clinicalNote.count({
    where: { authorId: user.id, NOT: { patientId: user.id } },
  });

  const roleMeta = getStatusMeta(ROLE_META, user.role);
  const isDisabled = Boolean(user.deletedAt);

  const dependencyCards = [
    { label: "Consultas", count: user._count.appointments, href: user.role === "PATIENT" ? `/admin/pacientes/${user.id}` : "/admin/agenda" },
    { label: "Planos alimentares", count: user._count.mealPlans, href: user.role === "PATIENT" ? `/admin/pacientes/${user.id}` : undefined },
    { label: "Medidas / BIA", count: user._count.measurements },
    { label: "Cálculos energéticos", count: user._count.energyCalculations },
    { label: "Metas", count: user._count.goals },
    { label: "Respostas de anamnese", count: user._count.anamnesis },
    { label: "Notas clínicas (paciente)", count: user._count.notes },
    { label: "Notas clínicas (autor)", count: user._count.authoredNotes },
    { label: "Diário alimentar", count: user._count.foodLogs },
    { label: "Registros de água", count: user._count.hydrationLogs },
    { label: "Follow-ups", count: user._count.followUps },
    { label: "Mensagens 1:1", count: user._count.directMessages, href: user.role === "PATIENT" ? `/admin/mensagens?patientId=${user.id}` : undefined },
    { label: "Lista de espera", count: user._count.waitlist },
    { label: "Comprovantes Pix", count: user._count.paymentProofs },
    { label: "Sessões do bot/fluxo", count: user._count.flowSessions },
    { label: "Feed & comentários", count: user._count.feedPosts + user._count.feedComments },
    { label: "Comunidade & desafios", count: user._count.communityPosts + user._count.challengeParticipations },
    { label: "Logs de auditoria", count: user._count.auditLogs },
  ];

  const totalDeps = dependencyCards.reduce((sum, item) => sum + item.count, 0);

  return (
    <AdminShell>
      <PageHeader
        title={user.name}
        description={`${user.email}${user.phone ? ` · ${user.phone}` : ""} · Criado em ${user.createdAt.toLocaleDateString("pt-BR")}`}
        breadcrumbs={[
          { label: "Painel", href: "/admin" },
          { label: "Usuários", href: "/admin/usuarios" },
          { label: user.name },
        ]}
        badge={
          <div className="flex flex-wrap items-center gap-1.5">
            <StatusBadge tone={roleMeta.tone}>{roleMeta.label}</StatusBadge>
            <StatusBadge tone={isDisabled ? "danger" : "success"} dot>
              {isDisabled ? "Desativado" : "Ativo"}
            </StatusBadge>
            {user.twoFactorEnabled && <StatusBadge tone="info">2FA ativo</StatusBadge>}
          </div>
        }
        actions={
          user.role === "PATIENT" && !isDisabled ? (
            <>
              <Link href={`/admin/pacientes/${user.id}`} className="btn btn-primary btn-sm">
                <Stethoscope className="h-4 w-4" />
                Prontuário clínico
              </Link>
              <Link href={`/admin/mensagens?patientId=${user.id}`} className="btn btn-ghost btn-sm">
                <MessageSquare className="h-4 w-4" />
                Chat 1:1
              </Link>
            </>
          ) : null
        }
      />

      <div className="grid gap-6 xl:grid-cols-[1fr_360px]">
        <UserDetailsForms
          user={{
            id: user.id,
            name: user.name,
            email: user.email,
            phone: user.phone,
            role: user.role,
            emailVerified: user.emailVerified,
            twoFactorEnabled: user.twoFactorEnabled,
            dateOfBirth: user.dateOfBirth ? user.dateOfBirth.toISOString().slice(0, 10) : null,
            timezone: user.timezone,
            deletedAt: user.deletedAt ? user.deletedAt.toISOString() : null,
            hasGoogleCalendar: Boolean(user.googleCalendar),
            pushCount: user._count.pushSubscriptions,
            hasWithings: Boolean(user.profile?.withingsUserId),
            authoredNotesCount: authoredOtherNotes,
            isSelf: session.user.id === user.id,
          }}
        />

        {/* Right rail: Dependencies, Active Sessions, Audit Logs */}
        <div className="space-y-6">
          <SectionCard
            title="Dependências Vinculadas"
            description={`${totalDeps} registro(s) associado(s) a esta conta no banco de dados.`}
          >
            <div className="grid grid-cols-2 gap-2">
              {dependencyCards.map((dep) => {
                const body = (
                  <div
                    className={`rounded-xl border border-[color-mix(in_oklab,var(--ink)_7%,transparent)] px-3 py-2.5 ${
                      dep.count > 0 ? "bg-white" : "bg-[var(--paper)]/45 opacity-75"
                    } ${dep.href ? "hover:border-[var(--brand)]" : ""}`}
                  >
                    <p className="text-[11px] text-[var(--muted)]">{dep.label}</p>
                    <p className="font-heading mt-0.5 text-xl">{dep.count}</p>
                  </div>
                );
                return dep.href ? (
                  <Link key={dep.label} href={dep.href}>
                    {body}
                  </Link>
                ) : (
                  <div key={dep.label}>{body}</div>
                );
              })}
            </div>
          </SectionCard>

          <SectionCard
            title="Sessões Ativas"
            description={`${user.sessions.length} sessão(ões) autenticada(s) no momento.`}
          >
            {user.sessions.length === 0 ? (
              <EmptyState
                compact
                icon={<MonitorSmartphone className="h-5 w-5" />}
                title="Sem sessões ativas"
                description="Este usuário não possui nenhum dispositivo conectado no momento."
              />
            ) : (
              <div className="space-y-2.5">
                {user.sessions.map((s) => (
                  <div
                    key={s.id}
                    className="flex items-start justify-between gap-2 rounded-xl border border-[color-mix(in_oklab,var(--ink)_8%,transparent)] bg-[var(--paper)]/40 p-3 text-xs"
                  >
                    <div className="min-w-0">
                      <p className="truncate font-semibold text-[var(--ink)]">{s.ipAddress || "IP não registrado"}</p>
                      <p className="truncate text-[11px] text-[var(--muted)]" title={s.userAgent || ""}>
                        {s.userAgent || "Dispositivo desconhecido"}
                      </p>
                      <p className="mt-1 text-[10px] text-[var(--muted)]">
                        Expira em {s.expiresAt.toLocaleDateString("pt-BR")}
                      </p>
                    </div>
                    <form action={revokeUserSession}>
                      <input type="hidden" name="userId" value={user.id} />
                      <input type="hidden" name="sessionId" value={s.id} />
                      <button type="submit" className="text-xs font-semibold text-rose-700 hover:underline">
                        Revogar
                      </button>
                    </form>
                  </div>
                ))}
              </div>
            )}
          </SectionCard>

          <SectionCard title="Auditoria Recente" description="Últimas ações registradas envolvendo esta conta.">
            {user.auditLogs.length === 0 ? (
              <EmptyState
                compact
                icon={<History className="h-5 w-5" />}
                title="Sem eventos recentes"
                description="Ações administrativas e de segurança deste usuário aparecerão aqui."
              />
            ) : (
              <div className="space-y-2 text-xs">
                {user.auditLogs.map((log) => (
                  <div
                    key={log.id}
                    className="flex items-center justify-between gap-2 border-b border-[color-mix(in_oklab,var(--ink)_6%,transparent)] pb-2 last:border-b-0 last:pb-0"
                  >
                    <div className="min-w-0">
                      <p className="truncate font-medium text-[var(--ink)]">{log.action}</p>
                      {log.entity && (
                        <p className="text-[11px] text-[var(--muted)]">
                          {log.entity}
                          {log.entityId ? ` #${log.entityId.slice(0, 8)}` : ""}
                        </p>
                      )}
                    </div>
                    <span className="shrink-0 text-[10px] text-[var(--muted)]">
                      {log.createdAt.toLocaleDateString("pt-BR")}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </SectionCard>

          <div className="rounded-2xl border border-[color-mix(in_oklab,var(--ink)_8%,transparent)] bg-[var(--paper)]/60 p-4 text-xs text-[var(--muted)]">
            <div className="flex items-center gap-2 font-semibold text-[var(--ink)]">
              <Database className="h-3.5 w-3.5" />
              Consentimento LGPD
            </div>
            <p className="mt-1">
              {user.lgpdConsentAt
                ? `Registrado em ${user.lgpdConsentAt.toLocaleString("pt-BR")}`
                : "Ainda não registrado."}
            </p>
          </div>
        </div>
      </div>
    </AdminShell>
  );
}
