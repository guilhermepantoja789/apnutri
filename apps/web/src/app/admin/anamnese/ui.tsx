"use client";

import { useActionState, useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import {
  ArrowDown,
  ArrowUp,
  Check,
  CheckCircle2,
  ClipboardCheck,
  Copy,
  FileHeart,
  Library,
  MessageCircle,
  Plus,
  Send,
  Sparkles,
  Trash2,
} from "lucide-react";
import type { ClinicalQuestionnaireKey, QuestionnaireQuestionSpec } from "@apnutri/nutrition";
import { saveAnamnesisStructured } from "@/app/admin/actions";
import {
  ActionFeedback,
  FormField,
  SubmitButton,
  type ActionState,
} from "@/components/admin/form-controls";
import { EmptyState, SectionCard, StatusBadge } from "@/components/admin/ui";
import { buildQuestionnairePortalPath } from "@/lib/questionnaires";

export type AnamnesisQuestion = QuestionnaireQuestionSpec;

export interface AdminAnamnesisFormDto {
  id: string;
  title: string;
  description: string;
  templateKey: string | null;
  shareScoreWithPatient: boolean;
  active: boolean;
  createdAtLabel: string;
  responsesCount: number;
  questions: QuestionnaireQuestionSpec[];
}

export interface LibraryCardItem {
  key: ClinicalQuestionnaireKey;
  shortName: string;
  title: string;
  description: string;
  category: string;
  estimatedMinutes: number;
  questionsCount: number;
  maxScore: number;
  unitLabel: string;
  domainsCount: number;
}

export interface PatientQuickSendItem {
  id: string;
  name: string;
  phone: string | null;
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

export function AnamneseAdminClient({
  initialForms,
  initialSelectedFormId,
  initialImportedKey,
  library,
  patients,
}: {
  initialForms: AdminAnamnesisFormDto[];
  initialSelectedFormId: string | null;
  initialImportedKey?: string | null;
  library: LibraryCardItem[];
  patients: PatientQuickSendItem[];
}) {
  const router = useRouter();
  const [forms, setForms] = useState<AdminAnamnesisFormDto[]>(initialForms);
  const [selectedId, setSelectedId] = useState<string | "new">(
    initialSelectedFormId || "new",
  );
  const [importingKey, setImportingKey] = useState<string | null>(null);
  const [banner, setBanner] = useState<{ tone: "ok" | "err"; text: string } | null>(() =>
    initialImportedKey
      ? {
          tone: "ok",
          text: `Questionário clínico (${initialImportedKey.toUpperCase()}) importado e pronto para envio!`,
        }
      : null,
  );
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [sendPatientId, setSendPatientId] = useState<string>(patients[0]?.id || "");
  const [sendingFormId, setSendingFormId] = useState<string | null>(null);
  const [sendResult, setSendResult] = useState<{
    formId: string;
    text: string;
    whatsappWebUrl: string | null;
    portalUrl: string;
  } | null>(null);

  useEffect(() => {
    setForms(initialForms);
  }, [initialForms]);

  const importedByKey = useMemo(() => {
    const map = new Map<string, AdminAnamnesisFormDto>();
    for (const form of forms) {
      if (form.templateKey && !map.has(form.templateKey)) {
        map.set(form.templateKey, form);
      }
    }
    return map;
  }, [forms]);

  const activeForm = useMemo(() => {
    if (selectedId === "new") return null;
    return forms.find((f) => f.id === selectedId) || null;
  }, [forms, selectedId]);

  async function handleImportTemplate(templateKey: ClinicalQuestionnaireKey) {
    setImportingKey(templateKey);
    setBanner(null);
    try {
      const res = await fetch("/api/admin/questionnaires", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ templateKey }),
      });
      const payload = await res.json().catch(() => ({}));
      if (!res.ok || !payload.form) {
        setBanner({
          tone: "err",
          text: payload.error || "Não foi possível importar o questionário.",
        });
        return;
      }
      const created: AdminAnamnesisFormDto = {
        id: payload.form.id,
        title: payload.form.title,
        description: payload.form.description || "",
        templateKey: payload.form.templateKey,
        shareScoreWithPatient: Boolean(payload.form.shareScoreWithPatient),
        active: Boolean(payload.form.active),
        createdAtLabel: new Date(payload.form.createdAt).toLocaleDateString("pt-BR"),
        responsesCount: payload.form.responsesCount ?? 0,
        questions: payload.form.questions || [],
      };
      setForms((prev) => [created, ...prev]);
      setSelectedId(created.id);
      setBanner({
        tone: "ok",
        text: `"${created.title}" importado com sucesso! Você pode personalizar as perguntas ou enviar o link ao paciente.`,
      });
      router.refresh();
    } finally {
      setImportingKey(null);
    }
  }

  async function copyPortalLink(formId: string) {
    const path = buildQuestionnairePortalPath(formId);
    const fullUrl =
      typeof window !== "undefined" ? `${window.location.origin}${path}` : path;
    try {
      await navigator.clipboard.writeText(fullUrl);
      setCopiedId(formId);
      setTimeout(() => setCopiedId((curr) => (curr === formId ? null : curr)), 2500);
    } catch {
      setBanner({ tone: "ok", text: `Link do portal: ${fullUrl}` });
    }
  }

  async function handleSendToPatient(formId: string) {
    if (!sendPatientId) {
      setBanner({ tone: "err", text: "Selecione um paciente para enviar o questionário." });
      return;
    }
    setSendingFormId(formId);
    setSendResult(null);
    try {
      const res = await fetch("/api/admin/questionnaires/send", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ formId, patientId: sendPatientId, sendWhatsapp: true }),
      });
      const payload = await res.json().catch(() => ({}));
      if (!res.ok) {
        setBanner({ tone: "err", text: payload.error || "Erro ao enviar questionário." });
        return;
      }
      const channels: string[] = [];
      if (payload.whatsappSent) channels.push("WhatsApp");
      if (payload.pushSent) channels.push("Notificação no app");
      const summary =
        channels.length > 0
          ? `Enviado via ${channels.join(" + ")}.`
          : "Link do portal gerado (WhatsApp automático não configurado neste ambiente).";
      setSendResult({
        formId,
        text: summary,
        whatsappWebUrl: payload.whatsappWebUrl || null,
        portalUrl: payload.portalUrl,
      });
    } finally {
      setSendingFormId(null);
    }
  }

  return (
    <div className="space-y-6">
      {banner && (
        <div
          className={`flex items-center justify-between gap-3 rounded-2xl border px-4 py-3 text-sm ${
            banner.tone === "ok"
              ? "border-emerald-200 bg-emerald-50/90 text-emerald-900"
              : "border-rose-200 bg-rose-50/90 text-rose-900"
          }`}
        >
          <span className="flex items-center gap-2 font-medium">
            <CheckCircle2 className="h-4 w-4 shrink-0" />
            {banner.text}
          </span>
          <button
            type="button"
            onClick={() => setBanner(null)}
            className="text-xs font-semibold underline opacity-75 hover:opacity-100"
          >
            Fechar
          </button>
        </div>
      )}

      {/* 1. Biblioteca Clínica (1-click import) */}
      <SectionCard
        title="Importar da Biblioteca Clínica"
        description="Questionários validados com cálculo automático de escore, subescores por domínio e evolução entre consultas."
        actions={
          <span className="inline-flex items-center gap-1.5 rounded-full bg-[color-mix(in_oklab,var(--brand)_12%,transparent)] px-3 py-1 text-xs font-semibold text-[var(--brand)]">
            <Library className="h-3.5 w-3.5" />4 protocolos prontos
          </span>
        }
      >
        <div className="grid gap-3.5 md:grid-cols-2 xl:grid-cols-4">
          {library.map((tpl) => {
            const existing = importedByKey.get(tpl.key);
            const isBusy = importingKey === tpl.key;
            return (
              <div
                key={tpl.key}
                className="flex flex-col justify-between rounded-2xl border border-[color-mix(in_oklab,var(--ink)_10%,transparent)] bg-[var(--paper)]/45 p-4 transition hover:border-[var(--brand)]/40"
              >
                <div className="space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className="rounded-full bg-white px-2.5 py-0.5 text-[11px] font-bold tracking-wide text-[var(--brand)] shadow-xs">
                      {tpl.shortName}
                    </span>
                    {existing ? (
                      <StatusBadge tone="success">Ativo</StatusBadge>
                    ) : (
                      <span className="text-[11px] text-[var(--muted)]">
                        ~{tpl.estimatedMinutes} min
                      </span>
                    )}
                  </div>
                  <h3 className="font-heading text-lg leading-snug text-[var(--ink)]">
                    {tpl.title}
                  </h3>
                  <p className="text-xs leading-relaxed text-[var(--muted)]">
                    {tpl.description}
                  </p>
                </div>

                <div className="mt-4 space-y-2.5 border-t border-[color-mix(in_oklab,var(--ink)_8%,transparent)] pt-3">
                  <div className="flex items-center justify-between text-[11px] text-[var(--muted)]">
                    <span>{tpl.questionsCount} perguntas</span>
                    <span>
                      {tpl.domainsCount} domínio(s) · máx {tpl.maxScore} {tpl.unitLabel}
                    </span>
                  </div>

                  <div className="flex items-center gap-2">
                    {existing ? (
                      <>
                        <button
                          type="button"
                          onClick={() => setSelectedId(existing.id)}
                          className="btn btn-ghost btn-sm flex-1"
                        >
                          <ClipboardCheck className="h-3.5 w-3.5" />
                          Abrir / Enviar
                        </button>
                        <button
                          type="button"
                          onClick={() => handleImportTemplate(tpl.key)}
                          disabled={isBusy}
                          className="btn btn-ghost btn-sm px-2.5"
                          title="Importar nova cópia editável"
                        >
                          <Plus className="h-3.5 w-3.5" />
                        </button>
                      </>
                    ) : (
                      <button
                        type="button"
                        onClick={() => handleImportTemplate(tpl.key)}
                        disabled={isBusy}
                        className="btn btn-primary btn-sm w-full"
                      >
                        <Sparkles className="h-3.5 w-3.5" />
                        {isBusy ? "Importando…" : "Importar em 1 clique"}
                      </button>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </SectionCard>

      {/* 2. Lista de Formulários + Envio Rápido */}
      <SectionCard
        title={`Formulários da Clínica (${forms.length})`}
        description="Alterne entre sua anamnese personalizada e os questionários clínicos importados, ou envie um link direto ao paciente."
        actions={
          <button
            type="button"
            onClick={() => setSelectedId("new")}
            className="btn btn-ghost btn-sm"
          >
            <Plus className="h-4 w-4" />
            Novo formulário livre
          </button>
        }
      >
        {forms.length === 0 ? (
          <EmptyState
            compact
            icon={<FileHeart className="h-5 w-5" />}
            title="Nenhum formulário criado ainda"
            description="Importe um questionário da Biblioteca Clínica acima ou crie sua própria anamnese livre abaixo."
          />
        ) : (
          <div className="space-y-4">
            <div className="grid gap-2.5 md:grid-cols-2 lg:grid-cols-3">
              {forms.map((f) => {
                const isSelected = selectedId === f.id;
                return (
                  <div
                    key={f.id}
                    className={`rounded-2xl border p-3.5 transition ${
                      isSelected
                        ? "border-[var(--brand)] bg-[color-mix(in_oklab,var(--brand)_6%,white)] shadow-xs"
                        : "border-[color-mix(in_oklab,var(--ink)_10%,transparent)] bg-white hover:border-[var(--brand)]/40"
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => setSelectedId(f.id)}
                      className="w-full text-left"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="truncate text-sm font-semibold text-[var(--ink)]">
                          {f.title}
                        </span>
                        {f.templateKey ? (
                          <StatusBadge tone="info">{f.templateKey.toUpperCase()}</StatusBadge>
                        ) : (
                          <StatusBadge tone="neutral">Livre</StatusBadge>
                        )}
                      </div>
                      <p className="mt-1 text-xs text-[var(--muted)]">
                        {f.questions.length} pergunta(s) · {f.responsesCount} resposta(s)
                        {f.active ? "" : " · Inativo"}
                      </p>
                    </button>
                    <div className="mt-2.5 flex items-center gap-1.5 border-t border-[color-mix(in_oklab,var(--ink)_8%,transparent)] pt-2">
                      <button
                        type="button"
                        onClick={() => copyPortalLink(f.id)}
                        className="btn btn-ghost btn-sm flex-1 text-xs"
                      >
                        {copiedId === f.id ? (
                          <>
                            <Check className="h-3.5 w-3.5 text-emerald-600" />
                            Link copiado!
                          </>
                        ) : (
                          <>
                            <Copy className="h-3.5 w-3.5" />
                            Copiar link
                          </>
                        )}
                      </button>
                      <button
                        type="button"
                        onClick={() => setSelectedId(f.id)}
                        className="btn btn-ghost btn-sm text-xs"
                      >
                        Editar
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>

            {activeForm && patients.length > 0 && (
              <div className="rounded-2xl border border-[color-mix(in_oklab,var(--brand)_20%,transparent)] bg-[var(--paper)]/55 p-4">
                <div className="flex flex-col gap-3 md:flex-row md:items-end">
                  <div className="flex-1">
                    <label className="mb-1 block text-xs font-semibold text-[var(--ink)]">
                      Enviar &ldquo;{activeForm.title}&rdquo; para um paciente
                    </label>
                    <select
                      className="input"
                      value={sendPatientId}
                      onChange={(e) => setSendPatientId(e.target.value)}
                    >
                      {patients.map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.name}
                          {p.phone ? ` · ${p.phone}` : " (sem WhatsApp cadastrado)"}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => handleSendToPatient(activeForm.id)}
                      disabled={sendingFormId === activeForm.id}
                      className="btn btn-primary btn-sm"
                    >
                      <Send className="h-3.5 w-3.5" />
                      {sendingFormId === activeForm.id
                        ? "Enviando…"
                        : "Enviar via Portal / WhatsApp"}
                    </button>
                    <button
                      type="button"
                      onClick={() => copyPortalLink(activeForm.id)}
                      className="btn btn-ghost btn-sm"
                    >
                      <Copy className="h-3.5 w-3.5" />
                      Copiar link direto
                    </button>
                  </div>
                </div>

                {sendResult && sendResult.formId === activeForm.id && (
                  <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-emerald-200 bg-white px-3.5 py-2.5 text-xs text-emerald-900">
                    <span>{sendResult.text}</span>
                    <div className="flex items-center gap-2">
                      {sendResult.whatsappWebUrl && (
                        <a
                          href={sendResult.whatsappWebUrl}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-2.5 py-1 font-semibold text-white hover:bg-emerald-700"
                        >
                          <MessageCircle className="h-3.5 w-3.5" />
                          Abrir no WhatsApp Web
                        </a>
                      )}
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>
        )}
      </SectionCard>

      {/* 3. Editor Estruturado do Formulário Selecionado */}
      <AnamneseBuilderClient
        key={activeForm?.id || "new"}
        formId={activeForm?.id}
        templateKey={activeForm?.templateKey || null}
        initialTitle={activeForm?.title || "Nova anamnese"}
        initialDescription={activeForm?.description || ""}
        initialShareScoreWithPatient={activeForm?.shareScoreWithPatient ?? false}
        initialActive={activeForm?.active ?? true}
        initialQuestions={activeForm?.questions || []}
      />
    </div>
  );
}

export function AnamneseBuilderClient({
  formId,
  templateKey,
  initialTitle,
  initialDescription,
  initialShareScoreWithPatient = false,
  initialActive = true,
  initialQuestions,
}: {
  formId?: string;
  templateKey?: string | null;
  initialTitle: string;
  initialDescription: string;
  initialShareScoreWithPatient?: boolean;
  initialActive?: boolean;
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
      <input type="hidden" name="shareScoreWithPatientPresent" value="1" />
      <input type="hidden" name="activePresent" value="1" />

      <ActionFeedback state={state} />

      <SectionCard
        title={formId ? "Configuração do Formulário Selecionado" : "Novo Formulário de Anamnese"}
        description={
          templateKey
            ? `Baseado no protocolo clínico ${templateKey.toUpperCase()} — o cálculo de escore é executado automaticamente no servidor.`
            : "Exibido ao paciente antes do preenchimento no portal e no WhatsApp."
        }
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

        <div className="mt-4 flex flex-wrap items-center gap-5 border-t border-[color-mix(in_oklab,var(--ink)_8%,transparent)] pt-4 text-sm">
          <label className="inline-flex cursor-pointer items-center gap-2 font-medium text-[var(--ink)]">
            <input
              type="checkbox"
              name="active"
              defaultChecked={initialActive}
              className="h-4 w-4 accent-[var(--brand)]"
            />
            Disponível no portal do paciente
          </label>

          {templateKey && (
            <label className="inline-flex cursor-pointer items-center gap-2 font-medium text-[var(--ink)]">
              <input
                type="checkbox"
                name="shareScoreWithPatient"
                defaultChecked={initialShareScoreWithPatient}
                className="h-4 w-4 accent-[var(--brand)]"
              />
              <span>
                Liberar resumo neutro ao paciente após envio{" "}
                <span className="text-xs font-normal text-[var(--muted)]">
                  (sem termos clínicos alarmistas)
                </span>
              </span>
            </label>
          )}
        </div>
      </SectionCard>

      <SectionCard
        title={`Perguntas (${questions.length})`}
        description="Ordene, edite ou adicione perguntas. Nos questionários clínicos, mantenha as chaves dos itens para preservar o motor de escore."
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
                className="space-y-3 rounded-2xl border border-[color-mix(in_oklab,var(--ink)_10%,transparent)] bg-[var(--paper)]/45 p-4"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <span className="text-xs font-semibold text-[var(--muted)]">
                      Pergunta #{idx + 1}
                    </span>
                    {q.domainLabel && (
                      <span className="rounded-full bg-white px-2 py-0.5 text-[10px] font-semibold text-[var(--brand)]">
                        {q.domainLabel}
                      </span>
                    )}
                  </div>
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

                <div className="grid gap-3 md:grid-cols-[1fr_180px_170px]">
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
                      <option value="likert_0_4">Escala Likert 0–4</option>
                      <option value="single_choice">Múltipla escolha</option>
                      <option value="bristol_scale">Escala de Bristol (1–7)</option>
                      <option value="frequency">Frequência alimentar</option>
                    </select>
                  </FormField>
                </div>

                {Array.isArray(q.options) && q.options.length > 0 && (
                  <div className="flex flex-wrap gap-1.5 pt-1">
                    {q.options.map((opt) => (
                      <span
                        key={opt.value}
                        className="inline-flex items-center gap-1 rounded-lg border border-[color-mix(in_oklab,var(--ink)_10%,transparent)] bg-white px-2 py-0.5 text-[11px] text-[var(--muted)]"
                      >
                        <span>{opt.label}</span>
                        <strong className="text-[var(--ink)]">({opt.points} pts)</strong>
                      </span>
                    ))}
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </SectionCard>

      <div className="flex justify-end">
        <SubmitButton pendingLabel="Salvando formulário…">
          {formId ? "Salvar alterações do formulário" : "Criar formulário"}
        </SubmitButton>
      </div>
    </form>
  );
}
