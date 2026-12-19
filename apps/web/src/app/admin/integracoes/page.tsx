import { AdminShell } from "@/components/admin-shell";
import { prisma } from "@apnutri/db";
import { requireAdmin } from "@/lib/session";
import { getAiConfigFromEnv } from "@apnutri/ai";
import { getConfigFromEnv } from "@apnutri/whatsapp";
import { deleteWebhookEndpoint, saveWebhookEndpoint } from "@/app/admin/actions";
import { IntegrationTestButtons } from "./ui";

export default async function AdminIntegracoesPage() {
  await requireAdmin();
  const [endpoints] = await Promise.all([prisma.webhookEndpoint.findMany({ orderBy: { createdAt: "desc" } })]);

  const ai = getAiConfigFromEnv();
  const wa = getConfigFromEnv();
  const withingsConfigured = Boolean(process.env.WITHINGS_CLIENT_ID && process.env.WITHINGS_CLIENT_SECRET);
  const usdaConfigured = Boolean(process.env.USDA_API_KEY);

  return (
    <AdminShell>
      <h1 className="font-heading text-4xl">Integrações, IA & n8n</h1>
      <p className="mt-1 text-sm text-[var(--muted)]">
        Status da IA Nutricional, adaptador WhatsApp, bioimpedância Withings e Webhooks de saída (n8n).
      </p>

      <div className="mt-6 grid gap-4 md:grid-cols-2">
        <div className="card p-5 space-y-2">
          <h2 className="font-heading text-xl">IA Nutricional (Grounded TACO/IBGE)</h2>
          <p className="text-sm">
            Provedor: <strong>{ai?.provider || process.env.AI_PROVIDER || "gemini"}</strong> · Modelo:{" "}
            <strong>{ai?.model || process.env.AI_MODEL || "gemini-3.8-flash"}</strong>
          </p>
          <p className="text-xs text-[var(--muted)]">
            Status: {ai ? "Chave configurada" : "Defina AI_API_KEY ou GEMINI_API_KEY no .env"} · Envio 100% anonimizado (LGPD).
          </p>
        </div>

        <div className="card p-5 space-y-2">
          <h2 className="font-heading text-xl">WhatsApp Adapter</h2>
          <p className="text-sm">
            Driver ativo: <strong>{wa?.provider || process.env.WHATSAPP_PROVIDER || "meta"}</strong>
          </p>
          <p className="text-xs text-[var(--muted)]">
            Status: {wa ? "Configurado" : "Pendente no .env"} · Suporta Meta Cloud (padrão c/ HMAC), Evolution API e WAHA.
          </p>
        </div>

        <div className="card p-5 space-y-2">
          <h2 className="font-heading text-xl">Withings Smart Scales (OAuth 2.0)</h2>
          <p className="text-xs text-[var(--muted)]">
            Status: {withingsConfigured ? "Configurado" : "Opcional — defina WITHINGS_CLIENT_ID e WITHINGS_CLIENT_SECRET"}
          </p>
        </div>

        <div className="card p-5 space-y-2">
          <h2 className="font-heading text-xl">USDA FoodData Central</h2>
          <p className="text-xs text-[var(--muted)]">
            Status: {usdaConfigured ? "API Key ativa" : "Opcional — defina USDA_API_KEY para busca de micronutrientes"}
          </p>
        </div>
      </div>

      <div className="mt-6">
        <IntegrationTestButtons />
      </div>

      <div className="card mt-6 p-6 space-y-4">
        <h2 className="font-heading text-2xl">Webhooks de Eventos (n8n / Automações)</h2>
        <p className="text-xs text-[var(--muted)]">
          Eventos disponíveis: <code>*</code>, <code>appointment.created</code>, <code>appointment.cancelled</code>,{" "}
          <code>appointment.completed</code>, <code>payment.paid</code>, <code>mealplan.published</code>,{" "}
          <code>measurement.recorded</code>, <code>followup.completed</code>, <code>direct_message.created</code>. Assinados via{" "}
          <code>X-Apnutri-Signature</code> (HMAC-SHA256).
        </p>

        <form action={saveWebhookEndpoint} className="grid gap-3 md:grid-cols-3">
          <input className="input" name="name" placeholder="Nome (ex.: n8n Produção)" required />
          <input className="input" name="url" type="url" placeholder="https://n8n.seudominio.com/webhook/apnutri" required />
          <input className="input" name="events" defaultValue="*" placeholder="Eventos separados por vírgula" />
          <input className="input md:col-span-2" name="secret" placeholder="Secret HMAC (deixe vazio p/ gerar automático)" />
          <button className="btn btn-primary">Adicionar webhook</button>
        </form>

        <div className="space-y-2">
          {endpoints.map((ep) => (
            <div key={ep.id} className="flex flex-wrap items-center justify-between gap-2 rounded-xl border bg-white p-3 text-xs">
              <div>
                <p className="font-semibold text-sm">{ep.name}</p>
                <p className="text-[var(--muted)]">
                  {ep.url} · Eventos: {ep.events.join(", ")} · Último HTTP: {ep.lastStatus ?? "—"}
                  {ep.lastError ? ` (${ep.lastError})` : ""}
                </p>
              </div>
              <form action={deleteWebhookEndpoint}>
                <input type="hidden" name="id" value={ep.id} />
                <button className="text-red-700 underline">Remover</button>
              </form>
            </div>
          ))}
        </div>
      </div>
    </AdminShell>
  );
}
