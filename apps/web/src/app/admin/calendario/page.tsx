import { CalendarSync, CheckCircle2, AlertTriangle } from "lucide-react";
import { AdminShell } from "@/components/admin-shell";
import { InlineNotice, PageHeader, SectionCard, StatusBadge } from "@/components/admin/ui";
import { requireAdmin } from "@/lib/session";
import { prisma } from "@apnutri/db";
import { googleAuthUrl } from "@/lib/google-calendar";

export const dynamic = "force-dynamic";

export default async function CalendarioPage() {
  const session = await requireAdmin();
  const conn = await prisma.googleCalendarConnection.findUnique({ where: { userId: session.user.id } });
  const url = googleAuthUrl(session.user.id);

  return (
    <AdminShell>
      <PageHeader
        title="Google Calendar"
        description="Sincronize automaticamente as consultas agendadas e bloqueie horários ocupados em sua agenda pessoal."
        breadcrumbs={[{ label: "Painel", href: "/admin" }, { label: "Google Calendar" }]}
        badge={
          <StatusBadge tone={conn ? "success" : url ? "warning" : "neutral"} dot>
            {conn ? "Conectado" : url ? "Pronto para conectar" : "Credenciais pendentes"}
          </StatusBadge>
        }
      />

      <SectionCard
        title="Status da Conexão OAuth"
        description="A conexão fica vinculada à conta administradora logada."
      >
        <div className="space-y-4">
          {conn ? (
            <div className="flex items-start gap-3 rounded-2xl border border-emerald-200 bg-emerald-50/75 p-4 text-emerald-950">
              <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-emerald-600" />
              <div className="space-y-1 text-xs">
                <p className="text-sm font-semibold">Agenda conectada e sincronizando</p>
                <p>
                  Calendário alvo: <code>{conn.calendarId}</code> · Atualizado em{" "}
                  {conn.updatedAt.toLocaleString("pt-BR")}.
                </p>
              </div>
            </div>
          ) : (
            <div className="flex items-start gap-3 rounded-2xl border border-[color-mix(in_oklab,var(--ink)_10%,transparent)] bg-[var(--paper)]/60 p-4">
              <CalendarSync className="mt-0.5 h-5 w-5 shrink-0 text-[var(--brand)]" />
              <div className="space-y-1 text-xs text-[var(--muted)]">
                <p className="text-sm font-semibold text-[var(--ink)]">Nenhuma conta Google conectada</p>
                <p>
                  Conecte sua conta para enviar consultas confirmadas ao Google Calendar e importar eventos externos
                  como bloqueios automáticos.
                </p>
              </div>
            </div>
          )}

          {url ? (
            <a className="btn btn-primary btn-sm" href={url}>
              <CalendarSync className="h-4 w-4" />
              {conn ? "Reconectar conta Google" : "Conectar Google Calendar"}
            </a>
          ) : (
            <InlineNotice tone="warning" title="Variáveis de ambiente ausentes">
              <span className="inline-flex items-center gap-1">
                <AlertTriangle className="h-3.5 w-3.5" />
                Configure <code>GOOGLE_CLIENT_ID</code>, <code>GOOGLE_CLIENT_SECRET</code> e{" "}
                <code>GOOGLE_REDIRECT_URI</code> no arquivo <code>.env</code> para habilitar o botão de conexão.
              </span>
            </InlineNotice>
          )}
        </div>
      </SectionCard>
    </AdminShell>
  );
}
