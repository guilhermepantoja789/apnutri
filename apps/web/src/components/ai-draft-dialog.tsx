"use client";

import { useEffect, useMemo, useState } from "react";
import { ShieldCheck, Sparkles, Lock, ChevronDown, AlertTriangle } from "lucide-react";
import { ResponsiveDialog } from "@/components/ui/responsive-dialog";
import {
  AI_DRAFT_REGION_OPTIONS,
  BRAZIL_REGION_LABELS,
  DEFAULT_BRAZIL_FOOD_REGION,
  type EffectiveRegionResolution,
  type FoodRegionalScope,
} from "@apnutri/nutrition";
import type { AiContextIncludeFlags, AvailableAiContextSnapshot } from "@/lib/meal-plan-ai-context";

interface ContextApiResponse {
  aiConfigured: boolean;
  provider: string | null;
  model: string | null;
  isLocalProvider: boolean;
  defaultInclude: AiContextIncludeFlags;
  regionalization?: EffectiveRegionResolution;
  targets: {
    kcal: number;
    proteinG: number;
    carbsG: number;
    fatG: number;
    fiberG: number | null;
    waterMl: number | null;
  };
  snapshot: AvailableAiContextSnapshot;
}

export interface AiDraftGeneratedPayload {
  title?: string;
  notes?: string;
  clinicalRationale?: string | null;
  sourcesUsed?: string[];
  meals?: unknown[];
}

export const AI_SOURCE_LABELS: Record<string, string> = {
  perfil: "Perfil",
  alergias_restricoes: "Alergias/restrições",
  anamnese: "Anamnese",
  bioimpedancia: "Bioimpedância",
  objetivos: "Metas",
  notas_clinicas: "Notas clínicas",
  exames: "Exames",
  observacoes_plano: "Observações",
};

const EMPTY_INCLUDE: AiContextIncludeFlags = {
  profile: true,
  anamnesis: true,
  bodyComposition: true,
  goals: true,
  clinicalNotes: false,
  labSummary: true,
};

const REGION_SOURCE_HINT: Record<string, string> = {
  patient_profile: "Definida no perfil do paciente",
  clinic: "Inferida pela cidade da clínica",
  default: "Padrão brasileiro inicial (Norte e Nordeste)",
  override: "Selecionada para este rascunho",
};

function formatDateBr(isoDate: string | null): string {
  if (!isoDate) return "";
  const [y, m, d] = isoDate.split("-");
  if (!y || !m || !d) return isoDate;
  return `${d}/${m}/${y}`;
}

