import type { BiaMetricIndicator, BiaScaleCompositionResult } from "@apnutri/nutrition";

const METHOD_BADGES: Record<BiaScaleCompositionResult["estimationMethod"], string> = {
  DEVICE_DIRECT: "Bioimpedância registrada",
  BIA_IMPEDANCE: "BIA 50 kHz (Sun et al. / Janssen)",
  BMI_FALLBACK: "Estimativa antropométrica",
  WEIGHT_ONLY: "Somente peso",
};

function indicatorToneClass(ind: BiaMetricIndicator): string {
  if (ind.status === "normal") {
    return "border-emerald-200 bg-emerald-50 text-emerald-800";
  }
  if (ind.polarity === "higher_better") {
    if (ind.status === "high" || ind.status === "very_high") {
      return "border-emerald-200 bg-emerald-50 text-emerald-800";
    }
    return "border-amber-200 bg-amber-50 text-amber-800";
  }
  if (ind.status === "very_high") {
    return "border-rose-200 bg-rose-50 text-rose-800";
  }
  return "border-amber-200 bg-amber-50 text-amber-800";
}

function scoreToneClass(score: number): string {
  if (score >= 80) return "text-emerald-700 bg-emerald-50 border-emerald-200";
  if (score >= 65) return "text-amber-700 bg-amber-50 border-amber-200";
  return "text-rose-700 bg-rose-50 border-rose-200";
}

