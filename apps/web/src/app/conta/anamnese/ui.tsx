"use client";

import { useMemo, useState } from "react";
import {
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  ClipboardCheck,
  HeartHandshake,
  RotateCcw,
} from "lucide-react";
import type { QuestionnaireQuestionSpec } from "@apnutri/nutrition";
import type { PatientSafeScoreSummary } from "@/lib/questionnaires";
import { submitPatientAnamnesis } from "@/app/conta/actions";

export interface PatientAnamnesisFormDto {
  id: string;
  title: string;
  description: string;
  templateKey: string | null;
  shareScoreWithPatient: boolean;
  questions: QuestionnaireQuestionSpec[];
  lastSubmittedAtLabel: string | null;
  lastPatientSummary: PatientSafeScoreSummary | null;
}

interface WizardStep {
  key: string;
  title: string;
  questions: QuestionnaireQuestionSpec[];
}

function buildSteps(questions: QuestionnaireQuestionSpec[]): WizardStep[] {
  if (questions.length === 0) return [];

  const hasDomains = questions.some((q) => Boolean(q.domain));
  if (hasDomains) {
    const groups = new Map<string, WizardStep>();
    for (const q of questions) {
      const key = q.domain || "geral";
      const title = q.domainLabel || "Informações gerais";
      const existing = groups.get(key);
      if (existing) {
        existing.questions.push(q);
      } else {
        groups.set(key, { key, title, questions: [q] });
      }
    }
    return Array.from(groups.values());
  }

  const chunkSize = 4;
  const steps: WizardStep[] = [];
  for (let i = 0; i < questions.length; i += chunkSize) {
    const idx = Math.floor(i / chunkSize) + 1;
    steps.push({
      key: `etapa_${idx}`,
      title: questions.length <= chunkSize ? "Suas respostas" : `Etapa ${idx}`,
      questions: questions.slice(i, i + chunkSize),
    });
  }
  return steps;
}

function BristolIllustration({ type }: { type: number }) {
  // Clean clinical vector silhouettes representing Bristol types 1-7
  return (
    <svg viewBox="0 0 88 32" className="h-7 w-20 shrink-0" aria-hidden="true">
      {type === 1 && (
        <g fill="#7C5A3C">
          <circle cx="14" cy="16" r="5.5" />
          <circle cx="30" cy="13" r="5" />
          <circle cx="44" cy="19" r="5.5" />
          <circle cx="60" cy="14" r="4.8" />
          <circle cx="74" cy="17" r="5.2" />
        </g>
      )}
      {type === 2 && (
        <g fill="#7C5A3C">
          <circle cx="16" cy="16" r="6.5" />
          <circle cx="27" cy="15" r="7" />
          <circle cx="39" cy="17" r="6.8" />
          <circle cx="51" cy="15" r="7" />
          <circle cx="63" cy="16" r="6.5" />
          <circle cx="73" cy="16" r="5.5" />
        </g>
      )}
      {type === 3 && (
        <g>
          <rect x="8" y="9" width="72" height="14" rx="7" fill="#8B6341" />
          <path
            d="M22 10 L25 17 M38 11 L36 21 M54 10 L57 19 M68 11 L66 18"
            stroke="#F6F1E7"
            strokeWidth="1.6"
            strokeLinecap="round"
          />
        </g>
      )}
      {type === 4 && (
        <path
          d="M10 17 C24 10, 40 22, 56 15 C66 11, 74 14, 79 16"
          fill="none"
          stroke="#7E5A3B"
          strokeWidth="11"
          strokeLinecap="round"
        />
      )}
      {type === 5 && (
        <g fill="#9A704B">
          <rect x="8" y="10" width="18" height="12" rx="6" />
          <rect x="31" y="9" width="22" height="13" rx="6.5" />
          <rect x="58" y="11" width="21" height="11" rx="5.5" />
        </g>
      )}
      {type === 6 && (
        <g fill="#A87C54" opacity="0.92">
          <path d="M8 18 Q15 9 24 15 Q32 21 38 14 Q45 10 52 17 Q60 22 68 14 Q75 11 80 18 Q74 25 62 23 Q50 26 38 22 Q24 25 14 23 Z" />
        </g>
      )}
      {type === 7 && (
        <g fill="#B3895E" opacity="0.85">
          <ellipse cx="44" cy="19" rx="34" ry="7" />
          <circle cx="20" cy="12" r="2.2" />
          <circle cx="67" cy="11" r="2.5" />
          <circle cx="52" cy="10" r="1.8" />
        </g>
      )}
    </svg>
  );
}

