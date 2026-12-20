import Link from "next/link";
import { randomBytes } from "crypto";
import { CalendarSync, CheckCircle2, AlertTriangle } from "lucide-react";
import { AdminShell } from "@/components/admin-shell";
import { InlineNotice, PageHeader, SectionCard, StatusBadge } from "@/components/admin/ui";
import { requireAdmin } from "@/lib/session";
import { prisma } from "@apnutri/db";
import { googleAuthUrl } from "@/lib/google-calendar";
import { getSettings } from "@/lib/settings";
import { getRedis } from "@/lib/queue";
import {
  DEFAULT_PRIVACY_PATH,
  DEFAULT_TERMS_PATH,
  getAppBaseUrl,
  normalizePublicLegalUrl,
  resolveAbsolutePublicUrl,
} from "@/lib/legal";

export const dynamic = "force-dynamic";

export default async function CalendarioPage({
  searchParams,
}: {
  searchParams: Promise<{ erro?: string; conectado?: string }>;
}) {
  const session = await requireAdmin();
  const params = await searchParams;
  const [conn, { lgpd }] = await Promise.all([
    prisma.googleCalendarConnection.findUnique({ where: { userId: session.user.id } }),
    getSettings(),
  ]);
  const oauthNonce = randomBytes(24).toString("base64url");
  const url = googleAuthUrl(oauthNonce);
  if (url) {
    await getRedis().set(`oauth:google:state:${oauthNonce}`, session.user.id, "EX", 600).catch(() => null);
  }
  const appBaseUrl = getAppBaseUrl();
  const publicHomeUrl = appBaseUrl || "/";
  const publicPrivacyUrl = resolveAbsolutePublicUrl(
    normalizePublicLegalUrl(lgpd.privacyUrl, DEFAULT_PRIVACY_PATH).href,
    appBaseUrl,
  );
  const publicTermsUrl = resolveAbsolutePublicUrl(
    normalizePublicLegalUrl(lgpd.termsUrl, DEFAULT_TERMS_PATH).href,
    appBaseUrl,
  );

  const errorMessage =
    params.erro === "access_denied"
      ? "Acesso negado pelo Google (access_denied). Verifique se o e-mail usado está na lista de Usuários de teste do app no Google Cloud ou se o app foi publicado na Tela de permissão OAuth."
      : params.erro === "token"
        ? "O Google não retornou um refresh token. Remova o acesso anterior em myaccount.google.com/permissions e tente conectar novamente."
        : params.erro === "exchange"
          ? "Falha ao trocar o código OAuth com o Google. Confirme GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET e GOOGLE_REDIRECT_URI."
          : params.erro
            ? "Não foi possível concluir a conexão com o Google Calendar. Tente novamente."
            : null;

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
          {params.conectado === "1" && (
            <InlineNotice tone="success" title="Google Calendar conectado">
              A agenda foi conectada e os horários ocupados foram sincronizados com sucesso.
            </InlineNotice>
          )}
          {errorMessage && (
            <InlineNotice tone="danger" title="Erro ao conectar Google Calendar">
              {errorMessage}
            </InlineNotice>
          )}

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

          <InlineNotice tone="info" title="Erro 403: access_denied no Google?">
            No Google Cloud Console (<strong>Google Auth Platform → Público / Audience</strong>), se o app estiver em
            modo <strong>Teste</strong>, adicione o e-mail Google que vai conectar em{" "}
            <strong>Usuários de teste</strong> (obs.: tokens em modo teste expiram em 7 dias) ou clique em{" "}
            <strong>Publicar aplicativo</strong> para uso contínuo em produção.
          </InlineNotice>

          <InlineNotice tone="info" title="Links públicos para a Tela de permissão OAuth (Branding)">
            <div className="space-y-1">
              <p>
                Preencha os campos de domínio do aplicativo em{" "}
                <strong>Google Auth Platform → Branding</strong> com os endereços públicos abaixo:
              </p>
              <p>
                Página inicial: <code>{publicHomeUrl}</code>
              </p>
              <p>
                Política de Privacidade: <code>{publicPrivacyUrl}</code>
              </p>
              <p>
                Termos de Serviço: <code>{publicTermsUrl}</code>
              </p>
              <p className="pt-1">
                Precisa ajustar o link ou o e-mail de contato LGPD?{" "}
                <Link href="/admin/marketing" className="font-semibold underline">
                  Configurar em Marketing &amp; LGPD
                </Link>
              </p>
            </div>
          </InlineNotice>
        </div>
      </SectionCard>
    </AdminShell>
  );
}
