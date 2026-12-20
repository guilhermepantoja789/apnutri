"use client";

import { useState } from "react";
import Link from "next/link";
import {
  Activity,
  BookmarkPlus,
  Calculator,
  Calendar,
  MessageCircle,
  Pencil,
  Plus,
  StickyNote,
  Target,
  UtensilsCrossed,
} from "lucide-react";
import {
  ACTIVITY_FACTORS,
  ENERGY_FORMULA_LABELS,
  PATIENT_REGION_OPTIONS,
  SKINFOLD_PROTOCOL_LABELS,
} from "@apnutri/nutrition";
import {
  createStructuredMealPlan,
  saveEnergyCalculation,
  saveGoal,
  saveMeasurement,
  saveNote,
  savePlanAsTemplate,
  saveProfile,
} from "@/app/admin/actions";
import { ResponsiveDialog } from "@/components/ui/responsive-dialog";
import { FoodThumbnail } from "@/components/food-thumbnail";
import { PdfActionButton } from "@/components/pdf-action-button";
import { SimpleLineChart } from "@/components/evolution-charts";
import { BioimpedanceTools, type ExtractedBiaData } from "@/components/bioimpedance-tools";
import { FormField } from "@/components/admin/form-controls";

export interface PatientChartData {
  patient: {
    id: string;
    name: string;
    email: string;
    phone: string | null;
    dateOfBirth: string | null;
    ageYears: number;
    profile: {
      biologicalSex: string | null;
      activityLevel: string | null;
      occupation: string | null;
      region: string | null;
      allergies: string | null;
      restrictions: string | null;
      adminNotes: string | null;
    } | null;
  };
  mealPlans: Array<{
    id: string;
    title: string;
    published: boolean;
    mealsCount: number;
    targetKcal: number | null;
  }>;
  templates: Array<{
    id: string;
    title: string;
    targetKcal: number | null;
    mealsCount: number;
  }>;
  energyCalculations: Array<{
    id: string;
    formula: string;
    createdAtLabel: string;
    bmrKcal: number;
    tdeeKcal: number;
    targetKcal: number;
    proteinG: number;
    carbsG: number;
    fatG: number;
    waterMl: number;
  }>;
  measurements: Array<{
    id: string;
    recordedAtLabel: string;
    source: string;
    protocol: string | null;
    deviceModel: string | null;
    weightKg: number | null;
    heightCm: number | null;
    bmi: number | null;
    bodyFatPct: number | null;
    leanMassKg: number | null;
    skeletalMuscleKg: number | null;
    phaseAngleDeg: number | null;
    reportFilePath: string | null;
  }>;
  charts: {
    weightPts: Array<{ label: string; value: number }>;
    fatPts: Array<{ label: string; value: number }>;
    musclePts: Array<{ label: string; value: number }>;
  };
  foodLogs: Array<{
    id: string;
    name: string;
    imagePath: string | null;
    category: string | null;
    mealName: string;
    grams: number;
    source: string;
    loggedAtLabel: string;
    energyKcal: number;
    proteinG: number;
    carbsG: number;
    fatG: number;
  }>;
  anamnesisAnswers: Array<[string, string]>;
  goals: Array<{ id: string; title: string; target: string | null }>;
  notes: Array<{ id: string; body: string; createdAtLabel: string }>;
  appointments: Array<{ id: string; when: string; typeName: string; status: string }>;
  followUps: Array<{ id: string; kind: string; status: string; answersText: string | null }>;
}

type TabKey = "resumo" | "planos" | "energia" | "avaliacoes" | "diario" | "clinico" | "consultas";