export function AiDraftDialog({
  open,
  planId,
  initialMealsCount,
  initialNotes,
  onClose,
  onGenerated,
  onError,
}: {
  open: boolean;
  planId: string;
  initialMealsCount: number;
  initialNotes: string;
  onClose: () => void;
  onGenerated: (payload: AiDraftGeneratedPayload) => void;
  onError: (msg: string) => void;
}) {
  const [loadingCtx, setLoadingCtx] = useState(false);
  const [ctx, setCtx] = useState<ContextApiResponse | null>(null);
  const [ctxError, setCtxError] = useState<string | null>(null);

  const [mealsCount, setMealsCount] = useState(Math.min(8, Math.max(2, initialMealsCount || 5)));
  const [region, setRegion] = useState<FoodRegionalScope>(DEFAULT_BRAZIL_FOOD_REGION);
  const [include, setInclude] = useState<AiContextIncludeFlags>(EMPTY_INCLUDE);
  const [labSummary, setLabSummary] = useState("");
  const [extraNotes, setExtraNotes] = useState(initialNotes);
  const [showPreview, setShowPreview] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setMealsCount(Math.min(8, Math.max(2, initialMealsCount || 5)));
    setExtraNotes(initialNotes);
    setSubmitError(null);
    setCtxError(null);
    setShowPreview(false);
    setLoadingCtx(true);

    let cancelled = false;
    fetch(`/api/meal-plans/${planId}/ai-draft/context`)
      .then(async (res) => {
        const data = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(data.error || "Não foi possível carregar o contexto clínico.");
        return data as ContextApiResponse;
      })
      .then((data) => {
        if (cancelled) return;
        setCtx(data);
        setInclude(data.defaultInclude || EMPTY_INCLUDE);
        setRegion(data.regionalization?.region || data.snapshot?.regionalization?.region || DEFAULT_BRAZIL_FOOD_REGION);
      })
      .catch((err) => {
        if (cancelled) return;
        setCtxError(err instanceof Error ? err.message : "Erro ao carregar contexto.");
      })
      .finally(() => {
        if (!cancelled) setLoadingCtx(false);
      });

    return () => {
      cancelled = true;
    };
  }, [open, planId, initialMealsCount, initialNotes]);

  const previewPayload = useMemo(() => {
    if (!ctx) return null;
    const s = ctx.snapshot;
    const out: Record<string, unknown> = {
      metas: {
        kcal: Math.round(ctx.targets.kcal),
        proteinaG: Math.round(ctx.targets.proteinG),
        carboidratoG: Math.round(ctx.targets.carbsG),
        gorduraG: Math.round(ctx.targets.fatG),
        ...(ctx.targets.fiberG ? { fibraG: Math.round(ctx.targets.fiberG) } : {}),
        ...(ctx.targets.waterMl ? { aguaMl: Math.round(ctx.targets.waterMl) } : {}),
        refeicoes: mealsCount,
      },
      restricoes: {
        alergias: s.allergies || "nenhuma",
        restricoes: s.restrictions || "nenhuma",
        ...(extraNotes.trim() ? { observacoes: extraNotes.trim().slice(0, 600) } : {}),
      },
      regionalizacaoAlimentar: BRAZIL_REGION_LABELS[region] || region,
    };
    if (include.profile && s.profileSummary) out.perfil = s.profileSummary;
    if (include.anamnesis && s.anamnesis.available) out.anamnese = s.anamnesis.items;
    if (include.bodyComposition && s.bodyComposition.available) out.bioimpedancia = s.bodyComposition.data;
    if (include.goals && s.goals.available) out.objetivos = s.goals.items;
    if (include.clinicalNotes && s.clinicalNotes.available) {
      out.notasClinicas = s.clinicalNotes.items.map((n) => n.body);
    }
    if (include.labSummary && labSummary.trim()) out.resumoExames = labSummary.trim().slice(0, 600);
    return out;
  }, [ctx, include, mealsCount, region, extraNotes, labSummary]);

  async function handleGenerate() {
    setSubmitting(true);
    setSubmitError(null);
    try {
      const res = await fetch(`/api/meal-plans/${planId}/ai-draft`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          mealsCount,
          region,
          clinicalNotes: extraNotes,
          labSummary,
          include,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        const msg = data.error || "Falha ao gerar rascunho com IA.";
        setSubmitError(msg);
        onError(msg);
        return;
      }
      onGenerated(data as AiDraftGeneratedPayload);
      onClose();
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Erro de rede ao gerar com IA.";
      setSubmitError(msg);
      onError(msg);
    } finally {
      setSubmitting(false);
    }
  }

  const snap = ctx?.snapshot;
  const hasAllergyOrRestriction = Boolean(snap?.allergies || snap?.restrictions);

  return (
    <ResponsiveDialog
      open={open}
      onClose={() => {
        if (!submitting) onClose();
      }}
      size="lg"
      title="Gerar rascunho com IA"
      description="Escolha quais dados clínicos anonimizados enviar para personalizar o cardápio ancorado na base TACO/IBGE."
    >
      <div className="space-y-4">
        {loadingCtx && (
          <div className="rounded-2xl border border-[color-mix(in_oklab,var(--ink)_8%,transparent)] bg-[var(--paper)]/50 p-4 text-xs text-[var(--muted)]">
            Carregando contexto clínico disponível…
          </div>
        )}

        {ctxError && (
          <div className="rounded-2xl border border-rose-200 bg-rose-50 p-3 text-xs text-rose-900">{ctxError}</div>
        )}

        {ctx && !ctx.aiConfigured && (
          <div className="flex items-start gap-2 rounded-2xl border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
            <span>IA não configurada. Defina AI_API_KEY (ou GEMINI_API_KEY) ou configure Ollama local no .env.</span>
          </div>
        )}

        {ctx && ctx.aiConfigured && (
          <div
            className={`flex items-start gap-2 rounded-2xl border p-3 text-xs ${
              ctx.isLocalProvider
                ? "border-emerald-200 bg-emerald-50 text-emerald-900"
                : "border-sky-200 bg-sky-50 text-sky-900"
            }`}
          >
            <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0" />
            <div>
              {ctx.isLocalProvider ? (
                <span>
                  Provedor local (<strong>{ctx.provider}</strong> · {ctx.model}). Os dados não saem do servidor.
                </span>
              ) : (
                <span>
                  Provedor externo (<strong>{ctx.provider}</strong> · {ctx.model}). Nome, e-mail, telefone, CPF e data
                  de nascimento exata são removidos antes do envio (LGPD Art. 6º III).
                </span>
              )}
            </div>
          </div>
        )}

        {/* Número de refeições e regionalização */}
        <div className="grid gap-2 sm:grid-cols-2">
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-[color-mix(in_oklab,var(--ink)_8%,transparent)] bg-white p-3">
            <div>
              <p className="text-xs font-semibold text-[var(--ink)]">Número de refeições</p>
              <p className="text-[11px] text-[var(--muted)]">
                Metas: {ctx ? `${Math.round(ctx.targets.kcal)} kcal · P ${Math.round(ctx.targets.proteinG)}g · C ${Math.round(ctx.targets.carbsG)}g · G ${Math.round(ctx.targets.fatG)}g` : "—"}
                {ctx?.targets.fiberG ? ` · F ${Math.round(ctx.targets.fiberG)}g` : ""}
              </p>
            </div>
            <select
              className="input !w-auto !py-1.5 text-xs"
              value={mealsCount}
              onChange={(e) => setMealsCount(Number(e.target.value))}
            >
              {[2, 3, 4, 5, 6, 7, 8].map((n) => (
                <option key={n} value={n}>
                  {n} refeições
                </option>
              ))}
            </select>
          </div>

          <div className="flex flex-col justify-between gap-1.5 rounded-2xl border border-[color-mix(in_oklab,var(--ink)_8%,transparent)] bg-white p-3">
            <div>
              <p className="text-xs font-semibold text-[var(--ink)]">Regionalização alimentar</p>
              <p className="text-[11px] text-[var(--muted)]">
                Base brasileira cotidiana + opções sutis da região
                {ctx?.regionalization?.source && REGION_SOURCE_HINT[ctx.regionalization.source]
                  ? ` (${REGION_SOURCE_HINT[ctx.regionalization.source]})`
                  : ""}
              </p>
            </div>
            <select
              className="input !py-1.5 text-xs"
              value={region}
              onChange={(e) => setRegion(e.target.value as FoodRegionalScope)}
            >
              {AI_DRAFT_REGION_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
          </div>
        </div>

        {/* Seleção de fontes clínicas */}
        {snap?.hasPatient && (
          <div className="space-y-2">
            <p className="text-xs font-semibold text-[var(--ink)]">Fontes do prontuário</p>
            <div className="grid gap-2 sm:grid-cols-2">
              {hasAllergyOrRestriction && (
                <div className="flex items-start gap-2.5 rounded-2xl border border-amber-200 bg-amber-50/60 p-3 sm:col-span-2">
                  <Lock className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-800" />
                  <div className="min-w-0 text-xs">
                    <p className="font-semibold text-amber-950">Alergias e restrições (sempre incluídas)</p>
                    <p className="truncate text-[11px] text-amber-900/90">
                      {snap.allergies ? `Alergias: ${snap.allergies}` : ""}
                      {snap.allergies && snap.restrictions ? " · " : ""}
                      {snap.restrictions ? `Restrições: ${snap.restrictions}` : ""}
                    </p>
                  </div>
                </div>
              )}

              <ToggleCard
                checked={include.profile && Boolean(snap.profileSummary)}
                disabled={!snap.profileSummary}
                title="Perfil nutricional"
                subtitle={
                  snap.profileSummary
                    ? [
                        snap.profileSummary.ageYears ? `${snap.profileSummary.ageYears} anos` : null,
                        snap.profileSummary.biologicalSex === "FEMALE"
                          ? "Feminino"
                          : snap.profileSummary.biologicalSex === "MALE"
                            ? "Masculino"
                            : null,
                        snap.profileSummary.activityLevel || null,
                      ]
                        .filter(Boolean)
                        .join(" · ")
                    : "Não preenchido"
                }
                onChange={(v) => setInclude((p) => ({ ...p, profile: v }))}
              />

              <ToggleCard
                checked={include.anamnesis && snap.anamnesis.available}
                disabled={!snap.anamnesis.available}
                title="Última anamnese"
                subtitle={
                  snap.anamnesis.available
                    ? `${snap.anamnesis.items.length} resposta(s)${snap.anamnesis.submittedAt ? ` · ${formatDateBr(snap.anamnesis.submittedAt)}` : ""}`
                    : "Nenhuma anamnese respondida"
                }
                onChange={(v) => setInclude((p) => ({ ...p, anamnesis: v }))}
              />

              <ToggleCard
                checked={include.bodyComposition && snap.bodyComposition.available}
                disabled={!snap.bodyComposition.available}
                title="Bioimpedância / antropometria"
                subtitle={
                  snap.bodyComposition.available && snap.bodyComposition.data
                    ? [
                        snap.bodyComposition.recordedAt ? formatDateBr(snap.bodyComposition.recordedAt) : null,
                        snap.bodyComposition.data.weightKg != null ? `${snap.bodyComposition.data.weightKg} kg` : null,
                        snap.bodyComposition.data.bodyFatPct != null ? `${snap.bodyComposition.data.bodyFatPct}% GC` : null,
                        snap.bodyComposition.data.leanMassKg != null ? `${snap.bodyComposition.data.leanMassKg} kg MM` : null,
                      ]
                        .filter(Boolean)
                        .join(" · ")
                    : "Sem medições registradas"
                }
                onChange={(v) => setInclude((p) => ({ ...p, bodyComposition: v }))}
              />

              <ToggleCard
                checked={include.goals && snap.goals.available}
                disabled={!snap.goals.available}
                title="Metas ativas"
                subtitle={
                  snap.goals.available ? `${snap.goals.count} meta(s) ativa(s)` : "Nenhuma meta ativa"
                }
                onChange={(v) => setInclude((p) => ({ ...p, goals: v }))}
              />

              <ToggleCard
                checked={include.clinicalNotes && snap.clinicalNotes.available}
                disabled={!snap.clinicalNotes.available}
                title="Notas clínicas recentes"
                subtitle={
                  snap.clinicalNotes.available
                    ? `${snap.clinicalNotes.count} nota(s) (opt-in explícito)`
                    : "Sem notas clínicas"
                }
                onChange={(v) => setInclude((p) => ({ ...p, clinicalNotes: v }))}
                className="sm:col-span-2"
              />
            </div>
          </div>
        )}

        {/* Resumo livre de exames laboratoriais */}
        <div className="space-y-1">
          <label className="block text-xs font-semibold text-[var(--ink)]">
            Resumo de exames / achados laboratoriais (opcional)
          </label>
          <textarea
            className="input min-h-[68px] text-xs"
            maxLength={600}
            placeholder="Ex.: Glicemia em jejum 104 mg/dL, LDL 158 mg/dL, ferritina 18 ng/mL, vitamina D 22 ng/mL…"
            value={labSummary}
            onChange={(e) => {
              const val = e.target.value;
              setLabSummary(val);
              setInclude((p) => ({ ...p, labSummary: Boolean(val.trim()) }));
            }}
          />
          <p className="text-[11px] text-[var(--muted)]">
            Não cole cabeçalhos com nome, CPF ou número do laboratório. Limite de 600 caracteres.
          </p>
        </div>

        {/* Observações extras */}
        <div className="space-y-1">
          <label className="block text-xs font-semibold text-[var(--ink)]">
            Observações e preferências para a IA (opcional)
          </label>
          <textarea
            className="input min-h-[68px] text-xs"
            maxLength={600}
            placeholder="Ex.: Paciente prefere café da manhã salgado, não come peixe às terças, treina às 18h…"
            value={extraNotes}
            onChange={(e) => setExtraNotes(e.target.value)}
          />
        </div>

        {/* Preview transparente do payload anonimizado */}
        {previewPayload && (
          <div className="rounded-2xl border border-[color-mix(in_oklab,var(--ink)_8%,transparent)] bg-[var(--paper)]/45">
            <button
              type="button"
              className="flex w-full items-center justify-between px-3.5 py-2.5 text-left text-xs font-semibold text-[var(--ink)]"
              onClick={() => setShowPreview((v) => !v)}
            >
              <span>Ver resumo anonimizado que será enviado</span>
              <ChevronDown className={`h-4 w-4 transition-transform ${showPreview ? "rotate-180" : ""}`} />
            </button>
            {showPreview && (
              <pre className="max-h-56 overflow-auto border-t border-[color-mix(in_oklab,var(--ink)_8%,transparent)] p-3 text-[11px] leading-relaxed text-[var(--muted)]">
                {JSON.stringify(previewPayload, null, 2)}
              </pre>
            )}
          </div>
        )}

        {submitError && (
          <div className="rounded-2xl border border-rose-200 bg-rose-50 p-3 text-xs text-rose-900">{submitError}</div>
        )}

        <div className="flex flex-wrap items-center justify-end gap-2 pt-1">
          <button type="button" className="btn btn-outline btn-sm" disabled={submitting} onClick={onClose}>
            Cancelar
          </button>
          <button
            type="button"
            className="btn btn-primary btn-sm"
            disabled={submitting || loadingCtx || (ctx !== null && !ctx.aiConfigured)}
            onClick={handleGenerate}
          >
            <Sparkles className="h-3.5 w-3.5" />
            <span>{submitting ? "Gerando rascunho…" : "Gerar rascunho"}</span>
          </button>
        </div>
      </div>
    </ResponsiveDialog>
  );
}

