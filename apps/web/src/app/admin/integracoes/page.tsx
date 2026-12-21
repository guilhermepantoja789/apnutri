import { Webhook, Trash2 } from "lucide-react";
import { AdminShell } from "@/components/admin-shell";
import { EmptyState, PageHeader, SectionCard, StatusBadge } from "@/components/admin/ui";
import { prisma } from "@apnutri/db";
import { requireAdmin } from "@/lib/session";
import { DEFAULT_GEMINI_MODEL, getAiConfigFromEnv } from "@apnutri/ai";
import { getConfigFromEnv } from "@apnutri/whatsapp";
import { deleteWebhookEndpoint } from "@/app/admin/actions";
import { AddWebhookButton, IntegrationTestButtons } from "./ui";

export const dynamic = "force-dynamic";

export default async function AdminIntegracoesPage() {
  await requireAdmin();
  const endpoints = await prisma.webhookEndpoint.findMany({ orderBy: { createdAt: "desc" } });

  const ai = getAiConfigFromEnv();
  const wa = getConfigFromEnv();
  const withingsConfigured = Boolean(process.env.WITHINGS_CLIENT_ID && process.env.WITHINGS_CLIENT_SECRET);
  const usdaConfigured = Boolean(process.env.USDA_API_KEY);

  return (
    <AdminShell>
      <PageHeader
        title="Integrações, IA & Webhooks"
        description="Acompanhe o status da IA Nutricional, adaptador WhatsApp, balanças Withings, USDA e automações via webhooks (n8n)."
        breadcrumbs={[{ label: "Painel", href: "/admin" }, { label: "Integrações & IA" }]}
      />

      <div className="space-y-6">
        <div className="grid gap-4 md:grid-cols-2">
          <div className="card p-5 space-y-2.5">
            <div className="flex items-start justify-between gap-2">
              <h2 className="font-heading text-xl">IA Nutricional (TACO/IBGE)</h2>
              <StatusBadge tone={ai ? "success" : "warning"} dot>
                {ai ? "Configurada" : "Pendente"}
              </StatusBadge>
            </div>
            <p className="text-sm">
              Provedor: <strong>{ai?.provider || process.env.AI_PROVIDER || "gemini"}</strong> · Modelo:{" "}
              <strong>{ai?.model || process.env.AI_MODEL || DEFAULT_GEMINI_MODEL}</strong>
            </p>
            <p className="text-xs text-[var(--muted)]">
              {ai
                ? "Chave ativa no servidor · Envio 100% anonimizado (LGPD)."
                : "Defina AI_API_KEY ou GEMINI_API_KEY no arquivo .env para gerar planos, receitas e analisar fotos."}
            </p>
          </div>

          <div className="card p-5 space-y-2.5">
            <div className="flex items-start justify-between gap-2">
              <h2 className="font-heading text-xl">WhatsApp Adapter</h2>
              <StatusBadge tone={wa ? "success" : "warning"} dot>
                {wa ? "Configurado" : "Pendente"}
              </StatusBadge>
            </div>
            <p className="text-sm">
              Driver ativo: <strong>{wa?.provider || process.env.WHATSAPP_PROVIDER || "meta"}</strong>
            </p>
            <p className="text-xs text-[var(--muted)]">
              {wa
                ? "Credenciais carregadas · Suporta Meta Cloud (HMAC), Evolution API e WAHA."
                : "Configure as variáveis WHATSAPP_* (ou EVOLUTION_* / WAHA_*) no .env."}
            </p>
          </div>

          <div className="card p-5 space-y-2.5">
            <div className="flex items-start justify-between gap-2">
              <h2 className="font-heading text-xl">Balanças Bluetooth (BLE & Bioimpedância)</h2>
              <StatusBadge tone="success" dot>
                Disponível no consultório
              </StatusBadge>
            </div>
            <p className="text-sm">
              Protocolos: <strong>BLE GATT padrão (0x181D/0x181B)</strong> ·{" "}
              <strong>GATT multi-protocolo (0xFFB0/0xFFF0/0xFFE0)</strong> · <strong>BLE Broadcast</strong>
            </p>
            <p className="text-xs text-[var(--muted)]">
              Acesse em <strong>Prontuário do Paciente → Nova avaliação / BIA</strong>. Calcula composição corporal
              clínica via impedância 50 kHz (Sun et al. / Janssen), inclui <strong>Diagnóstico BLE</strong> e importação
              por CSV ou Print/Laudo (IA) para navegadores sem Web Bluetooth.
            </p>
          </div>

          <div className="card p-5 space-y-2.5">
            <div className="flex items-start justify-between gap-2">
              <h2 className="font-heading text-xl">Withings Smart Scales</h2>
              <StatusBadge tone={withingsConfigured ? "success" : "neutral"} dot>
                {withingsConfigured ? "Configurado" : "Opcional"}
              </StatusBadge>
            </div>
            <p className="text-xs text-[var(--muted)]">
              {withingsConfigured
                ? "OAuth 2.0 configurado para importação automática de bioimpedância."
                : "Opcional — defina WITHINGS_CLIENT_ID e WITHINGS_CLIENT_SECRET no .env."}
            </p>
          </div>

          <div className="card p-5 space-y-2.5">
            <div className="flex items-start justify-between gap-2">
              <h2 className="font-heading text-xl">USDA FoodData Central</h2>
              <StatusBadge tone={usdaConfigured ? "success" : "neutral"} dot>
                {usdaConfigured ? "Ativa" : "Opcional"}
              </StatusBadge>
            </div>
            <p className="text-xs text-[var(--muted)]">
              {usdaConfigured
                ? "API Key configurada para busca expandida de micronutrientes."
                : "Opcional — defina USDA_API_KEY no .env para complementar a tabela TACO/IBGE."}
            </p>
          </div>
        </div>

        <IntegrationTestButtons />

        <SectionCard
          title="Webhooks de Eventos (n8n / Automações)"
          description="Eventos assinados via header X-Apnutri-Signature (HMAC-SHA256): *, appointment.created, appointment.cancelled, appointment.completed, payment.paid, mealplan.published, measurement.recorded, followup.completed, direct_message.created."
          actions={<AddWebhookButton />}
        >
          {endpoints.length === 0 ? (
            <EmptyState
              compact
              icon={<Webhook className="h-5 w-5" />}
              title="Nenhum webhook configurado"
              description="Clique em Adicionar webhook acima para receber eventos em tempo real no n8n, Make ou Zapier."
            />
          ) : (
            <div className="space-y-2.5">
              {endpoints.map((ep) => {
                const hasErr = Boolean(ep.lastError) || (ep.lastStatus !== null && ep.lastStatus >= 400);
                return (
                  <div
                    key={ep.id}
                    className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[color-mix(in_oklab,var(--ink)_8%,transparent)] bg-white p-3.5 text-xs"
                  >
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <p className="font-semibold text-sm text-[var(--ink)]">{ep.name}</p>
                        <StatusBadge tone={hasErr ? "danger" : ep.lastStatus ? "success" : "neutral"}>
                          {ep.lastStatus ? `HTTP ${ep.lastStatus}` : "Ainda não disparado"}
                        </StatusBadge>
                      </div>
                      <p className="text-[var(--muted)]">
                        {ep.url} · Eventos: <code>{ep.events.join(", ")}</code>
                        {ep.lastError ? ` · Erro: ${ep.lastError}` : ""}
                      </p>
                    </div>
                    <form action={deleteWebhookEndpoint}>
                      <input type="hidden" name="id" value={ep.id} />
                      <button type="submit" className="btn btn-ghost btn-sm !text-rose-700">
                        <Trash2 className="h-3.5 w-3.5" />
                        Remover
                      </button>
                    </form>
                  </div>
                );
              })}
            </div>
          )}
        </SectionCard>
      </div>
    </AdminShell>
  );
}