export function BiaCompositionPanel({
  composition,
  title = "Estimativa completa de composição corporal",
  compact = false,
}: {
  composition: BiaScaleCompositionResult;
  title?: string;
  compact?: boolean;
}) {
  const indicators = composition.indicators ?? [];
  if (indicators.length === 0) return null;

  return (
    <div className={`space-y-3 rounded-2xl border border-[color-mix(in_oklab,var(--ink)_10%,transparent)] bg-white ${compact ? "p-3" : "p-4"}`}>
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0 space-y-0.5">
          <p className="text-xs font-bold uppercase tracking-wider text-[var(--brand)]">{title}</p>
          <p className="text-[11px] text-[var(--muted)]">
            {composition.weightKg} kg
            {composition.heightCm ? ` · ${composition.heightCm} cm` : ""}
            {composition.resistanceOhm != null ? ` · ${composition.resistanceOhm} Ω` : ""}
            {composition.bmiClassification ? ` · ${composition.bmiClassification}` : ""}
          </p>
        </div>
        <span className="rounded-full border border-[color-mix(in_oklab,var(--brand)_25%,transparent)] bg-[color-mix(in_oklab,var(--brand)_8%,white)] px-2.5 py-0.5 text-[10px] font-semibold text-[var(--brand)]">
          {METHOD_BADGES[composition.estimationMethod]}
        </span>
      </div>

      {/* Top Highlights: Score, Body Type, Metabolic Age, Ideal Weight / Control */}
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        {composition.bodyScore != null && (
          <div className={`rounded-xl border p-2.5 ${scoreToneClass(composition.bodyScore)}`}>
            <p className="text-[10px] font-semibold uppercase tracking-wide opacity-80">Pontuação</p>
            <p className="mt-0.5 font-heading text-xl font-bold tabular-nums">
              {composition.bodyScore}
              <span className="font-body text-xs font-normal opacity-75">/100</span>
            </p>
          </div>
        )}

        {composition.bodyType && (
          <div className="rounded-xl border border-[color-mix(in_oklab,var(--ink)_8%,transparent)] bg-[var(--paper)]/65 p-2.5">
            <p className="text-[10px] font-semibold uppercase tracking-wide text-[var(--muted)]">Tipo corporal</p>
            <p className="mt-1 break-words text-sm font-bold leading-tight text-[var(--ink)]">
              {composition.bodyType}
            </p>
          </div>
        )}

        {composition.idealWeightKg != null && (
          <div className="rounded-xl border border-[color-mix(in_oklab,var(--ink)_8%,transparent)] bg-[var(--paper)]/65 p-2.5">
            <p className="text-[10px] font-semibold uppercase tracking-wide text-[var(--muted)]">Peso padrão</p>
            <p className="mt-0.5 text-sm font-bold tabular-nums text-[var(--ink)]">{composition.idealWeightKg} kg</p>
            {composition.weightControlKg != null && (
              <p className="text-[10px] tabular-nums text-[var(--muted)]">
                Controle: {composition.weightControlKg > 0 ? "+" : ""}
                {composition.weightControlKg} kg
              </p>
            )}
          </div>
        )}

        {composition.leanMassKg != null && (
          <div className="rounded-xl border border-[color-mix(in_oklab,var(--ink)_8%,transparent)] bg-[var(--paper)]/65 p-2.5">
            <p className="text-[10px] font-semibold uppercase tracking-wide text-[var(--muted)]">Massa livre gord.</p>
            <p className="mt-0.5 text-sm font-bold tabular-nums text-[var(--ink)]">{composition.leanMassKg} kg</p>
            {composition.fatMassKg != null && (
              <p className="text-[10px] tabular-nums text-[var(--muted)]">Gordura: {composition.fatMassKg} kg</p>
            )}
          </div>
        )}
      </div>

      {/* Indicator Matrix with Clinical Reference Bands */}
      <div className={`grid gap-2 ${compact ? "grid-cols-2 sm:grid-cols-3" : "grid-cols-2 sm:grid-cols-3 lg:grid-cols-5"}`}>
        {indicators.map((ind) => (
          <div
            key={ind.key}
            className="flex min-w-0 flex-col justify-between gap-1 rounded-xl border border-[color-mix(in_oklab,var(--ink)_8%,transparent)] bg-[var(--paper)]/45 p-2.5"
          >
            <div className="flex items-start justify-between gap-1">
              <span className="min-w-0 break-words text-[10px] font-semibold leading-tight text-[var(--muted)]">
                {ind.label}
              </span>
              <span
                className={`shrink-0 rounded-full border px-1.5 py-0.5 text-[9px] font-bold leading-none ${indicatorToneClass(ind)}`}
              >
                {ind.statusLabel}
              </span>
            </div>
            <p className="font-heading text-base font-bold leading-tight tabular-nums text-[var(--ink)]">
              {ind.value}{" "}
              <span className="font-body text-[10px] font-normal text-[var(--muted)]">{ind.unit}</span>
            </p>
            <p className="text-[10px] text-[var(--muted)]">Ref.: {ind.referenceRange}</p>
          </div>
        ))}
      </div>

      {/* Secondary mass breakdown */}
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 border-t border-[color-mix(in_oklab,var(--ink)_6%,transparent)] pt-2 text-[11px] text-[var(--muted)]">
        {composition.skeletalMuscleKg != null && (
          <span>
            MME: <strong className="text-[var(--ink)]">{composition.skeletalMuscleKg} kg</strong>
          </span>
        )}
        {composition.totalBodyWaterL != null && (
          <span>
            Água total: <strong className="text-[var(--ink)]">{composition.totalBodyWaterL} L</strong>
          </span>
        )}
        {composition.proteinMassKg != null && (
          <span>
            Proteína: <strong className="text-[var(--ink)]">{composition.proteinMassKg} kg</strong>
          </span>
        )}
        {composition.fatControlKg != null && (
          <span>
            Controle gordura:{" "}
            <strong className="text-[var(--ink)]">
              {composition.fatControlKg > 0 ? "+" : ""}
              {composition.fatControlKg} kg
            </strong>
          </span>
        )}
      </div>

      {composition.estimationMethod === "BMI_FALLBACK" && (
        <p className="rounded-lg border border-amber-200 bg-amber-50/70 px-2.5 py-1.5 text-[11px] leading-snug text-amber-900">
          Valores estimados a partir de peso, altura, idade e sexo (sem leitura de impedância elétrica). Para maior
          precisão clínica, utilize impedância 50 kHz ou protocolo de dobras cutâneas.
        </p>
      )}
    </div>
  );
}
