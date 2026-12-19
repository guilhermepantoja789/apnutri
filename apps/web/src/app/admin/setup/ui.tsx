"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  CheckCircle2,
  AlertTriangle,
  Clock,
  Sparkles,
  RefreshCw,
  ArrowRight,
  Activity,
  Bot,
  Webhook,
} from "lucide-react";
import type { CheckCategory, CheckStatus, DiagnosticCheck, SetupSummary } from "@/lib/setup-diagnostics";
import { StatusBadge } from "@/components/admin/ui";

const CATEGORY_ORDER: CheckCategory[] = ["infra", "clinic", "channels", "optional"];

const CATEGORY_TITLES: Record<CheckCategory, { title: string; description: string }> = {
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

const STATUS_META: Record<CheckStatus, { label: string; tone: "success" | "warning" | "danger" | "neutral" }> = {
  ok: { label: "Configurado", tone: "success" },
  pending: { label: "Pendente", tone: "danger" },
  warning: { label: "Atenção", tone: "warning" },
  optional: { label: "Opcional", tone: "neutral" },
};

export function SetupDiagnosticsClient({
  checks,
  summary,
  checkedAt,
}: {
  checks: DiagnosticCheck[];
  summary: SetupSummary;
  checkedAt: string;
}) {
  const router = useRouter();
  const [filter, setFilter] = useState<"all" | "attention" | "ok" | "optional">("all");
  const [refreshing, setRefreshing] = useState(false);
  const [testResult, setTestResult] = useState<{ ok: boolean; text: string } | null>(null);
  const [testing, setTesting] = useState<string | null>(null);

  function handleRefresh() {
    setRefreshing(true);
    router.refresh();
    setTimeout(() => setRefreshing(false), 600);
  }

  async function runQuickTest(kind: "health" | "ai" | "webhook") {
    setTesting(kind);
    setTestResult(null);
    try {
      if (kind === "health") {
        const res = await fetch("/api/health");
        const data = await res.json();
        setTestResult({
          ok: res.ok && data.ok,
          text: res.ok && data.ok ? "Endpoint /api/health respondeu OK (PostgreSQL operacional)." : "Falha no /api/health.",
        });
      } else if (kind === "ai") {
        const res = await fetch("/api/admin/ai/test", { method: "POST" });
        const data = await res.json();
        setTestResult({
          ok: Boolean(data.ok),
          text: data.ok
            ? `IA respondeu com sucesso (${data.provider} / ${data.model}): ${data.reply}`
            : `Falha ao testar IA: ${data.error || "verifique AI_API_KEY no .env"}`,
        });
      } else {
        const res = await fetch("/api/admin/webhooks/test", { method: "POST" });
        const data = await res.json().catch(() => ({}));
        setTestResult({
          ok: res.ok,
          text: res.ok
            ? "Evento test.ping enfileirado para todos os webhooks ativos!"
            : `Erro ao enfileirar webhook: ${data.error || res.statusText}`,
        });
      }
    } catch (err) {
      setTestResult({ ok: false, text: err instanceof Error ? err.message : "Erro ao executar teste." });
    } finally {
      setTesting(null);
    }
  }

  const filtered = checks.filter((c) => {
    if (filter === "attention") return c.status === "pending" || c.status === "warning";
    if (filter === "ok") return c.status === "ok";
    if (filter === "optional") return !c.required;
    return true;
  });

  const attentionCount = checks.filter((c) => c.status === "pending" || c.status === "warning").length;

  return (
    <div className="space-y-6">
      {/* Progress hero card */}
      <div className="card p-6">
        <div className="flex flex-col gap-5 lg:flex-row lg:items-center lg:justify-between">
          <div className="space-y-2">
            <div className="flex flex-wrap items-center gap-2">
              <StatusBadge tone={summary.essentialPending === 0 ? "success" : "warning"} dot>
                {summary.essentialPending === 0
                  ? "Aplicação pronta para uso"
                  : `${summary.essentialPending} item(ns) essencial(is) pendente(s)`}
              </StatusBadge>
              <span className="text-xs text-[var(--muted)]">
                Última verificação: {new Date(checkedAt).toLocaleTimeString("pt-BR")}
              </span>
            </div>
            <h2 className="font-heading text-2xl">
              Prontidão essencial: {summary.readinessPct}% ({summary.essentialOk} de {summary.essentialTotal})
            </h2>
            <p className="text-sm text-[var(--muted)]">
              Recursos opcionais ativos: {summary.optionalOk} de {summary.optionalTotal}. Use os atalhos abaixo para
              corrigir pendências ou testar as integrações ao vivo.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={handleRefresh}
              className="btn btn-primary btn-sm"
              disabled={refreshing}
            >
              <RefreshCw className={`h-4 w-4 ${refreshing ? "animate-spin" : ""}`} />
              Revalidar agora
            </button>
          </div>
        </div>

        <div className="mt-5 h-2.5 w-full overflow-hidden rounded-full bg-[color-mix(in_oklab,var(--ink)_9%,transparent)]">
          <div
            className={`h-full rounded-full transition-all duration-500 ${
              summary.readinessPct === 100 ? "bg-emerald-600" : "bg-[var(--brand)]"
            }`}
            style={{ width: `${summary.readinessPct}%` }}
          />
        </div>

        {/* Live test actions */}
        <div className="mt-5 flex flex-wrap items-center gap-2 border-t border-[color-mix(in_oklab,var(--ink)_7%,transparent)] pt-4">
          <span className="mr-1 text-xs font-semibold text-[var(--muted)]">Testes rápidos:</span>
          <button
            type="button"
            onClick={() => runQuickTest("health")}
            disabled={testing !== null}
            className="btn btn-ghost btn-sm"
          >
            <Activity className="h-3.5 w-3.5" />
            {testing === "health" ? "Verificando…" : "Testar /api/health"}
          </button>
          <button
            type="button"
            onClick={() => runQuickTest("ai")}
            disabled={testing !== null}
            className="btn btn-ghost btn-sm"
          >
            <Bot className="h-3.5 w-3.5" />
            {testing === "ai" ? "Testando IA…" : "Testar IA Nutricional"}
          </button>
          <button
            type="button"
            onClick={() => runQuickTest("webhook")}
            disabled={testing !== null}
            className="btn btn-ghost btn-sm"
          >
            <Webhook className="h-3.5 w-3.5" />
            {testing === "webhook" ? "Enviando…" : "Ping em Webhooks"}
          </button>
        </div>

        {testResult && (
          <div
            className={`mt-3 rounded-xl border px-3.5 py-2.5 text-xs font-medium ${
              testResult.ok
                ? "border-emerald-200 bg-emerald-50 text-emerald-900"
                : "border-rose-200 bg-rose-50 text-rose-900"
            }`}
          >
            {testResult.text}
          </div>
        )}
      </div>

      {/* Filter pills */}
      <div className="flex flex-wrap items-center gap-2">
        {[
          { key: "all", label: `Todos (${checks.length})` },
          { key: "attention", label: `Pendentes / Atenção (${attentionCount})` },
          { key: "ok", label: `Configurados (${checks.filter((c) => c.status === "ok").length})` },
          { key: "optional", label: `Opcionais (${checks.filter((c) => !c.required).length})` },
        ].map((tab) => (
          <button
            key={tab.key}
            type="button"
            onClick={() => setFilter(tab.key as typeof filter)}
            className={`rounded-full px-3.5 py-1.5 text-xs font-semibold transition ${
              filter === tab.key
                ? "bg-[var(--brand)] text-white shadow-sm"
                : "border border-[color-mix(in_oklab,var(--ink)_10%,transparent)] bg-[var(--surface)] text-[var(--ink)] hover:bg-white"
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {/* Grouped check cards */}
      {CATEGORY_ORDER.map((cat) => {
        const items = filtered.filter((c) => c.category === cat);
        if (items.length === 0) return null;
        const meta = CATEGORY_TITLES[cat];
        return (
          <section key={cat} className="space-y-3">
            <div>
              <h3 className="font-heading text-2xl">{meta.title}</h3>
              <p className="text-xs text-[var(--muted)]">{meta.description}</p>
            </div>
            <div className="grid gap-3 md:grid-cols-2">
              {items.map((item) => {
                const st = STATUS_META[item.status];
                const Icon =
                  item.status === "ok"
                    ? CheckCircle2
                    : item.status === "warning"
                      ? AlertTriangle
                      : item.status === "pending"
                        ? Clock
                        : Sparkles;
                const iconColor =
                  item.status === "ok"
                    ? "text-emerald-600 bg-emerald-50"
                    : item.status === "warning"
                      ? "text-amber-600 bg-amber-50"
                      : item.status === "pending"
                        ? "text-rose-600 bg-rose-50"
                        : "text-stone-500 bg-stone-100";

                return (
                  <div key={item.id} className="card flex flex-col justify-between gap-3 p-4">
                    <div className="space-y-2">
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex items-start gap-2.5 min-w-0">
                          <div className={`mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-xl ${iconColor}`}>
                            <Icon className="h-4 w-4" />
                          </div>
                          <div className="min-w-0">
                            <p className="font-semibold text-sm leading-snug text-[var(--ink)]">{item.title}</p>
                            <p className="text-xs text-[var(--muted)]">{item.description}</p>
                          </div>
                        </div>
                        <StatusBadge tone={st.tone} className="shrink-0">
                          {st.label}
                        </StatusBadge>
                      </div>

                      <div className="rounded-xl bg-[var(--paper)]/75 px-3 py-2 text-xs text-[var(--ink)]">
                        {item.detail}
                      </div>

                      {item.hint && (
                        <p className="text-xs text-amber-900/90">
                          <strong>Como resolver:</strong> {item.hint}
                        </p>
                      )}
                    </div>

                    <div className="flex items-center justify-between gap-2 border-t border-[color-mix(in_oklab,var(--ink)_6%,transparent)] pt-2.5">
                      <span className="text-[11px] font-medium text-[var(--muted)]">
                        {item.required ? "Item essencial" : "Item opcional"}
                      </span>
                      {item.actionHref && (
                        <Link
                          href={item.actionHref}
                          className="inline-flex items-center gap-1 text-xs font-semibold text-[var(--brand)] hover:underline"
                        >
                          {item.actionLabel || "Configurar"}
                          <ArrowRight className="h-3.5 w-3.5" />
                        </Link>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </section>
        );
      })}

      {filtered.length === 0 && (
        <div className="card p-8 text-center">
          <CheckCircle2 className="mx-auto h-10 w-10 text-emerald-600" />
          <p className="font-heading mt-3 text-xl">Nenhum item nesta categoria</p>
          <p className="mt-1 text-sm text-[var(--muted)]">
            {filter === "attention"
              ? "Excelente! Não há pendências ou alertas no diagnóstico atual."
              : "Tente selecionar outro filtro acima para ver os demais itens."}
          </p>
        </div>
      )}
    </div>
  );
}
