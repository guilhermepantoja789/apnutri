import { access, constants, mkdir } from "node:fs/promises";
import IORedis from "ioredis";
import { prisma } from "@apnutri/db";
import { getAiConfigFromEnv } from "@apnutri/ai";
import { getConfigFromEnv as getWhatsappConfigFromEnv } from "@apnutri/whatsapp";
import { getGoogleOAuthRedirectUri, isGoogleLoginEnabled } from "@/lib/google-auth";
import { getSettings } from "@/lib/settings";
import { uploadRoot } from "@/lib/uploads";
import {
  DEFAULT_PRIVACY_PATH,
  DEFAULT_TERMS_PATH,
  getAppBaseUrl,
  isPublicHttpsUrl,
  normalizePublicLegalUrl,
  resolveAbsolutePublicUrl,
} from "@/lib/legal";

import {
  computeSetupSummary,
  type CheckCategory,
  type CheckStatus,
  type DiagnosticCheck,
  type SetupSummary,
} from "./setup-summary";

export { computeSetupSummary, type CheckCategory, type CheckStatus, type DiagnosticCheck, type SetupSummary };

export interface SystemDiagnostics {
  checks: DiagnosticCheck[];
  summary: SetupSummary;
  checkedAt: string;
}

export const CATEGORY_META: Record<CheckCategory, { title: string; description: string }> = {
  infra: {
    title: "Infraestrutura & Segurança",
    description: "Conectividade do banco, filas em segundo plano, segredos de autenticação e proteção da conta.",
  },
  clinic: {
    title: "Configuração Inicial da Clínica",
    description: "Dados essenciais no banco para o site, agendamento, prontuário e assistente funcionarem.",
  },
  channels: {
    title: "Pagamentos & Canais",
    description: "Pix, WhatsApp, Google Calendar e notificações Web Push para comunicação com pacientes.",
  },
  optional: {
    title: "IA, Automações & Recursos Opcionais",
    description: "Integrações avançadas de IA nutricional, n8n, balanças inteligentes e rastreamento de marketing.",
  },
};

async function checkPostgres(): Promise<{ ok: boolean; latencyMs?: number; error?: string }> {
  const started = Date.now();
  try {
    await prisma.$queryRaw`SELECT 1`;
    return { ok: true, latencyMs: Date.now() - started };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : "Erro ao conectar ao PostgreSQL" };
  }
}

async function checkRedis(): Promise<{ ok: boolean; latencyMs?: number; error?: string }> {
  const redisUrl = process.env.REDIS_URL || "redis://127.0.0.1:6379";
  const started = Date.now();
  const client = new IORedis(redisUrl, {
    lazyConnect: true,
    connectTimeout: 1200,
    maxRetriesPerRequest: 0,
    retryStrategy: () => null,
    enableOfflineQueue: false,
  });
  client.on("error", () => {
    /* handled via try/catch */
  });
  try {
    await Promise.race([
      (async () => {
        await client.connect();
        await client.ping();
      })(),
      new Promise<never>((_, reject) => setTimeout(() => reject(new Error("Tempo esgotado (1.5s)")), 1500)),
    ]);
    return { ok: true, latencyMs: Date.now() - started };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : "Redis indisponível" };
  } finally {
    client.disconnect();
  }
}

async function checkUploadDir(): Promise<{ ok: boolean; path: string; error?: string }> {
  const dir = uploadRoot();
  try {
    await mkdir(dir, { recursive: true });
    await access(dir, constants.R_OK | constants.W_OK);
    return { ok: true, path: dir };
  } catch (err) {
    return { ok: false, path: dir, error: err instanceof Error ? err.message : "Sem permissão de escrita" };
  }
}

