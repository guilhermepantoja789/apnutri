"use client";

import { useActionState, useState } from "react";
import { Plus, Trash2, ArrowUp, ArrowDown, FileHeart } from "lucide-react";
import { saveAnamnesisStructured } from "@/app/admin/actions";
import { ActionFeedback, FormField, SubmitButton, type ActionState } from "@/components/admin/form-controls";
import { EmptyState, SectionCard } from "@/components/admin/ui";

export interface AnamnesisQuestion {
  id: string;
  label: string;
  type: string;
}

function slugifyId(label: string, fallbackIdx: number): string {
  const s = label
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "")
    .slice(0, 28);
  return s || `pergunta_${fallbackIdx + 1}`;
}

export function AnamneseBuilderClient({
  formId,
  initialTitle,
  initialDescription,
  initialQuestions,
}: {
  formId?: string;
  initialTitle: string;
  initialDescription: string;
  initialQuestions: AnamnesisQuestion[];
}) {
  const [state, action] = useActionState<ActionState, FormData>(saveAnamnesisStructured, null);
  const [questions, setQuestions] = useState<AnamnesisQuestion[]>(initialQuestions);

  function addQuestion() {
    setQuestions((prev) => [
      ...prev,
      { id: `pergunta_${prev.length + 1}`, label: "", type: "text" },
    ]);
  }

  function updateQuestion(idx: number, patch: Partial<AnamnesisQuestion>) {
    setQuestions((prev) =>
      prev.map((q, i) => {
        if (i !== idx) return q;
        const next = { ...q, ...patch };
        if (patch.label !== undefined && /^pergunta_\d+$/.test(q.id)) {
          next.id = slugifyId(patch.label, idx);
        }
        return next;
      }),
    );
  }

  function moveQuestion(idx: number, dir: -1 | 1) {
    setQuestions((prev) => {
      const target = idx + dir;
      if (target < 0 || target >= prev.length) return prev;
      const copy = [...prev];
      [copy[idx], copy[target]] = [copy[target], copy[idx]];
      return copy;
    });
  }

  function removeQuestion(idx: number) {
    setQuestions((prev) => prev.filter((_, i) => i !== idx));
  }

  return (
    <form action={action} className="space-y-6">
      {formId && <input type="hidden" name="id" value={formId} />}
      <input type="hidden" name="questionsJson" value={JSON.stringify(questions)} />

      <ActionFeedback state={state} />

      <SectionCard
        title="Cabeçalho do Questionário"
        description="Exibido ao paciente antes do preenchimento no portal e no WhatsApp."
      >
        <div className="grid gap-4 md:grid-cols-2">
          <FormField label="Título do formulário" required>
            <input className="input" name="title" defaultValue={initialTitle} required />
          </FormField>
          <FormField label="Descrição breve">
            <input
              className="input"
              name="description"
              defaultValue={initialDescription}
              placeholder="Questionário inicial para conhecermos sua rotina"
            />
          </FormField>
        </div>
      </SectionCard>

      <SectionCard
        title={`Perguntas (${questions.length})`}
        description="Ordene, edite ou adicione perguntas. As alterações valem tanto para o site quanto para o fluxo do WhatsApp."
        actions={
          <button type="button" onClick={addQuestion} className="btn btn-ghost btn-sm">
            <Plus className="h-4 w-4" />
            Adicionar pergunta
          </button>
        }
      >
        {questions.length === 0 ? (
          <EmptyState
            compact
            icon={<FileHeart className="h-5 w-5" />}
            title="Nenhuma pergunta cadastrada"
            description="Adicione perguntas para montar sua anamnese nutricional inicial."
            action={
              <button type="button" onClick={addQuestion} className="btn btn-primary btn-sm">
                <Plus className="h-4 w-4" />
                Adicionar primeira pergunta
              </button>
            }
          />
        ) : (
          <div className="space-y-3">
            {questions.map((q, idx) => (
              <div
                key={`${idx}-${q.id}`}
                className="rounded-2xl border border-[color-mix(in_oklab,var(--ink)_10%,transparent)] bg-[var(--paper)]/45 p-4 space-y-3"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-[var(--muted)]">Pergunta #{idx + 1}</span>
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => moveQuestion(idx, -1)}
                      disabled={idx === 0}
                      className="rounded-lg p-1.5 text-[var(--muted)] hover:bg-white disabled:opacity-30"
                      title="Subir"
                    >
                      <ArrowUp className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => moveQuestion(idx, 1)}
                      disabled={idx === questions.length - 1}
                      className="rounded-lg p-1.5 text-[var(--muted)] hover:bg-white disabled:opacity-30"
                      title="Descer"
                    >
                      <ArrowDown className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => removeQuestion(idx)}
                      className="rounded-lg p-1.5 text-rose-600 hover:bg-rose-50"
                      title="Remover pergunta"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>

                <div className="grid gap-3 md:grid-cols-[1fr_180px_160px]">
                  <FormField label="Texto da pergunta" required>
                    <input
                      className="input"
                      value={q.label}
                      onChange={(e) => updateQuestion(idx, { label: e.target.value })}
                      placeholder="Ex.: Qual é o seu principal objetivo agora?"
                      required
                    />
                  </FormField>
                  <FormField label="Identificador (chave)">
                    <input
                      className="input font-mono text-xs"
                      value={q.id}
                      onChange={(e) => updateQuestion(idx, { id: e.target.value })}
                      placeholder="objetivo"
                    />
                  </FormField>
                  <FormField label="Tipo de resposta">
                    <select
                      className="input"
                      value={q.type || "text"}
                      onChange={(e) => updateQuestion(idx, { type: e.target.value })}
                    >
                      <option value="text">Texto</option>
                      <option value="textarea">Texto longo</option>
                      <option value="number">Número</option>
                      <option value="yesno">Sim / Não</option>
                    </select>
                  </FormField>
                </div>
              </div>
            ))}
          </div>
        )}
      </SectionCard>

      <div className="flex justify-end">
        <SubmitButton pendingLabel="Salvando anamnese…">Salvar formulário de anamnese</SubmitButton>
      </div>
    </form>
  );
}
