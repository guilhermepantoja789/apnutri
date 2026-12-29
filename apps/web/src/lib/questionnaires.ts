import {
  getClinicalQuestionnaireTemplate,
  isClinicalQuestionnaireKey,
  scoreClinicalQuestionnaire,
  type ClinicalQuestionnaireKey,
  type QuestionnaireOption,
  type QuestionnaireQuestionSpec,
  type QuestionnaireScoreSummary,
  type QuestionnaireScoringConfig,
} from "@apnutri/nutrition";

export interface PatientSafeScoreSummary {
  templateKey: ClinicalQuestionnaireKey;
  templateTitle: string;
  totalScore: number;
  maxScore: number;
  unitLabel: string;
  answeredCount: number;
  totalQuestions: number;
  patientSummary: string;
}

export function normalizeFormQuestions(raw: unknown): QuestionnaireQuestionSpec[] {
  if (!Array.isArray(raw)) return [];
  const normalized: QuestionnaireQuestionSpec[] = [];

  for (let idx = 0; idx < raw.length; idx++) {
    const entry = raw[idx];
    if (!entry || typeof entry !== "object") continue;
    const obj = entry as Record<string, unknown>;
    const label = String(obj.label ?? "").trim();
    if (!label) continue;

    const id =
      String(obj.id ?? "")
        .trim()
        .toLowerCase()
        .replace(/[^a-z0-9_]+/g, "_") || `pergunta_${idx + 1}`;

    const type = String(obj.type ?? "text").trim() || "text";
    const domain = typeof obj.domain === "string" && obj.domain.trim() ? obj.domain.trim() : undefined;
    const domainLabel =
      typeof obj.domainLabel === "string" && obj.domainLabel.trim() ? obj.domainLabel.trim() : undefined;
    const helperText =
      typeof obj.helperText === "string" && obj.helperText.trim() ? obj.helperText.trim() : undefined;
    const required = typeof obj.required === "boolean" ? obj.required : undefined;
    const weight =
      typeof obj.weight === "number" && Number.isFinite(obj.weight) ? obj.weight : undefined;

    let options: QuestionnaireOption[] | undefined;
    if (Array.isArray(obj.options)) {
      const parsedOptions: QuestionnaireOption[] = [];
      for (const opt of obj.options) {
        if (!opt || typeof opt !== "object") continue;
        const o = opt as Record<string, unknown>;
        const optValue = String(o.value ?? "").trim();
        const optLabel = String(o.label ?? "").trim();
        const optPoints = Number(o.points ?? 0);
        if (!optValue || !optLabel || !Number.isFinite(optPoints)) continue;
        parsedOptions.push({
          value: optValue,
          label: optLabel,
          ...(typeof o.description === "string" && o.description.trim()
            ? { description: o.description.trim() }
            : {}),
          points: optPoints,
        });
      }
      if (parsedOptions.length > 0) {
        options = parsedOptions;
      }
    }

    normalized.push({
      id,
      label,
      type,
      ...(domain ? { domain } : {}),
      ...(domainLabel ? { domainLabel } : {}),
      ...(helperText ? { helperText } : {}),
      ...(required !== undefined ? { required } : {}),
      ...(weight !== undefined ? { weight } : {}),
      ...(options ? { options } : {}),
    });
  }

  return normalized;
}

export function buildImportFormPayload(
  templateKey: ClinicalQuestionnaireKey,
  options?: { shareScoreWithPatient?: boolean },
) {
  const template = getClinicalQuestionnaireTemplate(templateKey);
  if (!template) {
    throw new Error(`Template clínico inválido: ${templateKey}`);
  }

  return {
    title: template.title,
    description: template.description,
    questions: template.questions,
    templateKey: template.key,
    scoringConfig: template.scoringConfig,
    shareScoreWithPatient: Boolean(options?.shareScoreWithPatient),
    active: true,
  };
}

export function computeAnamnesisScoreSummary(
  form: { templateKey?: string | null; scoringConfig?: unknown } | null | undefined,
  answers: Record<string, unknown>,
): QuestionnaireScoreSummary | null {
  if (!form?.templateKey || !isClinicalQuestionnaireKey(form.templateKey)) {
    return null;
  }

  const scoringConfig =
    form.scoringConfig && typeof form.scoringConfig === "object" && !Array.isArray(form.scoringConfig)
      ? (form.scoringConfig as Partial<QuestionnaireScoringConfig>)
      : null;

  return scoreClinicalQuestionnaire(form.templateKey, answers, scoringConfig);
}

export function parseStoredScoreSummary(raw: unknown): QuestionnaireScoreSummary | null {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const obj = raw as Record<string, unknown>;
  if (!isClinicalQuestionnaireKey(obj.templateKey)) return null;
  if (typeof obj.totalScore !== "number" || !Number.isFinite(obj.totalScore)) return null;
  if (!obj.classification || typeof obj.classification !== "object") return null;
  if (!Array.isArray(obj.subscores)) return null;
  return obj as unknown as QuestionnaireScoreSummary;
}

/**
 * Enforces the non-alarmist patient policy:
 * - When `shareScoreWithPatient` is false, returns `null` (patient sees only calm submission confirmation).
 * - When `shareScoreWithPatient` is true, exposes ONLY calm, neutral summary fields (`patientSummary` + score),
 *   strictly omitting `clinicalSummary` and risk classification labels/tones.
 */
export function buildPatientSafeResponseSummary(
  scoreSummary: QuestionnaireScoreSummary | null | undefined,
  shareScoreWithPatient: boolean,
): PatientSafeScoreSummary | null {
  if (!shareScoreWithPatient || !scoreSummary) {
    return null;
  }

  return {
    templateKey: scoreSummary.templateKey,
    templateTitle: scoreSummary.templateTitle,
    totalScore: scoreSummary.totalScore,
    maxScore: scoreSummary.maxScore,
    unitLabel: scoreSummary.unitLabel,
    answeredCount: scoreSummary.answeredCount,
    totalQuestions: scoreSummary.totalQuestions,
    patientSummary: scoreSummary.classification.patientSummary,
  };
}

export function buildQuestionnairePortalPath(formId: string): string {
  return `/conta/anamnese?form=${encodeURIComponent(formId)}`;
}

export function buildQuestionnaireShareMessage(
  formTitle: string,
  portalUrl: string,
  patientName?: string | null,
): string {
  const firstName = patientName?.trim().split(/\s+/)[0];
  const greeting = firstName ? `Olá, ${firstName}!` : "Olá!";
  return `${greeting} Preparei o questionário "${formTitle}" para você responder antes da nossa consulta. Acesse pelo portal: ${portalUrl}`;
}