export async function getSystemDiagnostics(currentAdminId?: string): Promise<SystemDiagnostics> {
  const [
    pg,
    redis,
    uploads,
    settings,
    activeTypesCount,
    availabilityCount,
    foodCounts,
    activeAnamnesis,
    activeFlows,
    admin2faCount,
    gcalConnCount,
    webhooks,
    siteSettingsExists,
  ] = await Promise.all([
    checkPostgres(),
    checkRedis(),
    checkUploadDir(),
    getSettings(),
    prisma.appointmentType.count({ where: { active: true } }).catch(() => 0),
    prisma.availabilityRule.count().catch(() => 0),
    prisma.food.groupBy({ by: ["source"], _count: { id: true } }).catch(() => []),
    prisma.anamnesisForm.findFirst({ where: { active: true }, orderBy: { createdAt: "desc" } }).catch(() => null),
    prisma.flow.findMany({ where: { active: true }, select: { slug: true } }).catch(() => []),
    currentAdminId
      ? prisma.user.count({ where: { id: currentAdminId, twoFactorEnabled: true } }).catch(() => 0)
      : prisma.user.count({ where: { role: "ADMIN", deletedAt: null, twoFactorEnabled: true } }).catch(() => 0),
    prisma.googleCalendarConnection.count().catch(() => 0),
    prisma.webhookEndpoint.findMany({ where: { active: true } }).catch(() => []),
    prisma.siteSettings.findUnique({ where: { id: "default" }, select: { id: true } }).catch(() => null),
  ]);

  const totalFoods = foodCounts.reduce((acc, row) => acc + row._count.id, 0);
  const foodBreakdown = foodCounts.map((c) => `${c._count.id} ${c.source}`).join(" · ");
  const anamnesisQuestions = Array.isArray(activeAnamnesis?.questions) ? activeAnamnesis.questions.length : 0;
  const hasWelcomeFlow = activeFlows.some((f) => f.slug === "welcome");

  const authSecret = process.env.BETTER_AUTH_SECRET || "";
  const authSecretStrong =
    authSecret.length >= 24 && !authSecret.includes("troque-por-um-segredo");
  const appUrl = process.env.APP_URL || process.env.BETTER_AUTH_URL || "";

  const wa = getWhatsappConfigFromEnv();
  const ai = getAiConfigFromEnv();
  const gcalEnvOk = Boolean(
    process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET && process.env.GOOGLE_REDIRECT_URI,
  );
  const googleLoginOk = isGoogleLoginEnabled();
  const googleLoginRedirectUri = getGoogleOAuthRedirectUri();
  const vapidOk = Boolean(process.env.VAPID_PUBLIC_KEY && process.env.VAPID_PRIVATE_KEY);
  const withingsOk = Boolean(process.env.WITHINGS_CLIENT_ID && process.env.WITHINGS_CLIENT_SECRET);
  const usdaOk = Boolean(process.env.USDA_API_KEY);
  const hasMarketingTag = Boolean(
    settings.marketing.gtmId || settings.marketing.ga4Id || settings.marketing.metaPixelId || settings.marketing.googleAdsId,
  );
  const failingWebhooks = webhooks.filter((w) => w.lastError || (w.lastStatus && w.lastStatus >= 400));

  const privacyCheck = normalizePublicLegalUrl(settings.lgpd.privacyUrl, DEFAULT_PRIVACY_PATH);
  const termsCheck = normalizePublicLegalUrl(settings.lgpd.termsUrl, DEFAULT_TERMS_PATH);
  const resolvedPrivacyUrl = resolveAbsolutePublicUrl(privacyCheck.href, getAppBaseUrl());
  const privacyValid = privacyCheck.valid && termsCheck.valid;
  const privacyHint = !privacyValid
    ? "Corrija a URL da Política de Privacidade ou dos Termos de Uso em Marketing & LGPD."
    : !isPublicHttpsUrl(resolvedPrivacyUrl)
      ? "Para verificação no Google OAuth e Meta, defina APP_URL com domínio público https:// no .env."
      : !settings.lgpd.contactEmail
        ? "Opcional: informe um e-mail de contato LGPD/Encarregado em Marketing & LGPD."
        : undefined;

  const checks: DiagnosticCheck[] = [
    // 1. Infraestrutura & Segurança
    {
      id: "postgres",
      category: "infra",
      title: "Banco de Dados (PostgreSQL)",
      description: "Conexão principal do Prisma para pacientes, agenda, planos e configurações.",
      required: true,
      status: pg.ok ? "ok" : "pending",
      detail: pg.ok ? `Conectado (${pg.latencyMs ?? 0} ms)` : `Falha: ${pg.error}`,
      hint: pg.ok ? undefined : "Verifique DATABASE_URL no .env e se o container postgres está em execução.",
    },
    {
      id: "redis",
      category: "infra",
      title: "Redis & Filas em Segundo Plano (BullMQ)",
      description: "Necessário para lembretes de consulta, envio de WhatsApp, lista de espera e webhooks.",
      required: true,
      status: redis.ok ? "ok" : "warning",
      detail: redis.ok ? `Conectado (${redis.latencyMs ?? 0} ms)` : `Indisponível (${redis.error})`,
      hint: redis.ok
        ? undefined
        : "Suba o serviço Redis e verifique REDIS_URL no .env para habilitar lembretes e automações.",
    },
    {
      id: "auth_secret",
      category: "infra",
      title: "Autenticação & Segredo de Sessão",
      description: "Chave criptográfica do Better Auth e URL pública configurada.",
      required: true,
      status: authSecretStrong && Boolean(appUrl) ? "ok" : "warning",
      detail: authSecretStrong
        ? `Segredo forte definido · APP_URL: ${appUrl || "padrão localhost"}`
        : "BETTER_AUTH_SECRET ausente, curto ou usando o valor de exemplo",
      hint: authSecretStrong
        ? undefined
        : "Gere um segredo forte com `openssl rand -base64 48` e configure BETTER_AUTH_SECRET e APP_URL no .env.",
    },
    {
      id: "uploads",
      category: "infra",
      title: "Armazenamento de Uploads",
      description: "Pasta local para comprovantes Pix, fotos de refeições, áudios e laudos BIA.",
      required: true,
      status: uploads.ok ? "ok" : "pending",
      detail: uploads.ok ? `Gravável em ${uploads.path}` : `Sem escrita em ${uploads.path}: ${uploads.error}`,
      hint: uploads.ok ? undefined : "Verifique UPLOAD_DIR e permissões do volume montado.",
    },
    {
      id: "admin_2fa",
      category: "infra",
      title: "Autenticação em 2 Fatores (2FA) do Admin",
      description: "Protege o painel administrativo com código TOTP (Google Authenticator / Authy).",
      required: true,
      status: admin2faCount > 0 ? "ok" : "warning",
      detail: admin2faCount > 0 ? "2FA TOTP ativo na conta administradora" : "2FA ainda não ativado nesta conta",
      hint: admin2faCount > 0 ? undefined : "Ative o 2FA para proteger dados clínicos e LGPD dos pacientes.",
      actionHref: "/admin/configuracoes",
      actionLabel: admin2faCount > 0 ? "Gerenciar 2FA" : "Ativar 2FA",
    },

    // 2. Configuração Inicial da Clínica
    {
      id: "site_settings",
      category: "clinic",
      title: "Identidade Visual & Informações da Clínica",
      description: "Nome, cores, textos da página inicial e canais de contato do site e PWA.",
      required: true,
      status: siteSettingsExists && Boolean(settings.branding.clinicName) ? "ok" : "pending",
      detail: siteSettingsExists
        ? `Clínica: ${settings.branding.clinicName}${settings.content.city ? ` · ${settings.content.city}` : ""}`
        : "Usando valores de fallback — ainda não salvo no banco",
      hint: siteSettingsExists ? undefined : "Revise e salve as configurações em Aparência & Site.",
      actionHref: "/admin/aparencia",
      actionLabel: "Editar aparência",
    },
    {
      id: "appointment_types",
      category: "clinic",
      title: "Tipos de Consulta",
      description: "Serviços disponíveis para agendamento (duração, valor e modalidade presencial/online).",
      required: true,
      status: activeTypesCount > 0 ? "ok" : "pending",
      detail: activeTypesCount > 0 ? `${activeTypesCount} tipo(s) ativo(s)` : "Nenhum tipo de consulta ativo",
      hint: activeTypesCount > 0 ? undefined : "Cadastre ao menos um tipo de consulta para liberar agendamentos.",
      actionHref: "/admin/tipos",
      actionLabel: "Configurar tipos",
    },
    {
      id: "availability",
      category: "clinic",
      title: "Horários de Atendimento",
      description: "Faixas semanais que definem os horários livres exibidos aos pacientes.",
      required: true,
      status: availabilityCount > 0 ? "ok" : "pending",
      detail: availabilityCount > 0 ? `${availabilityCount} faixa(s) configurada(s)` : "Nenhuma faixa de horário cadastrada",
      hint: availabilityCount > 0 ? undefined : "Sem faixas de horário, nenhum slot aparece disponível na agenda.",
      actionHref: "/admin/disponibilidade",
      actionLabel: "Definir horários",
    },
    {
      id: "foods_db",
      category: "clinic",
      title: "Base Nutricional (TACO / IBGE)",
      description: "Catálogo local de alimentos e medidas caseiras para planos alimentares e diário.",
      required: true,
      status: totalFoods > 0 ? "ok" : "pending",
      detail: totalFoods > 0 ? `${totalFoods} alimentos (${foodBreakdown})` : "Base nutricional vazia",
      hint: totalFoods > 0 ? undefined : "Execute `npm run db:import-foods` ou `npm run db:seed` no servidor.",
      actionHref: "/admin/alimentos",
      actionLabel: "Ver base de alimentos",
    },
    {
      id: "anamnesis",
      category: "clinic",
      title: "Formulário de Anamnese",
      description: "Questionário preenchido pelos pacientes antes da primeira consulta.",
      required: true,
      status: anamnesisQuestions > 0 ? "ok" : "pending",
      detail:
        anamnesisQuestions > 0
          ? `"${activeAnamnesis?.title}" com ${anamnesisQuestions} pergunta(s)`
          : "Nenhum formulário ativo com perguntas",
      hint: anamnesisQuestions > 0 ? undefined : "Crie ou ative as perguntas da anamnese inicial.",
      actionHref: "/admin/anamnese",
      actionLabel: "Editar anamnese",
    },
    {
      id: "flows",
      category: "clinic",
      title: "Fluxos do Assistente (Site & WhatsApp)",
      description: "Árvores de atendimento automático para boas-vindas, agendamento, Pix e espera.",
      required: true,
      status: activeFlows.length > 0 && hasWelcomeFlow ? "ok" : "pending",
      detail:
        activeFlows.length > 0
          ? `${activeFlows.length} fluxo(s) ativo(s)${hasWelcomeFlow ? " (incluindo boas-vindas)" : " — falta fluxo 'welcome'"}`
          : "Nenhum fluxo ativo cadastrado",
      hint: activeFlows.length > 0 && hasWelcomeFlow ? undefined : "Rode `npm run db:seed` ou ative o fluxo de boas-vindas.",
      actionHref: "/admin/fluxos",
      actionLabel: "Gerenciar fluxos",
    },
    {
      id: "privacy_policy",
      category: "clinic",
      title: "Política de Privacidade & Termos Públicos",
      description: "Link público acessível sem login para pacientes, LGPD, Google OAuth e Meta/WhatsApp.",
      required: true,
      status: privacyValid ? "ok" : "warning",
      detail: privacyValid
        ? `Ativa em ${resolvedPrivacyUrl}`
        : "URL da Política de Privacidade ou dos Termos configurada em formato inválido",
      hint: privacyHint,
      actionHref: "/admin/marketing",
      actionLabel: "Revisar privacidade",
    },

    // 3. Pagamentos & Canais
    {
      id: "pix",
      category: "channels",
      title: "Pagamentos via Pix (EMV / QR Code)",
      description: "Gera QR Code automático na hora do agendamento com baixa manual na agenda.",
      required: true,
      status: settings.pix.enabled && Boolean(settings.pix.key) ? "ok" : "pending",
      detail:
        settings.pix.enabled && settings.pix.key
          ? `Ativo (${settings.pix.keyType || "chave"}: ${settings.pix.key})`
          : settings.pix.key
            ? "Chave cadastrada, mas Pix está desativado"
            : "Nenhuma chave Pix configurada",
      hint:
        settings.pix.enabled && settings.pix.key
          ? undefined
          : "Informe sua chave Pix, nome e cidade do recebedor e ative a opção.",
      actionHref: "/admin/pix",
      actionLabel: "Configurar Pix",
    },
    {
      id: "whatsapp",
      category: "channels",
      title: "WhatsApp Adapter",
      description: "Atendimento automático, OTP de login e envio de lembretes/planos via WhatsApp.",
      required: false,
      status: wa ? "ok" : "optional",
      detail: wa
        ? `Driver ativo: ${wa.provider}`
        : `Não configurado no .env (driver selecionado: ${process.env.WHATSAPP_PROVIDER || "meta"})`,
      hint: wa ? undefined : "Defina WHATSAPP_PROVIDER e as credenciais correspondentes no .env.",
      actionHref: "/admin/integracoes",
      actionLabel: "Ver integrações",
    },
    {
      id: "google_login",
      category: "channels",
      title: "Login com Google (Pacientes)",
      description: "Permite que pacientes entrem ou criem conta com Google (equipe/2FA seguem usando senha + TOTP).",
      required: false,
      status: googleLoginOk ? "ok" : "optional",
      detail: googleLoginOk
        ? `Ativo · Callback: ${googleLoginRedirectUri}`
        : "Credenciais GOOGLE_CLIENT_ID/SECRET (ou GOOGLE_AUTH_*) não configuradas no .env",
      hint: googleLoginOk
        ? `Confirme que ${googleLoginRedirectUri} está em URIs de redirecionamento autorizadas no Google Cloud Console.`
        : "Defina GOOGLE_CLIENT_ID e GOOGLE_CLIENT_SECRET (ou GOOGLE_AUTH_CLIENT_ID/SECRET) no .env.",
    },
    {
      id: "google_calendar",
      category: "channels",
      title: "Google Calendar",
      description: "Sincroniza consultas agendadas e bloqueia horários ocupados na agenda externa.",
      required: false,
      status: gcalConnCount > 0 ? "ok" : gcalEnvOk ? "pending" : "optional",
      detail:
        gcalConnCount > 0
          ? `${gcalConnCount} conta(s) Google conectada(s)`
          : gcalEnvOk
            ? "Credenciais OAuth no .env prontas — falta conectar sua conta Google"
            : "Credenciais GOOGLE_CLIENT_ID/SECRET não configuradas no .env",
      actionHref: "/admin/calendario",
      actionLabel: gcalConnCount > 0 ? "Gerenciar conexão" : "Conectar Google",
    },
    {
      id: "web_push",
      category: "channels",
      title: "Notificações Web Push (PWA)",
      description: "Envia avisos no navegador/celular instalado sem depender de loja de apps.",
      required: false,
      status: vapidOk ? "ok" : "optional",
      detail: vapidOk ? "Chaves VAPID configuradas" : "Chaves VAPID ausentes (opcional)",
      hint: vapidOk ? undefined : "Gere com `npx web-push generate-vapid-keys` e defina VAPID_PUBLIC_KEY e VAPID_PRIVATE_KEY.",
    },

    // 4. IA & Recursos Opcionais
    {
      id: "ai_nutrition",
      category: "optional",
      title: "IA Nutricional (Cardápios, Fotos & BIA)",
      description: "Geração de rascunhos de plano alimentar, receitas, leitura de fotos e laudos BIA.",
      required: false,
      status: ai ? "ok" : "optional",
      detail: ai
        ? `Ativa · ${ai.provider} (${ai.model})`
        : "Sem chave de API (AI_API_KEY / GEMINI_API_KEY)",
      hint: ai ? undefined : "Configure AI_PROVIDER, AI_MODEL e AI_API_KEY no .env para ativar recursos de IA.",
      actionHref: "/admin/integracoes",
      actionLabel: "Testar / ver IA",
    },
    {
      id: "webhooks",
      category: "optional",
      title: "Webhooks de Eventos (n8n / Automações)",
      description: "Dispara eventos assinados por HMAC-SHA256 em agendamentos, pagamentos e planos.",
      required: false,
      status: failingWebhooks.length > 0 ? "warning" : webhooks.length > 0 ? "ok" : "optional",
      detail:
        failingWebhooks.length > 0
          ? `${webhooks.length} ativo(s), mas ${failingWebhooks.length} com erro recente`
          : webhooks.length > 0
            ? `${webhooks.length} endpoint(s) ativo(s)`
            : "Nenhum webhook cadastrado (opcional)",
      actionHref: "/admin/integracoes",
      actionLabel: "Gerenciar webhooks",
    },
    {
      id: "marketing_lgpd",
      category: "optional",
      title: "Marketing & Banner LGPD",
      description: "Tags GTM, GA4, Meta Pixel, Google Ads e aviso de consentimento de cookies.",
      required: false,
      status: hasMarketingTag ? "ok" : "optional",
      detail: hasMarketingTag
        ? "Tags de medição configuradas com Consent Mode v2"
        : "Nenhuma tag de anúncio ativa (banner LGPD configurado)",
      actionHref: "/admin/marketing",
      actionLabel: "Configurar marketing",
    },
    {
      id: "withings_usda",
      category: "optional",
      title: "Withings & USDA FoodData Central",
      description: "Sincronização de balanças Withings (OAuth) e busca expandida de micronutrientes USDA.",
      required: false,
      status: withingsOk || usdaOk ? "ok" : "optional",
      detail: `Withings: ${withingsOk ? "Ativo" : "Opcional"} · USDA: ${usdaOk ? "Ativo" : "Opcional"}`,
      actionHref: "/admin/integracoes",
      actionLabel: "Ver detalhes",
    },
  ];

  return {
    checks,
    summary: computeSetupSummary(checks),
    checkedAt: new Date().toISOString(),
  };
}