const LIKERT_SHORT_LABELS: Record<string, string> = {
  "0": "Nunca",
  "1": "Ocas. leve",
  "2": "Ocas. forte",
  "3": "Freq. leve",
  "4": "Freq. forte",
};

export function PatientAnamnesisPortalClient({
  forms,
  initialFormId,
}: {
  forms: PatientAnamnesisFormDto[];
  initialFormId: string;
}) {
  const [selectedFormId, setSelectedFormId] = useState<string>(initialFormId);
  const [stepIdx, setStepIdx] = useState(0);
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [submitting, setSubmitting] = useState(false);
  const [errorText, setErrorText] = useState<string | null>(null);
  const [submittedResult, setSubmittedResult] = useState<{
    formId: string;
    message: string;
    submittedAtLabel: string;
    patientSummary: PatientSafeScoreSummary | null;
  } | null>(null);

  const selectedForm = useMemo(
    () => forms.find((f) => f.id === selectedFormId) || forms[0],
    [forms, selectedFormId],
  );

  const steps = useMemo(
    () => buildSteps(selectedForm?.questions || []),
    [selectedForm],
  );

  const currentStep = steps[Math.min(stepIdx, Math.max(0, steps.length - 1))];

  function selectForm(formId: string) {
    setSelectedFormId(formId);
    setStepIdx(0);
    setAnswers({});
    setErrorText(null);
    setSubmittedResult(null);
  }

  function setAnswer(questionId: string, value: string) {
    setAnswers((prev) => ({ ...prev, [questionId]: value }));
    if (errorText) setErrorText(null);
  }

  function validateCurrentStep(): boolean {
    if (!currentStep) return true;
    for (const q of currentStep.questions) {
      const isRequired = q.required !== false;
      if (isRequired && !String(answers[q.id] ?? "").trim()) {
        setErrorText(`Por favor, responda: "${q.label}"`);
        return false;
      }
    }
    setErrorText(null);
    return true;
  }

  function handleNext() {
    if (!validateCurrentStep()) return;
    setStepIdx((prev) => Math.min(steps.length - 1, prev + 1));
    if (typeof window !== "undefined") {
      window.scrollTo({ top: 0, behavior: "smooth" });
    }
  }

  function handleBack() {
    setErrorText(null);
    setStepIdx((prev) => Math.max(0, prev - 1));
  }

  async function handleSubmit() {
    if (!selectedForm || !validateCurrentStep()) return;
    setSubmitting(true);
    setErrorText(null);
    try {
      const res = await submitPatientAnamnesis({
        formId: selectedForm.id,
        answers,
      });
      if (!res.ok) {
        setErrorText(res.message);
        return;
      }
      setSubmittedResult({
        formId: selectedForm.id,
        message: res.message,
        submittedAtLabel: res.submittedAt
          ? new Date(res.submittedAt).toLocaleString("pt-BR")
          : new Date().toLocaleString("pt-BR"),
        patientSummary: res.patientSummary || null,
      });
      if (typeof window !== "undefined") {
        window.scrollTo({ top: 0, behavior: "smooth" });
      }
    } finally {
      setSubmitting(false);
    }
  }

  const totalQuestions = selectedForm.questions.length;
  const answeredCount = selectedForm.questions.filter((q) =>
    Boolean(String(answers[q.id] ?? "").trim()),
  ).length;
  const progressPct =
    totalQuestions > 0 ? Math.round((answeredCount / totalQuestions) * 100) : 0;

  return (
    <div className="space-y-4">
      {/* Selector when there are multiple active forms */}
      {forms.length > 1 && (
        <div className="flex gap-2 overflow-x-auto pb-1">
          {forms.map((f) => {
            const active = f.id === selectedForm.id;
            return (
              <button
                key={f.id}
                type="button"
                onClick={() => selectForm(f.id)}
                className={`flex shrink-0 items-center gap-2 rounded-2xl border px-3.5 py-2.5 text-left text-xs font-semibold transition ${
                  active
                    ? "border-[var(--brand)] bg-[var(--brand)] text-white shadow-xs"
                    : "border-[color-mix(in_oklab,var(--ink)_12%,transparent)] bg-white text-[var(--ink)] hover:border-[var(--brand)]/40"
                }`}
              >
                <ClipboardCheck className="h-3.5 w-3.5 shrink-0" />
                <span className="max-w-[200px] truncate">{f.title}</span>
                {f.lastSubmittedAtLabel && (
                  <span
                    className={`rounded-full px-1.5 py-0.5 text-[10px] ${
                      active
                        ? "bg-white/20 text-white"
                        : "bg-emerald-50 text-emerald-700"
                    }`}
                  >
                    Enviado
                  </span>
                )}
              </button>
            );
          })}
        </div>
      )}

      {/* Calm, non-alarmist post-submission screen */}
      {submittedResult && submittedResult.formId === selectedForm.id ? (
        <div className="card space-y-5 p-6 text-center sm:p-8">
          <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-emerald-50 text-emerald-600">
            <HeartHandshake className="h-7 w-7" />
          </div>
          <div className="space-y-1.5">
            <h2 className="font-heading text-3xl text-[var(--ink)]">
              Respostas enviadas!
            </h2>
            <p className="mx-auto max-w-md text-sm text-[var(--muted)]">
              {submittedResult.message}
            </p>
            <p className="text-xs text-[var(--muted)]">
              Registrado em {submittedResult.submittedAtLabel}
            </p>
          </div>

          {/* Neutral summary shown ONLY when nutritionist explicitly enabled shareScoreWithPatient */}
          {submittedResult.patientSummary && (
            <div className="mx-auto max-w-md rounded-2xl border border-[color-mix(in_oklab,var(--brand)_20%,transparent)] bg-[var(--paper)]/65 p-4 text-left">
              <p className="text-[11px] font-semibold uppercase tracking-wide text-[var(--brand)]">
                Resumo do preenchimento
              </p>
              <p className="mt-1 font-heading text-2xl text-[var(--ink)] tabular-nums">
                {submittedResult.patientSummary.unitLabel === "Tipo"
                  ? `Tipo ${submittedResult.patientSummary.totalScore}`
                  : `${submittedResult.patientSummary.totalScore} / ${submittedResult.patientSummary.maxScore} ${submittedResult.patientSummary.unitLabel}`}
              </p>
              <p className="mt-1.5 text-xs leading-relaxed text-[var(--muted)]">
                {submittedResult.patientSummary.patientSummary}
              </p>
            </div>
          )}

          <div className="flex flex-wrap justify-center gap-2 pt-1">
            <button
              type="button"
              onClick={() => {
                setSubmittedResult(null);
                setStepIdx(0);
                setAnswers({});
              }}
              className="btn btn-ghost btn-sm"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              Responder novamente
            </button>
          </div>
        </div>
      ) : (
        <div className="card space-y-5 p-4 sm:p-6">
          {/* Header & Progress */}
          <div className="space-y-3 border-b border-[color-mix(in_oklab,var(--ink)_8%,transparent)] pb-4">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div>
                <h2 className="font-heading text-2xl text-[var(--ink)]">
                  {selectedForm.title}
                </h2>
                {selectedForm.description && (
                  <p className="mt-1 text-xs leading-relaxed text-[var(--muted)]">
                    {selectedForm.description}
                  </p>
                )}
              </div>
              {selectedForm.lastSubmittedAtLabel && (
                <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-1 text-[11px] font-medium text-emerald-800">
                  <CheckCircle2 className="h-3.5 w-3.5" />
                  Último envio: {selectedForm.lastSubmittedAtLabel}
                </span>
              )}
            </div>

            {steps.length > 0 && (
              <div className="space-y-1.5">
                <div className="flex items-center justify-between text-xs font-semibold text-[var(--muted)]">
                  <span>
                    Etapa {stepIdx + 1} de {steps.length} ·{" "}
                    <strong className="text-[var(--ink)]">{currentStep?.title}</strong>
                  </span>
                  <span className="tabular-nums text-[var(--brand)]">{progressPct}%</span>
                </div>
                <div className="h-2 w-full overflow-hidden rounded-full bg-[var(--paper)]">
                  <div
                    className="h-full rounded-full bg-[var(--brand)] transition-all duration-300"
                    style={{ width: `${Math.max(6, progressPct)}%` }}
                  />
                </div>
              </div>
            )}
          </div>

          {errorText && (
            <div className="rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-xs font-medium text-amber-900">
              {errorText}
            </div>
          )}

          {/* Questions in current step */}
          <div className="space-y-5">
            {currentStep?.questions.map((q) => {
              const value = answers[q.id] ?? "";

              if (q.type === "likert_0_4") {
                const options = q.options && q.options.length > 0 ? q.options : [
                  { value: "0", label: "0 — Nunca", points: 0 },
                  { value: "1", label: "1 — Ocasional leve", points: 1 },
                  { value: "2", label: "2 — Ocasional intenso", points: 2 },
                  { value: "3", label: "3 — Frequente leve", points: 3 },
                  { value: "4", label: "4 — Frequente intenso", points: 4 },
                ];
                return (
                  <div
                    key={q.id}
                    className="space-y-2.5 rounded-2xl border border-[color-mix(in_oklab,var(--ink)_8%,transparent)] bg-[var(--paper)]/35 p-3.5 sm:p-4"
                  >
                    <p className="text-sm font-semibold leading-snug text-[var(--ink)]">
                      {q.label}
                    </p>
                    <div className="grid grid-cols-5 gap-1.5 sm:gap-2">
                      {options.map((opt) => {
                        const selected = value === opt.value;
                        return (
                          <button
                            key={opt.value}
                            type="button"
                            onClick={() => setAnswer(q.id, opt.value)}
                            className={`flex min-h-[58px] flex-col items-center justify-center rounded-xl border px-1 py-2 text-center transition ${
                              selected
                                ? "border-[var(--brand)] bg-[var(--brand)] text-white shadow-xs"
                                : "border-[color-mix(in_oklab,var(--ink)_12%,transparent)] bg-white text-[var(--ink)] hover:border-[var(--brand)]/50"
                            }`}
                          >
                            <span className="text-base font-bold leading-none tabular-nums">
                              {opt.value}
                            </span>
                            <span
                              className={`mt-1 text-[10px] leading-tight ${
                                selected ? "text-white/90" : "text-[var(--muted)]"
                              }`}
                            >
                              {LIKERT_SHORT_LABELS[opt.value] || opt.label}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                );
              }

              if (q.type === "bristol_scale") {
                return (
                  <div key={q.id} className="space-y-3">
                    <div>
                      <p className="text-sm font-semibold leading-snug text-[var(--ink)]">
                        {q.label}
                      </p>
                      {q.helperText && (
                        <p className="mt-0.5 text-xs text-[var(--muted)]">{q.helperText}</p>
                      )}
                    </div>
                    <div className="grid gap-2.5 sm:grid-cols-2">
                      {(q.options || []).map((opt) => {
                        const typeNum = Number(opt.value);
                        const selected = value === opt.value;
                        return (
                          <button
                            key={opt.value}
                            type="button"
                            onClick={() => setAnswer(q.id, opt.value)}
                            className={`flex items-center gap-3 rounded-2xl border p-3.5 text-left transition ${
                              selected
                                ? "border-[var(--brand)] bg-[color-mix(in_oklab,var(--brand)_8%,white)] ring-1 ring-[var(--brand)]"
                                : "border-[color-mix(in_oklab,var(--ink)_12%,transparent)] bg-white hover:border-[var(--brand)]/45"
                            }`}
                          >
                            <BristolIllustration type={typeNum} />
                            <div className="min-w-0 flex-1">
                              <p className="text-sm font-bold text-[var(--ink)]">
                                {opt.label}
                              </p>
                              {opt.description && (
                                <p className="mt-0.5 text-xs leading-snug text-[var(--muted)]">
                                  {opt.description}
                                </p>
                              )}
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                );
              }

              if (
                (q.type === "single_choice" || q.type === "frequency") &&
                Array.isArray(q.options) &&
                q.options.length > 0
              ) {
                return (
                  <div key={q.id} className="space-y-2.5">
                    <div>
                      <p className="text-sm font-semibold leading-snug text-[var(--ink)]">
                        {q.label}
                      </p>
                      {q.helperText && (
                        <p className="mt-0.5 text-xs text-[var(--muted)]">{q.helperText}</p>
                      )}
                    </div>
                    <div className="grid gap-2">
                      {q.options.map((opt) => {
                        const selected = value === opt.value;
                        return (
                          <button
                            key={`${opt.value}-${opt.label}`}
                            type="button"
                            onClick={() => setAnswer(q.id, opt.value)}
                            className={`flex min-h-[46px] items-center justify-between gap-3 rounded-xl border px-3.5 py-2.5 text-left text-sm transition ${
                              selected
                                ? "border-[var(--brand)] bg-[var(--brand)] font-semibold text-white"
                                : "border-[color-mix(in_oklab,var(--ink)_12%,transparent)] bg-white text-[var(--ink)] hover:border-[var(--brand)]/45"
                            }`}
                          >
                            <span>{opt.label}</span>
                            {selected && <CheckCircle2 className="h-4 w-4 shrink-0" />}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                );
              }

              if (q.type === "yesno") {
                return (
                  <div key={q.id} className="space-y-2">
                    <p className="text-sm font-semibold leading-snug text-[var(--ink)]">
                      {q.label}
                    </p>
                    <div className="grid grid-cols-2 gap-2.5">
                      {["Sim", "Não"].map((opt) => {
                        const selected = value === opt;
                        return (
                          <button
                            key={opt}
                            type="button"
                            onClick={() => setAnswer(q.id, opt)}
                            className={`min-h-[46px] rounded-xl border text-sm font-semibold transition ${
                              selected
                                ? "border-[var(--brand)] bg-[var(--brand)] text-white"
                                : "border-[color-mix(in_oklab,var(--ink)_12%,transparent)] bg-white text-[var(--ink)]"
                            }`}
                          >
                            {opt}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                );
              }

              if (q.type === "number") {
                return (
                  <label key={q.id} className="block space-y-1.5">
                    <span className="block text-sm font-semibold leading-snug text-[var(--ink)]">
                      {q.label}
                    </span>
                    <input
                      type="number"
                      className="input"
                      value={value}
                      onChange={(e) => setAnswer(q.id, e.target.value)}
                      placeholder="Digite o valor…"
                    />
                  </label>
                );
              }

              return (
                <label key={q.id} className="block space-y-1.5">
                  <span className="block text-sm font-semibold leading-snug text-[var(--ink)]">
                    {q.label}
                  </span>
                  {q.type === "text" ? (
                    <input
                      type="text"
                      className="input"
                      value={value}
                      onChange={(e) => setAnswer(q.id, e.target.value)}
                      placeholder="Escreva sua resposta…"
                    />
                  ) : (
                    <textarea
                      className="input min-h-24"
                      value={value}
                      onChange={(e) => setAnswer(q.id, e.target.value)}
                      placeholder="Escreva sua resposta…"
                    />
                  )}
                </label>
              );
            })}
          </div>

          {/* Step navigation footer */}
          <div className="flex items-center justify-between gap-3 border-t border-[color-mix(in_oklab,var(--ink)_8%,transparent)] pt-4">
            <button
              type="button"
              onClick={handleBack}
              disabled={stepIdx === 0 || submitting}
              className="btn btn-ghost btn-sm disabled:opacity-40"
            >
              <ArrowLeft className="h-4 w-4" />
              Voltar
            </button>

            {stepIdx < steps.length - 1 ? (
              <button
                type="button"
                onClick={handleNext}
                className="btn btn-primary btn-sm"
              >
                Próxima etapa
                <ArrowRight className="h-4 w-4" />
              </button>
            ) : (
              <button
                type="button"
                onClick={handleSubmit}
                disabled={submitting}
                className="btn btn-primary"
              >
                <CheckCircle2 className="h-4 w-4" />
                {submitting ? "Enviando…" : "Enviar respostas"}
              </button>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