function ToggleCard({
  checked,
  disabled,
  title,
  subtitle,
  onChange,
  className = "",
}: {
  checked: boolean;
  disabled?: boolean;
  title: string;
  subtitle: string;
  onChange: (checked: boolean) => void;
  className?: string;
}) {
  return (
    <label
      className={`flex items-start gap-2.5 rounded-2xl border p-3 text-xs transition ${
        disabled
          ? "cursor-not-allowed border-[color-mix(in_oklab,var(--ink)_6%,transparent)] bg-[var(--paper)]/40 opacity-60"
          : checked
            ? "cursor-pointer border-[var(--accent)]/40 bg-[var(--accent)]/5"
            : "cursor-pointer border-[color-mix(in_oklab,var(--ink)_8%,transparent)] bg-white hover:bg-[var(--paper)]/30"
      } ${className}`}
    >
      <input
        type="checkbox"
        className="mt-0.5 h-4 w-4 accent-[var(--accent)]"
        checked={checked}
        disabled={disabled}
        onChange={(e) => onChange(e.target.checked)}
      />
      <div className="min-w-0">
        <p className="font-semibold text-[var(--ink)]">{title}</p>
        <p className="text-[11px] text-[var(--muted)]">{subtitle}</p>
      </div>
    </label>
  );
}