/** Lightweight summary used by AdminShell sidebar badge (avoids Redis ping on every navigation). */
export async function getQuickSetupPendingCount(currentAdminId: string): Promise<number> {
  try {
    const [
      settings,
      siteSettingsExists,
      activeTypesCount,
      availabilityCount,
      foodCount,
      activeAnamnesis,
      welcomeFlowCount,
      admin2fa,
    ] = await Promise.all([
      getSettings(),
      prisma.siteSettings.findUnique({ where: { id: "default" }, select: { id: true } }),
      prisma.appointmentType.count({ where: { active: true } }),
      prisma.availabilityRule.count(),
      prisma.food.count(),
      prisma.anamnesisForm.findFirst({ where: { active: true }, select: { questions: true } }),
      prisma.flow.count({ where: { active: true, slug: "welcome" } }),
      prisma.user.count({ where: { id: currentAdminId, twoFactorEnabled: true } }),
    ]);

    let pending = 0;
    const authSecret = process.env.BETTER_AUTH_SECRET || "";
    if (authSecret.length < 24 || authSecret.includes("troque-por-um-segredo")) pending++;
    if (admin2fa === 0) pending++;
    if (!siteSettingsExists || !settings.branding.clinicName) pending++;
    if (activeTypesCount === 0) pending++;
    if (availabilityCount === 0) pending++;
    if (foodCount === 0) pending++;
    if (!Array.isArray(activeAnamnesis?.questions) || activeAnamnesis.questions.length === 0) pending++;
    if (welcomeFlowCount === 0) pending++;
    if (!settings.pix.enabled || !settings.pix.key) pending++;
    return pending;
  } catch {
    return 0;
  }
}