export function PatientChartClient({ data }: { data: PatientChartData }) {
  const { patient } = data;
  const latestMeasure = data.measurements[0] || null;
  const latestCalc = data.energyCalculations[0] || null;

  const [tab, setTab] = useState<TabKey>("resumo");
  const [profileOpen, setProfileOpen] = useState(false);
  const [newPlanOpen, setNewPlanOpen] = useState(false);
  const [energyOpen, setEnergyOpen] = useState(false);
  const [measureOpen, setMeasureOpen] = useState(false);
  const [goalOpen, setGoalOpen] = useState(false);
  const [noteOpen, setNoteOpen] = useState(false);

  // Controlled BIA / Measurement fields so BioimpedanceTools fills state without DOM queries
  const [biaValues, setBiaValues] = useState<ExtractedBiaData>({
    source: "MANUAL",
    deviceModel: "",
    heightCm: latestMeasure?.heightCm ?? null,
    weightKg: null,
    bodyFatPct: null,
    fatMassKg: null,
    leanMassKg: null,
    skeletalMuscleKg: null,
    totalBodyWaterL: null,
    visceralFatLevel: null,
    boneMassKg: null,
    bmrDeviceKcal: null,
    phaseAngleDeg: null,
    reportFilePath: null,
    segmentalData: null,
  });

  function mergeExtractedBia(extracted: ExtractedBiaData) {
    setBiaValues((prev) => ({
      ...prev,
      ...Object.fromEntries(Object.entries(extracted).filter(([, v]) => v !== undefined && v !== null)),
    }));
  }

  function numInputVal(v: number | null | undefined): string {
    return v != null ? String(v) : "";
  }

  const tabs: Array<{ key: TabKey; label: string; count?: number }> = [
    { key: "resumo", label: "Resumo" },
    { key: "planos", label: "Planos", count: data.mealPlans.length },
    { key: "energia", label: "Energia", count: data.energyCalculations.length },
    { key: "avaliacoes", label: "Avaliações & BIA", count: data.measurements.length },
    { key: "diario", label: "Diário", count: data.foodLogs.length },
    { key: "clinico", label: "Anamnese & Notas" },
    { key: "consultas", label: "Consultas", count: data.appointments.length },
  ];

  return (
    <div className="space-y-5">
      {/* Compact Patient Header */}
      <div className="flex flex-col gap-3 border-b border-[color-mix(in_oklab,var(--ink)_8%,transparent)] pb-5 sm:flex-row sm:items-start sm:justify-between">
        <div className="min-w-0 space-y-1">
          <div className="text-xs text-[var(--muted)]">
            <Link href="/admin/pacientes" className="hover:text-[var(--ink)] hover:underline">
              ← Pacientes
            </Link>
          </div>
          <h1 className="font-heading text-3xl tracking-tight sm:text-4xl">{patient.name}</h1>
          <p className="text-sm text-[var(--muted)]">
            {patient.email}
            {patient.phone ? ` · ${patient.phone}` : ""} · {patient.ageYears} anos
            {patient.profile?.biologicalSex
              ? ` · ${patient.profile.biologicalSex === "MALE" ? "Masculino" : "Feminino"}`
              : ""}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button type="button" onClick={() => setProfileOpen(true)} className="btn btn-outline btn-sm">
            <Pencil className="h-3.5 w-3.5" />
            Editar perfil
          </button>
          <button type="button" onClick={() => setNewPlanOpen(true)} className="btn btn-primary btn-sm">
            <Plus className="h-4 w-4" />
            Novo plano
          </button>
          <Link href={`/admin/mensagens?patientId=${patient.id}`} className="btn btn-ghost btn-sm">
            <MessageCircle className="h-3.5 w-3.5" />
            Chat 1:1
          </Link>
        </div>
      </div>

      {/* Compact Key Metrics Row */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <div className="card p-4">
          <p className="text-xs text-[var(--muted)]">Peso atual</p>
          <p className="font-heading mt-1 text-2xl">
            {latestMeasure?.weightKg != null ? `${latestMeasure.weightKg} kg` : "—"}
          </p>
          {latestMeasure?.bmi != null && (
            <p className="text-[11px] text-[var(--muted)]">IMC {latestMeasure.bmi}</p>
          )}
        </div>
        <div className="card p-4">
          <p className="text-xs text-[var(--muted)]">% Gordura</p>
          <p className="font-heading mt-1 text-2xl">
            {latestMeasure?.bodyFatPct != null ? `${latestMeasure.bodyFatPct}%` : "—"}
          </p>
          {latestMeasure?.leanMassKg != null && (
            <p className="text-[11px] text-[var(--muted)]">MLG {latestMeasure.leanMassKg} kg</p>
          )}
        </div>
        <div className="card p-4">
          <p className="text-xs text-[var(--muted)]">Meta energética</p>
          <p className="font-heading mt-1 text-2xl">
            {latestCalc ? `${Math.round(latestCalc.targetKcal)} kcal` : "—"}
          </p>
          {latestCalc && (
            <p className="text-[11px] text-[var(--muted)]">
              P{Math.round(latestCalc.proteinG)} · C{Math.round(latestCalc.carbsG)} · G{Math.round(latestCalc.fatG)}
            </p>
          )}
        </div>
        <div className="card p-4">
          <p className="text-xs text-[var(--muted)]">Planos ativos</p>
          <p className="font-heading mt-1 text-2xl">{data.mealPlans.length}</p>
          <p className="text-[11px] text-[var(--muted)]">
            {data.mealPlans.filter((p) => p.published).length} publicado(s)
          </p>
        </div>
      </div>

      {/* Tabs Bar */}
      <div className="no-scrollbar flex items-center gap-1.5 overflow-x-auto border-b border-[color-mix(in_oklab,var(--ink)_8%,transparent)] pb-2">
        {tabs.map((t) => {
          const active = tab === t.key;
          return (
            <button
              key={t.key}
              type="button"
              onClick={() => setTab(t.key)}
              className={`inline-flex shrink-0 items-center gap-1.5 rounded-full px-3.5 py-2 text-xs font-semibold transition ${
                active
                  ? "bg-[var(--brand)] text-white shadow-xs"
                  : "text-[var(--muted)] hover:bg-[var(--paper)] hover:text-[var(--ink)]"
              }`}
            >
              <span>{t.label}</span>
              {t.count !== undefined && (
                <span
                  className={`rounded-full px-1.5 text-[10px] ${
                    active ? "bg-white/20 text-white" : "bg-[var(--paper)] text-[var(--muted)]"
                  }`}
                >
                  {t.count}
                </span>
              )}
            </button>
          );
        })}
      </div>

      {/* TAB: RESUMO */}
      {tab === "resumo" && (
        <div className="grid gap-5 lg:grid-cols-2">
          <div className="card space-y-3 p-5">
            <div className="flex items-center justify-between gap-2">
              <h2 className="font-heading text-xl">Planos alimentares</h2>
              <button type="button" onClick={() => setNewPlanOpen(true)} className="text-xs font-semibold text-[var(--brand)] hover:underline">
                + Novo plano
              </button>
            </div>
            {data.mealPlans.length === 0 ? (
              <p className="text-sm text-[var(--muted)]">Nenhum plano alimentar ainda.</p>
            ) : (
              <div className="space-y-2">
                {data.mealPlans.slice(0, 4).map((p) => (
                  <div
                    key={p.id}
                    className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[color-mix(in_oklab,var(--ink)_8%,transparent)] bg-white p-3 text-sm"
                  >
                    <div>
                      <p className="font-semibold">{p.title}</p>
                      <p className="text-xs text-[var(--muted)]">
                        {p.published ? "Publicado" : "Rascunho"} · {p.mealsCount} refeições
                        {p.targetKcal ? ` · ${Math.round(p.targetKcal)} kcal` : ""}
                      </p>
                    </div>
                    <Link href={`/admin/pacientes/${patient.id}/planos/${p.id}`} className="btn btn-primary btn-sm">
                      Abrir
                    </Link>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="card space-y-3 p-5">
            <div className="flex items-center justify-between gap-2">
              <h2 className="font-heading text-xl">Perfil & Restrições</h2>
              <button type="button" onClick={() => setProfileOpen(true)} className="text-xs font-semibold text-[var(--brand)] hover:underline">
                Editar
              </button>
            </div>
            <dl className="grid gap-2.5 text-sm sm:grid-cols-2">
              <div>
                <dt className="text-xs text-[var(--muted)]">Atividade</dt>
                <dd className="font-medium">
                  {ACTIVITY_FACTORS.find((a) => a.key === patient.profile?.activityLevel)?.label || "Moderada"}
                </dd>
              </div>
              <div>
                <dt className="text-xs text-[var(--muted)]">Ocupação</dt>
                <dd className="font-medium">{patient.profile?.occupation || "—"}</dd>
              </div>
              <div className="sm:col-span-2">
                <dt className="text-xs text-[var(--muted)]">Região alimentar</dt>
                <dd className="font-medium">
                  {PATIENT_REGION_OPTIONS.find((r) => r.value === patient.profile?.region)?.label ||
                    "Padrão (Norte e Nordeste / clínica)"}
                </dd>
              </div>
              <div className="sm:col-span-2">
                <dt className="text-xs text-[var(--muted)]">Alergias</dt>
                <dd>{patient.profile?.allergies || "Nenhuma registrada"}</dd>
              </div>
              <div className="sm:col-span-2">
                <dt className="text-xs text-[var(--muted)]">Restrições / Preferências</dt>
                <dd>{patient.profile?.restrictions || "Nenhuma registrada"}</dd>
              </div>
            </dl>
          </div>

          <div className="card space-y-3 p-5">
            <div className="flex items-center justify-between gap-2">
              <h2 className="font-heading text-xl flex items-center gap-2">
                <Target className="h-4 w-4 text-[var(--brand)]" /> Metas
              </h2>
              <button type="button" onClick={() => setGoalOpen(true)} className="text-xs font-semibold text-[var(--brand)] hover:underline">
                + Adicionar meta
              </button>
            </div>
            {data.goals.length === 0 ? (
              <p className="text-sm text-[var(--muted)]">Nenhuma meta registrada.</p>
            ) : (
              <ul className="space-y-1.5 text-sm">
                {data.goals.map((g) => (
                  <li key={g.id} className="rounded-xl bg-[var(--paper)]/70 px-3 py-2">
                    <span className="font-medium">{g.title}</span>
                    {g.target ? <span className="text-xs text-[var(--muted)]"> · {g.target}</span> : null}
                  </li>
                ))}
              </ul>
            )}
          </div>

          <div className="card space-y-3 p-5">
            <div className="flex items-center justify-between gap-2">
              <h2 className="font-heading text-xl flex items-center gap-2">
                <StickyNote className="h-4 w-4 text-[var(--accent)]" /> Notas privadas recentes
              </h2>
              <button type="button" onClick={() => setNoteOpen(true)} className="text-xs font-semibold text-[var(--brand)] hover:underline">
                + Nova nota
              </button>
            </div>
            {data.notes.length === 0 ? (
              <p className="text-sm text-[var(--muted)]">Nenhuma nota privada.</p>
            ) : (
              <div className="space-y-2 text-xs">
                {data.notes.slice(0, 4).map((n) => (
                  <div key={n.id} className="rounded-xl bg-[var(--paper)]/70 px-3 py-2">
                    <p className="text-[11px] font-semibold text-[var(--muted)]">{n.createdAtLabel}</p>
                    <p className="mt-0.5 text-sm text-[var(--ink)]">{n.body}</p>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB: PLANOS */}
      {tab === "planos" && (
        <div className="card space-y-4 p-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="font-heading text-2xl">Planos alimentares</h2>
            <button type="button" onClick={() => setNewPlanOpen(true)} className="btn btn-primary btn-sm">
              <Plus className="h-4 w-4" />
              Novo plano no Construtor
            </button>
          </div>
          {data.mealPlans.length === 0 ? (
            <p className="py-6 text-center text-sm text-[var(--muted)]">
              Nenhum plano alimentar criado ainda. Clique em <strong>Novo plano no Construtor</strong>.
            </p>
          ) : (
            <div className="space-y-2.5">
              {data.mealPlans.map((p) => (
                <div
                  key={p.id}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-[color-mix(in_oklab,var(--ink)_8%,transparent)] bg-white p-4 text-sm"
                >
                  <div>
                    <p className="font-semibold">{p.title}</p>
                    <p className="text-xs text-[var(--muted)]">
                      {p.published ? "Publicado" : "Rascunho"} · {p.mealsCount} refeições ·{" "}
                      {p.targetKcal ? `Meta ${Math.round(p.targetKcal)} kcal` : "Sem meta"}
                    </p>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <Link href={`/admin/pacientes/${patient.id}/planos/${p.id}`} className="btn btn-primary btn-sm">
                      <UtensilsCrossed className="h-3.5 w-3.5" />
                      Abrir Construtor
                    </Link>
                    <PdfActionButton
                      href={`/api/meal-plans/${p.id}/pdf`}
                      shareTitle={p.title}
                      className="btn btn-outline btn-sm"
                    />
                    <form action={savePlanAsTemplate}>
                      <input type="hidden" name="sourceId" value={p.id} />
                      <input type="hidden" name="title" value={`Template — ${p.title}`} />
                      <button type="submit" className="btn btn-ghost btn-sm">
                        <BookmarkPlus className="h-3.5 w-3.5" />
                        Template
                      </button>
                    </form>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* TAB: ENERGIA */}
      {tab === "energia" && (
        <div className="card space-y-4 p-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="font-heading text-2xl">Gasto Energético (TMB / GET & Metas)</h2>
              <p className="text-xs text-[var(--muted)]">Histórico de cálculos e metas nutricionais.</p>
            </div>
            <button type="button" onClick={() => setEnergyOpen(true)} className="btn btn-primary btn-sm">
              <Calculator className="h-4 w-4" />
              Calcular TMB / GET
            </button>
          </div>
          {data.energyCalculations.length === 0 ? (
            <p className="py-6 text-center text-sm text-[var(--muted)]">Nenhum cálculo salvo ainda.</p>
          ) : (
            <div className="space-y-2.5">
              {data.energyCalculations.map((c) => (
                <div
                  key={c.id}
                  className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[color-mix(in_oklab,var(--ink)_8%,transparent)] bg-white p-4 text-xs"
                >
                  <div>
                    <p className="text-sm font-semibold text-[var(--ink)]">
                      Meta {Math.round(c.targetKcal)} kcal ·{" "}
                      <span className="font-normal text-[var(--muted)]">{c.formula} ({c.createdAtLabel})</span>
                    </p>
                    <p className="mt-0.5 text-[var(--muted)]">
                      TMB <strong>{Math.round(c.bmrKcal)}</strong> · GET <strong>{Math.round(c.tdeeKcal)}</strong> · P{" "}
                      {Math.round(c.proteinG)}g / C {Math.round(c.carbsG)}g / G {Math.round(c.fatG)}g · Água{" "}
                      {(c.waterMl / 1000).toFixed(1)}L
                    </p>
                  </div>
                  <form action={createStructuredMealPlan}>
                    <input type="hidden" name="patientId" value={patient.id} />
                    <input type="hidden" name="calculationId" value={c.id} />
                    <input type="hidden" name="title" value={`Plano ${Math.round(c.targetKcal)} kcal`} />
                    <button type="submit" className="btn btn-ghost btn-sm">
                      Criar plano com esta meta
                    </button>
                  </form>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* TAB: AVALIAÇÕES & BIA */}
      {tab === "avaliacoes" && (
        <div className="space-y-4">
          <div className="card space-y-4 p-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="font-heading text-2xl">Antropometria, Dobras & Bioimpedância</h2>
              <button type="button" onClick={() => setMeasureOpen(true)} className="btn btn-primary btn-sm">
                <Activity className="h-4 w-4" />
                Nova avaliação / BIA
              </button>
            </div>
            <div className="grid gap-4 md:grid-cols-3">
              <SimpleLineChart title="Peso" unit="kg" points={data.charts.weightPts} />
              <SimpleLineChart title="% Gordura" unit="%" points={data.charts.fatPts} color="var(--accent)" />
              <SimpleLineChart title="Massa Muscular / MLG" unit="kg" points={data.charts.musclePts} />
            </div>
          </div>

          <div className="card space-y-2.5 p-5">
            <h3 className="font-heading text-xl">Histórico de avaliações ({data.measurements.length})</h3>
            {data.measurements.length === 0 ? (
              <p className="py-4 text-sm text-[var(--muted)]">Nenhuma avaliação registrada ainda.</p>
            ) : (
              <div className="space-y-2 text-xs">
                {data.measurements.map((m) => (
                  <div
                    key={m.id}
                    className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[color-mix(in_oklab,var(--ink)_8%,transparent)] bg-white p-3.5"
                  >
                    <div>
                      <p className="font-semibold text-[var(--ink)]">
                        {m.recordedAtLabel} · [{m.source}] {m.protocol || m.deviceModel || ""}
                      </p>
                      <p className="mt-0.5 text-[var(--muted)]">
                        {m.weightKg ?? "-"} kg · IMC {m.bmi ?? "-"} · %G {m.bodyFatPct ?? "-"}% · MLG{" "}
                        {m.leanMassKg ?? "-"} kg
                        {m.skeletalMuscleKg ? ` · MME ${m.skeletalMuscleKg} kg` : ""}
                        {m.phaseAngleDeg ? ` · AF ${m.phaseAngleDeg}°` : ""}
                      </p>
                    </div>
                    {m.reportFilePath && (
                      <PdfActionButton
                        href={m.reportFilePath}
                        shareTitle={`Laudo BIA — ${patient.name}`}
                        label="Ver laudo"
                        iconVariant="external"
                        className="btn btn-outline btn-sm"
                      />
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB: DIÁRIO */}
      {tab === "diario" && (
        <div className="card space-y-3 p-5">
          <h2 className="font-heading text-2xl">Diário Alimentar & Recordatório 24h</h2>
          {data.foodLogs.length === 0 ? (
            <p className="py-6 text-center text-sm text-[var(--muted)]">Paciente ainda não registrou no diário.</p>
          ) : (
            <div className="divide-y divide-[color-mix(in_oklab,var(--ink)_7%,transparent)]">
              {data.foodLogs.map((l) => (
                <div key={l.id} className="flex flex-wrap items-center justify-between gap-3 py-3 text-sm">
                  <div className="flex min-w-0 items-center gap-3">
                    <FoodThumbnail src={l.imagePath} alt={l.name} category={l.category} size="sm" />
                    <div className="min-w-0">
                      <p className="truncate font-medium text-[var(--ink)]">{l.name}</p>
                      <p className="text-xs text-[var(--muted)]">
                        {l.mealName} · {Math.round(l.grams)}g · [{l.source}] · {l.loggedAtLabel}
                      </p>
                    </div>
                  </div>
                  <span className="shrink-0 text-xs tabular-nums text-[var(--muted)]">
                    <strong className="text-[var(--ink)]">{Math.round(l.energyKcal)} kcal</strong> · P
                    {Math.round(l.proteinG)} C{Math.round(l.carbsG)} G{Math.round(l.fatG)}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* TAB: CLÍNICO (Anamnese, Metas e Notas) */}
      {tab === "clinico" && (
        <div className="space-y-5">
          {data.anamnesisAnswers.length > 0 && (
            <div className="card space-y-3 p-5">
              <h2 className="font-heading text-2xl">Última anamnese</h2>
              <dl className="grid gap-3 text-sm sm:grid-cols-2">
                {data.anamnesisAnswers.map(([k, v]) => (
                  <div key={k} className="rounded-xl bg-[var(--paper)]/60 p-3">
                    <dt className="text-xs font-semibold text-[var(--muted)]">{k}</dt>
                    <dd className="mt-0.5 text-[var(--ink)]">{v}</dd>
                  </div>
                ))}
              </dl>
            </div>
          )}

          <div className="grid gap-5 md:grid-cols-2">
            <div className="card space-y-3 p-5">
              <div className="flex items-center justify-between gap-2">
                <h2 className="font-heading text-xl">Metas</h2>
                <button type="button" onClick={() => setGoalOpen(true)} className="btn btn-primary btn-sm">
                  <Plus className="h-3.5 w-3.5" />
                  Adicionar
                </button>
              </div>
              {data.goals.length === 0 ? (
                <p className="text-sm text-[var(--muted)]">Nenhuma meta registrada.</p>
              ) : (
                <ul className="space-y-2 text-sm">
                  {data.goals.map((g) => (
                    <li key={g.id} className="rounded-xl border bg-white px-3.5 py-2.5">
                      <p className="font-medium">{g.title}</p>
                      {g.target && <p className="text-xs text-[var(--muted)]">Alvo: {g.target}</p>}
                    </li>
                  ))}
                </ul>
              )}
            </div>

            <div className="card space-y-3 p-5">
              <div className="flex items-center justify-between gap-2">
                <h2 className="font-heading text-xl">Notas privadas</h2>
                <button type="button" onClick={() => setNoteOpen(true)} className="btn btn-primary btn-sm">
                  <Plus className="h-3.5 w-3.5" />
                  Nova nota
                </button>
              </div>
              {data.notes.length === 0 ? (
                <p className="text-sm text-[var(--muted)]">Nenhuma nota privada registrada.</p>
              ) : (
                <div className="space-y-2 text-xs">
                  {data.notes.map((n) => (
                    <div key={n.id} className="rounded-xl border bg-white p-3">
                      <p className="font-semibold text-[var(--muted)]">{n.createdAtLabel}</p>
                      <p className="mt-1 text-sm text-[var(--ink)]">{n.body}</p>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* TAB: CONSULTAS */}
      {tab === "consultas" && (
        <div className="card space-y-4 p-5">
          <h2 className="font-heading text-2xl flex items-center gap-2">
            <Calendar className="h-5 w-5 text-[var(--brand)]" /> Consultas e follow-up
          </h2>
          {data.appointments.length === 0 ? (
            <p className="text-sm text-[var(--muted)]">Nenhuma consulta registrada.</p>
          ) : (
            <div className="divide-y divide-[color-mix(in_oklab,var(--ink)_7%,transparent)]">
              {data.appointments.map((a) => (
                <div key={a.id} className="flex flex-wrap items-center justify-between gap-2 py-3 text-sm">
                  <span className="font-medium">{a.when} · {a.typeName}</span>
                  <span className="rounded-full bg-[var(--paper)] px-2.5 py-0.5 text-xs font-semibold">{a.status}</span>
                </div>
              ))}
            </div>
          )}
          {data.followUps.length > 0 && (
            <div className="space-y-2 border-t pt-4">
              <p className="text-xs font-bold uppercase tracking-wider text-[var(--muted)]">Follow-ups</p>
              {data.followUps.map((f) => (
                <p key={f.id} className="text-xs text-[var(--muted)]">
                  <strong>{f.kind}</strong> · {f.status}
                  {f.answersText ? ` · ${f.answersText}` : ""}
                </p>
              ))}
            </div>
          )}
        </div>
      )}

      {/* DRAWER: Editar perfil clínico */}
      <ResponsiveDialog
        open={profileOpen}
        onClose={() => setProfileOpen(false)}
        variant="drawer"
        size="lg"
        title="Editar perfil clínico"
        description={`Dados clínicos e preferências de ${patient.name}.`}
      >
        <form action={saveProfile} onSubmit={() => setProfileOpen(false)} className="space-y-4">
          <input type="hidden" name="patientId" value={patient.id} />
          <div className="grid gap-3 sm:grid-cols-2">
            <FormField label="Sexo biológico (p/ TMB e dobras)">
              <select
                className="input"
                name="biologicalSex"
                defaultValue={patient.profile?.biologicalSex || "FEMALE"}
              >
                <option value="FEMALE">Feminino</option>
                <option value="MALE">Masculino</option>
              </select>
            </FormField>
            <FormField label="Data de nascimento">
              <input
                className="input"
                type="date"
                name="dateOfBirth"
                defaultValue={patient.dateOfBirth || ""}
              />
            </FormField>
            <FormField label="Nível de atividade">
              <select
                className="input"
                name="activityLevel"
                defaultValue={patient.profile?.activityLevel || "moderate"}
              >
                {ACTIVITY_FACTORS.map((a) => (
                  <option key={a.key} value={a.key}>
                    {a.label} ({a.factor})
                  </option>
                ))}
              </select>
            </FormField>
            <FormField label="Ocupação / Rotina">
              <input className="input" name="occupation" defaultValue={patient.profile?.occupation || ""} />
            </FormField>
            <FormField label="Região (hábitos alimentares)" className="sm:col-span-2">
              <select className="input" name="region" defaultValue={patient.profile?.region || ""}>
                <option value="">Padrão automático (Norte e Nordeste / cidade da clínica)</option>
                {PATIENT_REGION_OPTIONS.map((r) => (
                  <option key={r.value} value={r.value}>
                    {r.label}
                  </option>
                ))}
              </select>
            </FormField>
          </div>
          <FormField label="Alergias alimentares">
            <textarea className="input min-h-20" name="allergies" defaultValue={patient.profile?.allergies || ""} />
          </FormField>
          <FormField label="Restrições / preferências">
            <textarea className="input min-h-20" name="restrictions" defaultValue={patient.profile?.restrictions || ""} />
          </FormField>
          <FormField label="Notas internas">
            <textarea className="input min-h-20" name="adminNotes" defaultValue={patient.profile?.adminNotes || ""} />
          </FormField>
          <div className="flex justify-end gap-2 border-t pt-4">
            <button type="button" className="btn btn-ghost btn-sm" onClick={() => setProfileOpen(false)}>
              Cancelar
            </button>
            <button type="submit" className="btn btn-primary btn-sm">
              Salvar perfil
            </button>
          </div>
        </form>
      </ResponsiveDialog>

      {/* MODAL: Novo plano alimentar */}
      <ResponsiveDialog
        open={newPlanOpen}
        onClose={() => setNewPlanOpen(false)}
        size="md"
        title="Novo plano alimentar"
        description="Comece do zero ou clone um template reutilizável para abrir no construtor em tabela."
      >
        <form action={createStructuredMealPlan} className="space-y-4">
          <input type="hidden" name="patientId" value={patient.id} />
          {latestCalc && <input type="hidden" name="calculationId" value={latestCalc.id} />}
          <FormField label="Título do plano" required>
            <input className="input" name="title" defaultValue="Plano alimentar" required />
          </FormField>
          {data.templates.length > 0 && (
            <FormField label="Partir de um template" hint="Opcional — você pode editar tudo depois.">
              <select className="input" name="templateId" defaultValue="">
                <option value="">Começar do zero</option>
                {data.templates.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.title} ({t.mealsCount} ref. · {t.targetKcal ? `${Math.round(t.targetKcal)} kcal` : "sem meta"})
                  </option>
                ))}
              </select>
            </FormField>
          )}
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" className="btn btn-ghost btn-sm" onClick={() => setNewPlanOpen(false)}>
              Cancelar
            </button>
            <button type="submit" className="btn btn-primary btn-sm">
              Criar e abrir Construtor
            </button>
          </div>
        </form>
      </ResponsiveDialog>

      {/* DRAWER: Gasto Energético (TMB/GET) */}
      <ResponsiveDialog
        open={energyOpen}
        onClose={() => setEnergyOpen(false)}
        variant="drawer"
        size="lg"
        title="Calcular Gasto Energético"
        description="Calcula TMB, GET e metas de macronutrientes/água para este paciente."
      >
        <form action={saveEnergyCalculation} onSubmit={() => setEnergyOpen(false)} className="space-y-4">
          <input type="hidden" name="patientId" value={patient.id} />
          <input type="hidden" name="sex" value={patient.profile?.biologicalSex || "FEMALE"} />
          <FormField label="Equação">
            <select className="input" name="formula" defaultValue="MIFFLIN_ST_JEOR">
              {Object.entries(ENERGY_FORMULA_LABELS).map(([k, label]) => (
                <option key={k} value={k}>
                  {label}
                </option>
              ))}
            </select>
          </FormField>
          <div className="grid gap-3 sm:grid-cols-3">
            <FormField label="Peso (kg)" required>
              <input className="input" name="weightKg" required defaultValue={numInputVal(latestMeasure?.weightKg)} />
            </FormField>
            <FormField label="Altura (cm)" required>
              <input className="input" name="heightCm" required defaultValue={numInputVal(latestMeasure?.heightCm)} />
            </FormField>
            <FormField label="Idade (anos)">
              <input className="input" name="ageYears" defaultValue={patient.ageYears} />
            </FormField>
            <FormField label="MLG (kg)" hint="Cunningham/Tinsley">
              <input className="input" name="leanMassKg" defaultValue={numInputVal(latestMeasure?.leanMassKg)} />
            </FormField>
            <FormField label="Fator atividade (NAF)">
              <select className="input" name="activityFactor" defaultValue="1.55">
                {ACTIVITY_FACTORS.map((a) => (
                  <option key={a.key} value={a.factor}>
                    {a.factor} — {a.label}
                  </option>
                ))}
              </select>
            </FormField>
            <FormField label="Déficit/Superávit (kcal)">
              <input className="input" name="goalDeltaKcal" defaultValue="-300" />
            </FormField>
            <FormField label="Proteína (g/kg)">
              <input className="input" name="proteinGPerKg" defaultValue="1.8" />
            </FormField>
            <FormField label="Gordura (g/kg)">
              <input className="input" name="fatGPerKg" defaultValue="0.8" />
            </FormField>
            <FormField label="Água (ml/kg)">
              <input className="input" name="waterMlPerKg" defaultValue="35" />
            </FormField>
          </div>
          <div className="flex justify-end gap-2 border-t pt-4">
            <button type="button" className="btn btn-ghost btn-sm" onClick={() => setEnergyOpen(false)}>
              Cancelar
            </button>
            <button type="submit" className="btn btn-primary btn-sm">
              Calcular e salvar
            </button>
          </div>
        </form>
      </ResponsiveDialog>

      {/* DRAWER: Nova Avaliação / Bioimpedância */}
      <ResponsiveDialog
        open={measureOpen}
        onClose={() => setMeasureOpen(false)}
        variant="drawer"
        size="xl"
        title="Nova avaliação antropométrica / BIA"
        description="Importe CSV/laudo por IA ou preencha manualmente medidas, dobras e bioimpedância."
      >
        <div className="space-y-4">
          <BioimpedanceTools patientId={patient.id} onExtracted={mergeExtractedBia} />

          <form action={saveMeasurement} onSubmit={() => setMeasureOpen(false)} className="space-y-4">
            <input type="hidden" name="patientId" value={patient.id} />
            <input type="hidden" name="source" value={biaValues.source || "MANUAL"} />
            <input type="hidden" name="deviceModel" value={biaValues.deviceModel || ""} />
            <input type="hidden" name="reportFilePath" value={biaValues.reportFilePath || ""} />
            <input
              type="hidden"
              name="segmentalData"
              value={biaValues.segmentalData ? JSON.stringify(biaValues.segmentalData) : ""}
            />

            <div className="space-y-2">
              <p className="text-[11px] font-bold uppercase tracking-wider text-[var(--muted)]">
                Medidas básicas e circunferências (cm)
              </p>
              <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
                <input
                  className="input"
                  name="weightKg"
                  placeholder="Peso (kg)"
                  value={numInputVal(biaValues.weightKg)}
                  onChange={(e) =>
                    setBiaValues((p) => ({ ...p, weightKg: e.target.value ? Number(e.target.value) : null }))
                  }
                />
                <input
                  className="input"
                  name="heightCm"
                  placeholder="Altura (cm)"
                  value={numInputVal(biaValues.heightCm)}
                  onChange={(e) =>
                    setBiaValues((p) => ({ ...p, heightCm: e.target.value ? Number(e.target.value) : null }))
                  }
                />
                <input className="input" name="waistCm" placeholder="Cintura (cm)" />
                <input className="input" name="hipCm" placeholder="Quadril (cm)" />
                <input className="input" name="neckCm" placeholder="Pescoço (cm)" />
                <input className="input" name="armRelaxedCm" placeholder="Braço rel. (cm)" />
                <input className="input" name="thighCm" placeholder="Coxa (cm)" />
                <input className="input" name="calfCm" placeholder="Panturrilha (cm)" />
              </div>
            </div>

            <div className="space-y-2">
              <p className="text-[11px] font-bold uppercase tracking-wider text-[var(--muted)]">
                Dobras cutâneas (mm)
              </p>
              <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
                <select className="input col-span-2" name="protocol" defaultValue="">
                  <option value="">Sem protocolo (usar % gordura manual / BIA)</option>
                  {Object.entries(SKINFOLD_PROTOCOL_LABELS).map(([k, label]) => (
                    <option key={k} value={k}>
                      {label}
                    </option>
                  ))}
                </select>
                <input className="input" name="tricepsMm" placeholder="Tríceps" />
                <input className="input" name="subscapularMm" placeholder="Subescap." />
                <input className="input" name="suprailiacMm" placeholder="Suprailíaca" />
                <input className="input" name="abdominalMm" placeholder="Abdominal" />
                <input className="input" name="thighMm" placeholder="Coxa" />
                <input className="input" name="chestMm" placeholder="Peitoral" />
                <input className="input" name="midaxillaryMm" placeholder="Axilar média" />
                <input className="input" name="calfMm" placeholder="Panturrilha" />
              </div>
            </div>

            <div className="space-y-2">
              <p className="text-[11px] font-bold uppercase tracking-wider text-[var(--muted)]">
                Bioimpedância
              </p>
              <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3">
                <input
                  className="input"
                  name="bodyFatPct"
                  placeholder="% Gordura"
                  value={numInputVal(biaValues.bodyFatPct)}
                  onChange={(e) =>
                    setBiaValues((p) => ({ ...p, bodyFatPct: e.target.value ? Number(e.target.value) : null }))
                  }
                />
                <input
                  className="input"
                  name="skeletalMuscleKg"
                  placeholder="Massa musc. (kg)"
                  value={numInputVal(biaValues.skeletalMuscleKg)}
                  onChange={(e) =>
                    setBiaValues((p) => ({ ...p, skeletalMuscleKg: e.target.value ? Number(e.target.value) : null }))
                  }
                />
                <input
                  className="input"
                  name="fatMassKg"
                  placeholder="Massa gorda (kg)"
                  value={numInputVal(biaValues.fatMassKg)}
                  onChange={(e) =>
                    setBiaValues((p) => ({ ...p, fatMassKg: e.target.value ? Number(e.target.value) : null }))
                  }
                />
                <input
                  className="input"
                  name="leanMassKg"
                  placeholder="MLG (kg)"
                  value={numInputVal(biaValues.leanMassKg)}
                  onChange={(e) =>
                    setBiaValues((p) => ({ ...p, leanMassKg: e.target.value ? Number(e.target.value) : null }))
                  }
                />
                <input
                  className="input"
                  name="totalBodyWaterL"
                  placeholder="Água (L)"
                  value={numInputVal(biaValues.totalBodyWaterL)}
                  onChange={(e) =>
                    setBiaValues((p) => ({ ...p, totalBodyWaterL: e.target.value ? Number(e.target.value) : null }))
                  }
                />
                <input
                  className="input"
                  name="visceralFatLevel"
                  placeholder="Gord. visceral"
                  value={numInputVal(biaValues.visceralFatLevel)}
                  onChange={(e) =>
                    setBiaValues((p) => ({ ...p, visceralFatLevel: e.target.value ? Number(e.target.value) : null }))
                  }
                />
                <input
                  className="input"
                  name="boneMassKg"
                  placeholder="Massa óssea (kg)"
                  value={numInputVal(biaValues.boneMassKg)}
                  onChange={(e) =>
                    setBiaValues((p) => ({ ...p, boneMassKg: e.target.value ? Number(e.target.value) : null }))
                  }
                />
                <input
                  className="input"
                  name="phaseAngleDeg"
                  placeholder="Ângulo de fase (°)"
                  value={numInputVal(biaValues.phaseAngleDeg)}
                  onChange={(e) =>
                    setBiaValues((p) => ({ ...p, phaseAngleDeg: e.target.value ? Number(e.target.value) : null }))
                  }
                />
                <input
                  className="input"
                  name="bmrDeviceKcal"
                  placeholder="TMB aparelho"
                  value={numInputVal(biaValues.bmrDeviceKcal)}
                  onChange={(e) =>
                    setBiaValues((p) => ({ ...p, bmrDeviceKcal: e.target.value ? Number(e.target.value) : null }))
                  }
                />
              </div>
              <input className="input" name="notes" placeholder="Observações clínicas da avaliação" />
            </div>

            <div className="flex justify-end gap-2 border-t pt-4">
              <button type="button" className="btn btn-ghost btn-sm" onClick={() => setMeasureOpen(false)}>
                Cancelar
              </button>
              <button type="submit" className="btn btn-primary btn-sm">
                Registrar avaliação
              </button>
            </div>
          </form>
        </div>
      </ResponsiveDialog>

      {/* MODAL: Nova Meta */}
      <ResponsiveDialog open={goalOpen} onClose={() => setGoalOpen(false)} size="sm" title="Adicionar meta">
        <form action={saveGoal} onSubmit={() => setGoalOpen(false)} className="space-y-4">
          <input type="hidden" name="patientId" value={patient.id} />
          <FormField label="Meta" required>
            <input className="input" name="title" placeholder="Ex.: Beber 2,5L de água por dia" required />
          </FormField>
          <FormField label="Alvo" hint="Opcional">
            <input className="input" name="target" placeholder="Ex.: 7 dias seguidos" />
          </FormField>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" className="btn btn-ghost btn-sm" onClick={() => setGoalOpen(false)}>
              Cancelar
            </button>
            <button type="submit" className="btn btn-primary btn-sm">
              Salvar meta
            </button>
          </div>
        </form>
      </ResponsiveDialog>

      {/* MODAL: Nova Nota Privada */}
      <ResponsiveDialog open={noteOpen} onClose={() => setNoteOpen(false)} size="md" title="Nova nota privada">
        <form action={saveNote} onSubmit={() => setNoteOpen(false)} className="space-y-4">
          <input type="hidden" name="patientId" value={patient.id} />
          <FormField label="Anotação clínica" required hint="Visível apenas para a equipe.">
            <textarea className="input min-h-32" name="body" required />
          </FormField>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" className="btn btn-ghost btn-sm" onClick={() => setNoteOpen(false)}>
              Cancelar
            </button>
            <button type="submit" className="btn btn-primary btn-sm">
              Registrar nota
            </button>
          </div>
        </form>
      </ResponsiveDialog>
    </div>
  );
}
