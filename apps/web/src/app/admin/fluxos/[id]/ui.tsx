"use client";

import { useActionState, useState } from "react";
import { Code2, Layers } from "lucide-react";
import { saveFlowStructured } from "@/app/admin/actions";
import { ActionFeedback, FormField, SubmitButton, type ActionState } from "@/components/admin/form-controls";
import { SectionCard, StatusBadge } from "@/components/admin/ui";

interface FlowNode {
  id: string;
  type: string;
  text?: string;
  action?: string;
  next?: string;
  options?: Array<{ label: string; next?: string; action?: string }>;
}

interface FlowDef {
  start?: string;
  nodes?: FlowNode[];
}

export function FlowEditorClient({
  flowId,
  initialName,
  initialActive,
  initialDefinition,
}: {
  flowId: string;
  initialName: string;
  initialActive: boolean;
  initialDefinition: FlowDef;
}) {
  const [state, action] = useActionState<ActionState, FormData>(saveFlowStructured, null);
  const [mode, setMode] = useState<"visual" | "json">("visual");
  const [def, setDef] = useState<FlowDef>(initialDefinition);
  const [rawJson, setRawJson] = useState(JSON.stringify(initialDefinition, null, 2));
  const [jsonErr, setJsonErr] = useState<string | null>(null);

  function updateNodeText(idx: number, text: string) {
    const nextNodes = (def.nodes || []).map((n, i) => (i === idx ? { ...n, text } : n));
    const nextDef = { ...def, nodes: nextNodes };
    setDef(nextDef);
    setRawJson(JSON.stringify(nextDef, null, 2));
  }

  function updateOptionLabel(nodeIdx: number, optIdx: number, label: string) {
    const nextNodes = (def.nodes || []).map((n, i) => {
      if (i !== nodeIdx || !Array.isArray(n.options)) return n;
      return {
        ...n,
        options: n.options.map((o, j) => (j === optIdx ? { ...o, label } : o)),
      };
    });
    const nextDef = { ...def, nodes: nextNodes };
    setDef(nextDef);
    setRawJson(JSON.stringify(nextDef, null, 2));
  }

  function handleJsonChange(val: string) {
    setRawJson(val);
    try {
      const parsed = JSON.parse(val) as FlowDef;
      setDef(parsed);
      setJsonErr(null);
    } catch (e) {
      setJsonErr(e instanceof Error ? e.message : "JSON inválido");
    }
  }

  const nodes = Array.isArray(def.nodes) ? def.nodes : [];

  return (
    <form action={action} className="space-y-6">
      <input type="hidden" name="id" value={flowId} />
      <input type="hidden" name="definition" value={rawJson} />

      <ActionFeedback state={state} />

      <SectionCard title="Configuração do Fluxo">
        <div className="grid gap-4 sm:grid-cols-[1fr_auto] sm:items-end">
          <FormField label="Nome do fluxo" required>
            <input className="input" name="name" defaultValue={initialName} required />
          </FormField>
          <label className="flex items-center gap-2 rounded-xl border border-[color-mix(in_oklab,var(--ink)_10%,transparent)] bg-[var(--paper)]/50 px-4 py-2.5 text-sm">
            <input type="checkbox" name="active" defaultChecked={initialActive} className="accent-[var(--brand)]" />
            Fluxo ativo
          </label>
        </div>
      </SectionCard>

      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={() => setMode("visual")}
          className={`inline-flex items-center gap-1.5 rounded-full px-4 py-1.5 text-xs font-semibold transition ${
            mode === "visual"
              ? "bg-[var(--brand)] text-white"
              : "border border-[color-mix(in_oklab,var(--ink)_10%,transparent)] bg-[var(--surface)]"
          }`}
        >
          <Layers className="h-3.5 w-3.5" />
          Editor visual de mensagens ({nodes.length} passos)
        </button>
        <button
          type="button"
          onClick={() => setMode("json")}
          className={`inline-flex items-center gap-1.5 rounded-full px-4 py-1.5 text-xs font-semibold transition ${
            mode === "json"
              ? "bg-[var(--brand)] text-white"
              : "border border-[color-mix(in_oklab,var(--ink)_10%,transparent)] bg-[var(--surface)]"
          }`}
        >
          <Code2 className="h-3.5 w-3.5" />
          JSON avançado
        </button>
      </div>

      {mode === "visual" ? (
        <div className="space-y-3">
          {nodes.map((node, idx) => (
            <div key={`${node.id}-${idx}`} className="card space-y-3 p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <code className="rounded-lg bg-[var(--paper)] px-2 py-0.5 text-xs font-semibold">{node.id}</code>
                  <StatusBadge tone="info">{node.type}</StatusBadge>
                  {def.start === node.id && <StatusBadge tone="success">Início</StatusBadge>}
                </div>
                {node.action && (
                  <span className="text-xs text-[var(--muted)]">
                    Ação: <code>{node.action}</code>
                  </span>
                )}
              </div>

              <FormField label="Mensagem enviada ao paciente">
                <textarea
                  className="input min-h-20 text-sm"
                  value={node.text || ""}
                  onChange={(e) => updateNodeText(idx, e.target.value)}
                />
              </FormField>

              {Array.isArray(node.options) && node.options.length > 0 && (
                <div className="space-y-2">
                  <p className="text-xs font-semibold text-[var(--muted)]">Opções / Botões</p>
                  <div className="grid gap-2 sm:grid-cols-2">
                    {node.options.map((opt, oIdx) => (
                      <div key={oIdx} className="rounded-xl border border-[color-mix(in_oklab,var(--ink)_8%,transparent)] bg-[var(--paper)]/50 p-2.5 space-y-1">
                        <input
                          className="input !py-1.5 text-xs"
                          value={opt.label}
                          onChange={(e) => updateOptionLabel(idx, oIdx, e.target.value)}
                        />
                        <p className="text-[11px] text-[var(--muted)]">
                          Próximo: <code>{opt.next || "—"}</code>
                          {opt.action ? ` · Ação: ${opt.action}` : ""}
                        </p>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          ))}
        </div>
      ) : (
        <SectionCard
          title="Definição JSON do Fluxo"
          description="Nós suportados: message, buttons, list, question, action, condition. Ações: list_appointment_types, list_available_days, list_slots, create_appointment, list_my_appointments, cancel_appointment, send_latest_plan, start_anamnesis, anamnesis_next, send_pix, join_waitlist, followup_next, goto_flow:slug."
        >
          <textarea
            className="input min-h-[26rem] font-mono text-xs"
            value={rawJson}
            onChange={(e) => handleJsonChange(e.target.value)}
          />
          {jsonErr && <p className="mt-2 text-xs font-medium text-rose-700">Erro de sintaxe JSON: {jsonErr}</p>}
        </SectionCard>
      )}

      <div className="flex justify-end">
        <SubmitButton pendingLabel="Salvando fluxo…" disabled={Boolean(jsonErr)}>
          Salvar fluxo
        </SubmitButton>
      </div>
    </form>
  );
}
