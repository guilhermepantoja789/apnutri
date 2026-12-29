"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  Activity,
  AlertCircle,
  BookmarkPlus,
  Calculator,
  Calendar,
  CalendarDays,
  CheckCircle2,
  Copy,
  Flame,
  HeartPulse,
  Layers,
  MessageCircle,
  PauseCircle,
  Pencil,
  Plus,
  SlidersHorizontal,
  StickyNote,
  Target,
  Trash2,
  UtensilsCrossed,
  X,
} from "lucide-react";
import {
  ACTIVITY_FACTORS,
  calculateBiaComposition,
  deriveBiaCompositionSummary,
  ENERGY_FORMULA_LABELS,
  PATIENT_REGION_OPTIONS,
  SKINFOLD_PROTOCOL_LABELS,
  type BiologicalSex,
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
import { BiaCompositionPanel } from "@/components/bia-composition-panel";
import { FormField } from "@/components/admin/form-controls";
import {
  PatientLabExams,
  type LabBiomarkerDto,
  type LabExamOrderDto,
  type LabExamRecordDto,
} from "@/components/admin/patient-lab-exams";
import {
  PatientPrescriptions,
  type PrescriptionDto,
  type PrescriptionTemplateDto,
} from "@/components/admin/patient-prescriptions";
import type { VitrineQuickPickItem } from "@/components/admin/prescription-item-editor";
import { ConsultationAudioTranscriber } from "@/components/admin/consultation-audio-transcriber";
import {
  PatientQuestionnaires,
  type PatientQuestionnaireResponseDto,
} from "@/components/admin/patient-questionnaires";
import { RemindersManager, type PatientReminderDto } from "@/components/patient/reminders-manager";
import type { BehavioralDiarySummary, GoalStreakSummary } from "@apnutri/db";
import {
  FOOD_LOG_ADHERENCE_META,
  FOOD_LOG_MOOD_META,
  GOAL_FREQUENCY_OPTIONS,
  GOAL_ICON_PRESETS,
  type FoodLogAdherenceKey,
  type FoodLogMoodKey,
} from "@/lib/behavioral-diary";
import {
  formatWeekdaysLabel,
  getComplementaryWeekdays,
  getMealPlanStatus,
  getPlanVariantDisplayName,
  normalizeWeekdays,
  selectActiveMealPlanForWeekday,
  sortPatientMealPlans,
  suggestCloneVariantLabel,
  VARIANT_LABEL_PRESETS,
  WEEKDAY_OPTIONS,
} from "@/lib/meal-plan-utils";

export interface PatientMealPlanSummary {
  id: string;
  title: string;
  variantLabel: string | null;
  weekdays: number[];
  displayOrder: number;
  isActive: boolean;
  published: boolean;
  publishedAt: string | null;
  publishedAtLabel: string | null;
  sentWhatsappAtLabel: string | null;
  updatedAt: string;
  updatedAtLabel: string;
  mealsCount: number;
  itemsCount: number;
  targetKcal: number | null;
  targetProteinG: number | null;
  targetCarbsG: number | null;
  targetFatG: number | null;
}

export interface PatientChartData {
  patient: {
    id: string;
    name: string;
    email: string;
    phone: string | null;
    timezone: string;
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
  mealPlans: PatientMealPlanSummary[];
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
    fatMassKg: number | null;
    leanMassKg: number | null;
    skeletalMuscleKg: number | null;
    totalBodyWaterL: number | null;
    visceralFatLevel: number | null;
    boneMassKg: number | null;
    bmrDeviceKcal: number | null;
    phaseAngleDeg: number | null;
    resistanceOhm: number | null;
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
    hungerBefore: number | null;
    satietyAfter: number | null;
    mood: FoodLogMoodKey | null;
    symptoms: string[];
    adherence: FoodLogAdherenceKey | null;
  }>;
  behavioralSummary: BehavioralDiarySummary;
  anamnesisAnswers: Array<[string, string]>;
  questionnaireResponses: PatientQuestionnaireResponseDto[];
  goals: Array<{
    id: string;
    title: string;
    target: string | null;
    status: string;
    frequency: string;
    icon: string | null;
    streak: GoalStreakSummary;
    last7Days: Array<{ ymd: string; completed: boolean }>;
  }>;
  reminders: PatientReminderDto[];
  notes: Array<{ id: string; body: string; createdAtLabel: string }>;
  appointments: Array<{ id: string; when: string; typeName: string; status: string }>;
  followUps: Array<{ id: string; kind: string; status: string; answersText: string | null }>;
  staffName: string;
  labBiomarkers: LabBiomarkerDto[];
  labExamRecords: LabExamRecordDto[];
  labExamOrders: LabExamOrderDto[];
  prescriptions: PrescriptionDto[];
  prescriptionTemplates: PrescriptionTemplateDto[];
  vitrineItems: VitrineQuickPickItem[];
}

type TabKey =
  | "resumo"
  | "planos"
  | "receituario"
  | "energia"
  | "avaliacoes"
  | "exames"
  | "diario"
  | "clinico"
  | "consultas";

export function PatientChartClient({ data }: { data: PatientChartData }) {
  const router = useRouter();
  const { patient } = data;
  const latestMeasure = data.measurements[0] || null;
  const latestCalc = data.energyCalculations[0] || null;

  const [tab, setTab] = useState<TabKey>("resumo");
  const [mealPlans, setMealPlans] = useState<PatientMealPlanSummary[]>(() => sortPatientMealPlans(data.mealPlans));
  const [planFilter, setPlanFilter] = useState<"all" | "active" | "draft" | "history">("all");
  const [planBusyId, setPlanBusyId] = useState<string | null>(null);
  const [planFeedback, setPlanFeedback] = useState<{ tone: "ok" | "err"; text: string } | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<PatientMealPlanSummary | null>(null);
  const [renameTarget, setRenameTarget] = useState<PatientMealPlanSummary | null>(null);
  const [renameValue, setRenameValue] = useState("");
  const [variantTarget, setVariantTarget] = useState<PatientMealPlanSummary | null>(null);
  const [variantLabelInput, setVariantLabelInput] = useState("");
  const [variantWeekdaysInput, setVariantWeekdaysInput] = useState<number[]>([]);
  const [variantOrderInput, setVariantOrderInput] = useState(0);
  const [cloneTarget, setCloneTarget] = useState<PatientMealPlanSummary | null>(null);
  const [cloneTitleInput, setCloneTitleInput] = useState("");
  const [cloneLabelInput, setCloneLabelInput] = useState("");
  const [cloneWeekdaysInput, setCloneWeekdaysInput] = useState<number[]>([]);
  const [cloneActivateInput, setCloneActivateInput] = useState(true);

  const [profileOpen, setProfileOpen] = useState(false);
  const [newPlanOpen, setNewPlanOpen] = useState(false);
  const [energyOpen, setEnergyOpen] = useState(false);
  const [measureOpen, setMeasureOpen] = useState(false);
  const [goalOpen, setGoalOpen] = useState(false);
  const [goalIconInput, setGoalIconInput] = useState("");
  const [noteOpen, setNoteOpen] = useState(false);

  useEffect(() => {
    setMealPlans(sortPatientMealPlans(data.mealPlans));
  }, [data.mealPlans]);

  useEffect(() => {
    if (!planFeedback) return;
    const t = setTimeout(() => setPlanFeedback(null), 5000);
    return () => clearTimeout(t);
  }, [planFeedback]);

  const activePlans = mealPlans.filter((p) => p.isActive && p.published);
  const primaryActivePlan = activePlans[0] || null;
  const draftPlansCount = mealPlans.filter((p) => getMealPlanStatus(p) === "draft").length;
  const historyPlansCount = mealPlans.filter((p) => getMealPlanStatus(p) === "history").length;
  const filteredMealPlans = mealPlans.filter((p) => {
    if (planFilter === "all") return true;
    return getMealPlanStatus(p) === planFilter;
  });

  function toggleWeekdayInList(list: number[], day: number): number[] {
    return list.includes(day) ? list.filter((d) => d !== day) : [...list, day].sort((a, b) => a - b);
  }

  function openVariantConfig(plan: PatientMealPlanSummary) {
    setVariantTarget(plan);
    setVariantLabelInput(plan.variantLabel || "");
    setVariantWeekdaysInput(normalizeWeekdays(plan.weekdays));
    setVariantOrderInput(plan.displayOrder ?? 0);
  }

  function openCloneAsVariant(plan: PatientMealPlanSummary) {
    const suggestedLabel = suggestCloneVariantLabel(plan.variantLabel || plan.title);
    const complementaryDays = getComplementaryWeekdays(plan.weekdays);
    const baseTitle = plan.variantLabel
      ? plan.title
          .replace(new RegExp(`\\s*[—–-]\\s*${plan.variantLabel.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}$`, "i"), "")
          .trim() || plan.title
      : plan.title;
    setCloneTarget(plan);
    setCloneLabelInput(suggestedLabel);
    setCloneTitleInput(`${baseTitle} — ${suggestedLabel}`);
    setCloneWeekdaysInput(complementaryDays);
    setCloneActivateInput(plan.isActive);
  }

  async function handleActivatePlan(plan: PatientMealPlanSummary) {
    setPlanBusyId(plan.id);
    try {
      const res = await fetch(`/api/meal-plans/${plan.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "activate" }),
      });
      const payload = await res.json().catch(() => ({}));
      if (!res.ok) {
        setPlanFeedback({ tone: "err", text: payload.error || "Erro ao ativar o plano." });
        return;
      }
      const nowIso = new Date().toISOString();
      const todayLabel = new Date().toLocaleDateString("pt-BR");
      setMealPlans((prev) =>
        sortPatientMealPlans(
          prev.map((p) =>
            p.id === plan.id
              ? {
                  ...p,
                  isActive: true,
                  published: true,
                  publishedAt: p.publishedAt || nowIso,
                  publishedAtLabel: p.publishedAtLabel || todayLabel,
                  updatedAt: nowIso,
                  updatedAtLabel: todayLabel,
                }
              : p,
          ),
        ),
      );
      setPlanFeedback({
        tone: "ok",
        text: `"${plan.title}" está ativo no app do paciente (outros planos ativos foram preservados).`,
      });
      router.refresh();
    } finally {
      setPlanBusyId(null);
    }
  }

  async function handleSaveVariantConfig() {
    if (!variantTarget) return;
    setPlanBusyId(variantTarget.id);
    try {
      const res = await fetch(`/api/meal-plans/${variantTarget.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "update_variant",
          variantLabel: variantLabelInput.trim() || null,
          weekdays: variantWeekdaysInput,
          displayOrder: Math.max(0, Math.min(99, Math.trunc(Number(variantOrderInput) || 0))),
        }),
      });
      const payload = await res.json().catch(() => ({}));
      if (!res.ok) {
        setPlanFeedback({ tone: "err", text: payload.error || "Erro ao configurar variação." });
        return;
      }
      const updatedLabel = variantLabelInput.trim() || null;
      const updatedDays = normalizeWeekdays(variantWeekdaysInput);
      const updatedOrder = Math.max(0, Math.min(99, Math.trunc(Number(variantOrderInput) || 0)));
      setMealPlans((prev) =>
        sortPatientMealPlans(
          prev.map((p) =>
            p.id === variantTarget.id
              ? { ...p, variantLabel: updatedLabel, weekdays: updatedDays, displayOrder: updatedOrder }
              : p,
          ),
        ),
      );
      setPlanFeedback({ tone: "ok", text: `Configuração de rotina salva para "${variantTarget.title}".` });
      setVariantTarget(null);
      router.refresh();
    } finally {
      setPlanBusyId(null);
    }
  }

  async function handleCloneAsVariant() {
    if (!cloneTarget) return;
    setPlanBusyId(cloneTarget.id);
    try {
      const res = await fetch(`/api/meal-plans/${cloneTarget.id}/clone-variant`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title: cloneTitleInput.trim() || undefined,
          variantLabel: cloneLabelInput.trim() || null,
          weekdays: cloneWeekdaysInput,
          displayOrder: Math.min(99, (cloneTarget.displayOrder ?? 0) + 1),
          activate: cloneActivateInput,
        }),
      });
      const payload = await res.json().catch(() => ({}));
      if (!res.ok || !payload.plan) {
        setPlanFeedback({ tone: "err", text: payload.error || "Erro ao clonar variação." });
        return;
      }
      const nowIso = new Date().toISOString();
      const todayLabel = new Date().toLocaleDateString("pt-BR");
      const cloned: PatientMealPlanSummary = {
        ...cloneTarget,
        id: payload.plan.id,
        title: payload.plan.title,
        variantLabel: payload.plan.variantLabel ?? null,
        weekdays: Array.isArray(payload.plan.weekdays) ? payload.plan.weekdays : [],
        displayOrder: payload.plan.displayOrder ?? cloneTarget.displayOrder + 1,
        isActive: Boolean(payload.plan.isActive),
        published: Boolean(payload.plan.publishedAt),
        publishedAt: payload.plan.publishedAt ? new Date(payload.plan.publishedAt).toISOString() : null,
        publishedAtLabel: payload.plan.publishedAt ? todayLabel : null,
        sentWhatsappAtLabel: null,
        updatedAt: nowIso,
        updatedAtLabel: todayLabel,
      };
      setMealPlans((prev) => sortPatientMealPlans([cloned, ...prev]));
      setCloneTarget(null);
      setPlanFeedback({
        tone: "ok",
        text: `Variação "${cloned.title}" criada${cloned.isActive ? " e ativada" : " em rascunho"}!`,
      });
      router.refresh();
    } finally {
      setPlanBusyId(null);
    }
  }

  async function handleDeactivatePlan(plan: PatientMealPlanSummary) {
    setPlanBusyId(plan.id);
    try {
      const res = await fetch(`/api/meal-plans/${plan.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "deactivate" }),
      });
      const payload = await res.json().catch(() => ({}));
      if (!res.ok) {
        setPlanFeedback({ tone: "err", text: payload.error || "Erro ao desativar o plano." });
        return;
      }
      setMealPlans((prev) => sortPatientMealPlans(prev.map((p) => (p.id === plan.id ? { ...p, isActive: false } : p))));
      setPlanFeedback({
        tone: "ok",
        text: `"${plan.title}" foi desativado e movido para o histórico (não aparece mais no app do paciente).`,
      });
      router.refresh();
    } finally {
      setPlanBusyId(null);
    }
  }

  async function handleDuplicatePlan(plan: PatientMealPlanSummary) {
    setPlanBusyId(plan.id);
    try {
      const res = await fetch(`/api/meal-plans/${plan.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "duplicate" }),
      });
      const payload = await res.json().catch(() => ({}));
      if (!res.ok || !payload.plan) {
        setPlanFeedback({ tone: "err", text: payload.error || "Erro ao duplicar o plano." });
        return;
      }
      const nowIso = new Date().toISOString();
      const todayLabel = new Date().toLocaleDateString("pt-BR");
      const cloned: PatientMealPlanSummary = {
        ...plan,
        id: payload.plan.id,
        title: payload.plan.title,
        isActive: false,
        published: false,
        publishedAt: null,
        publishedAtLabel: null,
        sentWhatsappAtLabel: null,
        updatedAt: nowIso,
        updatedAtLabel: todayLabel,
      };
      setMealPlans((prev) => sortPatientMealPlans([cloned, ...prev]));
      setPlanFeedback({ tone: "ok", text: `Cópia "${cloned.title}" criada em rascunho.` });
      router.refresh();
    } finally {
      setPlanBusyId(null);
    }
  }

  async function handleRenamePlan() {
    if (!renameTarget) return;
    const trimmed = renameValue.trim();
    if (!trimmed) return;
    setPlanBusyId(renameTarget.id);
    try {
      const res = await fetch(`/api/meal-plans/${renameTarget.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "rename", title: trimmed }),
      });
      const payload = await res.json().catch(() => ({}));
      if (!res.ok) {
        setPlanFeedback({ tone: "err", text: payload.error || "Erro ao renomear o plano." });
        return;
      }
      setMealPlans((prev) => prev.map((p) => (p.id === renameTarget.id ? { ...p, title: trimmed } : p)));
      setPlanFeedback({ tone: "ok", text: `Plano renomeado para "${trimmed}".` });
      setRenameTarget(null);
      router.refresh();
    } finally {
      setPlanBusyId(null);
    }
  }

  async function handleDeletePlan() {
    if (!deleteTarget) return;
    setPlanBusyId(deleteTarget.id);
    try {
      const res = await fetch(`/api/meal-plans/${deleteTarget.id}`, { method: "DELETE" });
      const payload = await res.json().catch(() => ({}));
      if (!res.ok) {
        setPlanFeedback({ tone: "err", text: payload.error || "Erro ao excluir o plano." });
        return;
      }
      const deletedTitle = deleteTarget.title;
      setMealPlans((prev) => prev.filter((p) => p.id !== deleteTarget.id));
      setDeleteTarget(null);
      setPlanFeedback({ tone: "ok", text: `Plano "${deletedTitle}" excluído permanentemente.` });
      router.refresh();
    } finally {
      setPlanBusyId(null);
    }
  }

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
    resistanceOhm: null,
    reactanceOhm: null,
    reportFilePath: null,
    segmentalData: null,
  });

  function mergeExtractedBia(extracted: ExtractedBiaData) {
    setBiaValues((prev) => ({
      ...prev,
      ...Object.fromEntries(Object.entries(extracted).filter(([, v]) => v !== undefined && v !== null)),
    }));
  }

  function estimateBiaFromForm() {
    if (!biaValues.weightKg || !biaValues.heightCm) return;
    try {
      const hasImp = biaValues.resistanceOhm != null && biaValues.resistanceOhm > 0;
      const comp = calculateBiaComposition({
        weightKg: biaValues.weightKg,
        heightCm: biaValues.heightCm,
        ageYears: patient.ageYears,
        sex: (patient.profile?.biologicalSex === "MALE" ? "MALE" : "FEMALE") as BiologicalSex,
        impedanceOhm: hasImp ? biaValues.resistanceOhm : undefined,
        allowBmiFallback: !hasImp,
      });
      mergeExtractedBia({
        bodyFatPct: comp.bodyFatPct ?? null,
        fatMassKg: comp.fatMassKg ?? null,
        leanMassKg: comp.leanMassKg ?? null,
        skeletalMuscleKg: comp.skeletalMuscleKg ?? null,
        totalBodyWaterL: comp.totalBodyWaterL ?? null,
        visceralFatLevel: comp.visceralFatLevel ?? null,
        boneMassKg: comp.boneMassKg ?? null,
        bmrDeviceKcal: comp.bmrDeviceKcal ?? null,
      });
    } catch {
      /* ignore out-of-range manual entry */
    }
  }

  const patientSex = (patient.profile?.biologicalSex === "MALE" ? "MALE" : "FEMALE") as BiologicalSex;

  const liveBiaPreview =
    biaValues.weightKg && (biaValues.bodyFatPct != null || biaValues.resistanceOhm != null)
      ? deriveBiaCompositionSummary({
          weightKg: biaValues.weightKg,
          heightCm: biaValues.heightCm,
          ageYears: patient.ageYears,
          sex: patientSex,
          resistanceOhm: biaValues.resistanceOhm,
          bodyFatPct: biaValues.bodyFatPct,
          fatMassKg: biaValues.fatMassKg,
          leanMassKg: biaValues.leanMassKg,
          skeletalMuscleKg: biaValues.skeletalMuscleKg,
          totalBodyWaterL: biaValues.totalBodyWaterL,
          visceralFatLevel: biaValues.visceralFatLevel,
          boneMassKg: biaValues.boneMassKg,
          bmrDeviceKcal: biaValues.bmrDeviceKcal,
        })
      : null;

  const latestBiaSummary =
    latestMeasure?.weightKg && (latestMeasure.bodyFatPct != null || latestMeasure.resistanceOhm != null)
      ? deriveBiaCompositionSummary({
          weightKg: latestMeasure.weightKg,
          heightCm: latestMeasure.heightCm,
          ageYears: patient.ageYears,
          sex: patientSex,
          resistanceOhm: latestMeasure.resistanceOhm,
          bodyFatPct: latestMeasure.bodyFatPct,
          fatMassKg: latestMeasure.fatMassKg,
          leanMassKg: latestMeasure.leanMassKg,
          skeletalMuscleKg: latestMeasure.skeletalMuscleKg,
          totalBodyWaterL: latestMeasure.totalBodyWaterL,
          visceralFatLevel: latestMeasure.visceralFatLevel,
          boneMassKg: latestMeasure.boneMassKg,
          bmrDeviceKcal: latestMeasure.bmrDeviceKcal,
        })
      : null;

  function numInputVal(v: number | null | undefined): string {
    return v != null ? String(v) : "";
  }

  const tabs: Array<{ key: TabKey; label: string; count?: number }> = [
    { key: "resumo", label: "Resumo" },
    { key: "planos", label: "Planos", count: mealPlans.length },
    { key: "receituario", label: "Receituário", count: data.prescriptions.length },
    { key: "energia", label: "Energia", count: data.energyCalculations.length },
    { key: "avaliacoes", label: "Avaliações & BIA", count: data.measurements.length },
    { key: "exames", label: "Exames", count: data.labExamRecords.length },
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
          <p className="text-xs text-[var(--muted)]">{activePlans.length > 1 ? "Planos ativos" : "Plano ativo"}</p>
          <p
            className="font-heading mt-1 truncate text-xl leading-snug sm:text-2xl"
            title={activePlans.map((p) => getPlanVariantDisplayName(p)).join(" · ")}
          >
            {activePlans.length === 0
              ? "Nenhum"
              : activePlans.length === 1
                ? primaryActivePlan?.title
                : `${activePlans.length} variações ativas`}
          </p>
          <p className="text-[11px] text-[var(--muted)]">
            {mealPlans.length} plano(s) no total
            {draftPlansCount > 0 ? ` · ${draftPlansCount} rascunho(s)` : ""}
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

      {planFeedback && (
        <div
          role="status"
          className={`flex items-center justify-between gap-2 rounded-2xl border px-4 py-2.5 text-xs font-medium ${
            planFeedback.tone === "err"
              ? "border-rose-200 bg-rose-50 text-rose-900"
              : "border-emerald-200 bg-emerald-50 text-emerald-900"
          }`}
        >
          <span>{planFeedback.text}</span>
          <button type="button" onClick={() => setPlanFeedback(null)} aria-label="Fechar aviso">
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      {/* TAB: RESUMO */}
      {tab === "resumo" && (
        <div className="grid gap-5 lg:grid-cols-2">
          <div className="card space-y-3 p-5">
            <div className="flex items-center justify-between gap-2">
              <h2 className="font-heading text-xl">Planos alimentares</h2>
              <div className="flex items-center gap-3">
                {mealPlans.length > 0 && (
                  <button
                    type="button"
                    onClick={() => setTab("planos")}
                    className="text-xs font-medium text-[var(--muted)] hover:text-[var(--ink)] hover:underline"
                  >
                    Gerenciar ({mealPlans.length})
                  </button>
                )}
                <button type="button" onClick={() => setNewPlanOpen(true)} className="text-xs font-semibold text-[var(--brand)] hover:underline">
                  + Novo plano
                </button>
              </div>
            </div>
            {mealPlans.length === 0 ? (
              <p className="text-sm text-[var(--muted)]">Nenhum plano alimentar ainda.</p>
            ) : (
              <div className="space-y-2">
                {activePlans.length === 0 && (
                  <div className="flex items-center gap-2 rounded-xl border border-amber-200 bg-amber-50/75 px-3 py-2 text-xs text-amber-900">
                    <AlertCircle className="h-3.5 w-3.5 shrink-0" />
                    <span>Nenhum plano ativo no app do paciente. Ative um ou mais planos abaixo.</span>
                  </div>
                )}
                {mealPlans.slice(0, 4).map((p) => {
                  const st = getMealPlanStatus(p);
                  const isBusy = planBusyId === p.id;
                  return (
                    <div
                      key={p.id}
                      className={`flex flex-wrap items-center justify-between gap-2 rounded-xl border p-3 text-sm ${
                        st === "active"
                          ? "border-emerald-200 bg-emerald-50/40"
                          : "border-[color-mix(in_oklab,var(--ink)_8%,transparent)] bg-white"
                      }`}
                    >
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <p className="truncate font-semibold">{p.title}</p>
                          {p.variantLabel && (
                            <span className="rounded-full bg-[color-mix(in_oklab,var(--brand)_12%,transparent)] px-2 py-0.5 text-[10px] font-bold text-[var(--brand)]">
                              {p.variantLabel}
                            </span>
                          )}
                          <span
                            className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                              st === "active"
                                ? "bg-emerald-100 text-emerald-800"
                                : st === "history"
                                  ? "bg-slate-100 text-slate-700"
                                  : "bg-amber-100 text-amber-800"
                            }`}
                          >
                            {st === "active" ? "Ativo" : st === "history" ? "Histórico" : "Rascunho"}
                          </span>
                        </div>
                        <p className="text-xs text-[var(--muted)]">
                          {p.weekdays.length > 0 ? `${formatWeekdaysLabel(p.weekdays)} · ` : ""}
                          {p.mealsCount} refeições
                          {p.targetKcal ? ` · ${Math.round(p.targetKcal)} kcal` : ""} · {p.updatedAtLabel}
                        </p>
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        {st !== "active" && (
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => handleActivatePlan(p)}
                            className="btn btn-outline btn-sm !text-xs text-emerald-800 hover:border-emerald-300 hover:bg-emerald-50"
                          >
                            Ativar
                          </button>
                        )}
                        <Link href={`/admin/pacientes/${patient.id}/planos/${p.id}`} className="btn btn-primary btn-sm">
                          Abrir
                        </Link>
                      </div>
                    </div>
                  );
                })}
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
        <div className="space-y-4">
          {/* Active Plans Routine Banner */}
          {activePlans.length > 0 ? (
            <div className="card border-emerald-200/90 bg-gradient-to-br from-emerald-50/60 via-white to-white p-5 space-y-4">
              <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                <div className="min-w-0 space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="inline-flex items-center gap-1 rounded-full bg-emerald-600 px-2.5 py-0.5 text-[11px] font-bold text-white">
                      <CheckCircle2 className="h-3 w-3" />
                      {activePlans.length === 1
                        ? "Plano ativo no app do paciente"
                        : `${activePlans.length} variações ativas simultaneamente`}
                    </span>
                  </div>
                  <h3 className="font-heading text-2xl text-[var(--ink)]">
                    {activePlans.length === 1
                      ? activePlans[0].title
                      : activePlans.map((p) => getPlanVariantDisplayName(p)).join(" · ")}
                  </h3>
                </div>

                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  {activePlans.length > 1 ? (
                    <PdfActionButton
                      href={`/api/meal-plans/consolidated/pdf?patientId=${patient.id}`}
                      shareTitle={`Planejamento consolidado — ${patient.name}`}
                      label="PDF consolidado"
                      className="btn btn-primary btn-sm"
                    />
                  ) : (
                    <>
                      <Link
                        href={`/admin/pacientes/${patient.id}/planos/${activePlans[0].id}`}
                        className="btn btn-primary btn-sm"
                      >
                        <UtensilsCrossed className="h-3.5 w-3.5" />
                        Abrir Construtor
                      </Link>
                      <PdfActionButton
                        href={`/api/meal-plans/${activePlans[0].id}/pdf`}
                        shareTitle={activePlans[0].title}
                        className="btn btn-outline btn-sm"
                      />
                    </>
                  )}
                </div>
              </div>

              {/* Weekly coverage bar when multiple active plans exist or weekdays are configured */}
              {(activePlans.length > 1 || activePlans.some((p) => p.weekdays.length > 0)) && (
                <div className="grid grid-cols-7 gap-1.5 rounded-2xl border border-emerald-200/70 bg-white/90 p-2.5">
                  {WEEKDAY_OPTIONS.map((wd) => {
                    const matched = selectActiveMealPlanForWeekday(activePlans, wd.value);
                    return (
                      <div
                        key={wd.value}
                        className="flex flex-col items-center rounded-xl bg-[var(--paper)]/70 px-1.5 py-1.5 text-center"
                        title={matched ? `${wd.label}: ${getPlanVariantDisplayName(matched)}` : wd.label}
                      >
                        <span className="text-[10px] font-bold uppercase tracking-wider text-[var(--muted)]">
                          {wd.short}
                        </span>
                        <span className="mt-0.5 line-clamp-1 w-full text-[11px] font-semibold text-[var(--brand)]">
                          {matched ? getPlanVariantDisplayName(matched) : "—"}
                        </span>
                      </div>
                    );
                  })}
                </div>
              )}

              <div className="grid gap-2 sm:grid-cols-2">
                {activePlans.map((ap) => (
                  <div
                    key={ap.id}
                    className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-emerald-200/80 bg-white px-3.5 py-2.5 text-xs"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="font-semibold text-[var(--ink)]">{ap.title}</span>
                        {ap.variantLabel && (
                          <span className="rounded-full bg-[color-mix(in_oklab,var(--brand)_12%,transparent)] px-2 py-0.5 text-[10px] font-bold text-[var(--brand)]">
                            {ap.variantLabel}
                          </span>
                        )}
                      </div>
                      <p className="mt-0.5 text-[11px] text-[var(--muted)]">
                        {formatWeekdaysLabel(ap.weekdays)}
                        {ap.targetKcal ? ` · ${Math.round(ap.targetKcal)} kcal` : ""}
                        {ap.targetProteinG != null && ap.targetCarbsG != null && ap.targetFatG != null
                          ? ` (P${Math.round(ap.targetProteinG)} C${Math.round(ap.targetCarbsG)} G${Math.round(ap.targetFatG)})`
                          : ""}
                      </p>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <Link
                        href={`/admin/pacientes/${patient.id}/planos/${ap.id}`}
                        className="btn btn-outline btn-sm !min-h-[30px] !px-2.5 !text-[11px]"
                      >
                        Editar
                      </Link>
                      <button
                        type="button"
                        disabled={planBusyId === ap.id}
                        onClick={() => handleDeactivatePlan(ap)}
                        className="btn btn-ghost btn-sm !min-h-[30px] !px-2.5 !text-[11px]"
                      >
                        Desativar
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          ) : (
            <div className="flex flex-col gap-3 rounded-2xl border border-amber-200 bg-amber-50/75 p-4 text-sm text-amber-950 sm:flex-row sm:items-center sm:justify-between">
              <div className="flex items-start gap-2.5">
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" />
                <div>
                  <p className="font-semibold">Nenhum plano alimentar ativo no momento</p>
                  <p className="text-xs text-amber-900/80">
                    O paciente não verá um cardápio no aplicativo até que você clique em <strong>Ativar</strong> em um
                    ou mais planos abaixo ou crie um novo plano.
                  </p>
                </div>
              </div>
              <button type="button" onClick={() => setNewPlanOpen(true)} className="btn btn-primary btn-sm shrink-0">
                <Plus className="h-4 w-4" />
                Novo plano
              </button>
            </div>
          )}

          {/* Plans List & Management */}
          <div className="card space-y-4 p-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="font-heading text-2xl">Todos os planos ({mealPlans.length})</h2>
                <p className="text-xs text-[var(--muted)]">
                  Você pode manter múltiplos planos ativos simultaneamente (ex.: Dia de Treino + Dia de Descanso) com
                  dias da semana configurados e lista de compras semanal ponderada automaticamente.
                </p>
              </div>
              <button type="button" onClick={() => setNewPlanOpen(true)} className="btn btn-primary btn-sm">
                <Plus className="h-4 w-4" />
                Novo plano no Construtor
              </button>
            </div>

            {mealPlans.length > 1 && (
              <div className="flex flex-wrap items-center gap-1.5">
                {(
                  [
                    ["all", `Todos (${mealPlans.length})`],
                    ["active", `Ativos (${activePlans.length})`],
                    ["draft", `Rascunhos (${draftPlansCount})`],
                    ["history", `Histórico (${historyPlansCount})`],
                  ] as const
                ).map(([key, label]) => (
                  <button
                    key={key}
                    type="button"
                    onClick={() => setPlanFilter(key)}
                    className={`rounded-full px-3 py-1 text-xs font-semibold transition ${
                      planFilter === key
                        ? "bg-[var(--brand)] text-white"
                        : "bg-[var(--paper)] text-[var(--muted)] hover:text-[var(--ink)]"
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
            )}

            {filteredMealPlans.length === 0 ? (
              <p className="py-6 text-center text-sm text-[var(--muted)]">
                {mealPlans.length === 0 ? (
                  <>
                    Nenhum plano alimentar criado ainda. Clique em <strong>Novo plano no Construtor</strong>.
                  </>
                ) : (
                  "Nenhum plano encontrado neste filtro."
                )}
              </p>
            ) : (
              <div className="space-y-2.5">
                {filteredMealPlans.map((p) => {
                  const st = getMealPlanStatus(p);
                  const isBusy = planBusyId === p.id;
                  return (
                    <div
                      key={p.id}
                      className={`space-y-3 rounded-2xl border p-4 text-sm transition ${
                        st === "active"
                          ? "border-emerald-200 bg-emerald-50/35"
                          : "border-[color-mix(in_oklab,var(--ink)_8%,transparent)] bg-white"
                      }`}
                    >
                      <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
                        <div className="min-w-0 space-y-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <p className="font-semibold text-[var(--ink)]">{p.title}</p>
                            {p.variantLabel && (
                              <span className="inline-flex items-center gap-1 rounded-full bg-[color-mix(in_oklab,var(--brand)_12%,transparent)] px-2.5 py-0.5 text-[10px] font-bold text-[var(--brand)]">
                                <Layers className="h-3 w-3" />
                                {p.variantLabel}
                              </span>
                            )}
                            <span
                              className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-bold ${
                                st === "active"
                                  ? "bg-emerald-100 text-emerald-800"
                                  : st === "history"
                                    ? "bg-slate-100 text-slate-700"
                                    : "bg-amber-100 text-amber-800"
                              }`}
                            >
                              {st === "active" && <CheckCircle2 className="h-3 w-3" />}
                              {st === "active" ? "Ativo" : st === "history" ? "Histórico" : "Rascunho"}
                            </span>
                            {p.weekdays.length > 0 && (
                              <span className="inline-flex items-center gap-1 rounded-full border border-[color-mix(in_oklab,var(--ink)_10%,transparent)] bg-white px-2 py-0.5 text-[10px] font-semibold text-[var(--ink)]">
                                <CalendarDays className="h-3 w-3 text-[var(--accent)]" />
                                {formatWeekdaysLabel(p.weekdays)}
                              </span>
                            )}
                            {p.sentWhatsappAtLabel && (
                              <span className="rounded-full bg-[var(--paper)] px-2 py-0.5 text-[10px] font-medium text-[var(--muted)]">
                                Enviado em {p.sentWhatsappAtLabel}
                              </span>
                            )}
                          </div>
                          <p className="text-xs text-[var(--muted)]">
                            {p.mealsCount} refeição(ões) · {p.itemsCount} item(ns) ·{" "}
                            {p.targetKcal ? `Meta ${Math.round(p.targetKcal)} kcal` : "Sem meta"} · Atualizado em{" "}
                            {p.updatedAtLabel}
                          </p>
                        </div>

                        <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                          {st !== "active" ? (
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => handleActivatePlan(p)}
                              className="btn btn-sm border border-emerald-300 bg-emerald-600 text-white hover:bg-emerald-700"
                            >
                              <CheckCircle2 className="h-3.5 w-3.5" />
                              {isBusy ? "Ativando…" : "Ativar"}
                            </button>
                          ) : (
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => handleDeactivatePlan(p)}
                              className="btn btn-outline btn-sm"
                            >
                              <PauseCircle className="h-3.5 w-3.5" />
                              Desativar
                            </button>
                          )}
                          <Link href={`/admin/pacientes/${patient.id}/planos/${p.id}`} className="btn btn-primary btn-sm">
                            <UtensilsCrossed className="h-3.5 w-3.5" />
                            Abrir
                          </Link>
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center gap-1.5 border-t border-[color-mix(in_oklab,var(--ink)_6%,transparent)] pt-2.5">
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => openVariantConfig(p)}
                          className="btn btn-outline btn-sm !min-h-[32px] !px-3 !text-xs"
                        >
                          <SlidersHorizontal className="h-3.5 w-3.5" />
                          Rotina / Dias
                        </button>
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => openCloneAsVariant(p)}
                          className="btn btn-outline btn-sm !min-h-[32px] !px-3 !text-xs text-[var(--brand)] hover:border-[var(--brand)]"
                        >
                          <Layers className="h-3.5 w-3.5" />
                          Clonar como variação
                        </button>
                        <PdfActionButton
                          href={`/api/meal-plans/${p.id}/pdf`}
                          shareTitle={p.title}
                          className="btn btn-outline btn-sm !min-h-[32px] !px-3 !text-xs"
                        />
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => handleDuplicatePlan(p)}
                          className="btn btn-outline btn-sm !min-h-[32px] !px-3 !text-xs"
                        >
                          <Copy className="h-3.5 w-3.5" />
                          Duplicar
                        </button>
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => {
                            setRenameTarget(p);
                            setRenameValue(p.title);
                          }}
                          className="btn btn-outline btn-sm !min-h-[32px] !px-3 !text-xs"
                        >
                          <Pencil className="h-3.5 w-3.5" />
                          Renomear
                        </button>
                        <form
                          action={async (fd) => {
                            await savePlanAsTemplate(fd);
                            setPlanFeedback({ tone: "ok", text: `Template criado a partir de "${p.title}".` });
                          }}
                        >
                          <input type="hidden" name="sourceId" value={p.id} />
                          <input type="hidden" name="title" value={`Template — ${p.title}`} />
                          <button type="submit" className="btn btn-ghost btn-sm !min-h-[32px] !px-3 !text-xs">
                            <BookmarkPlus className="h-3.5 w-3.5" />
                            Salvar template
                          </button>
                        </form>
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => setDeleteTarget(p)}
                          className="btn btn-outline btn-sm !min-h-[32px] !px-3 !text-xs text-rose-700 hover:border-rose-200 hover:bg-rose-50 sm:ml-auto"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                          Excluir
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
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
            {latestBiaSummary?.indicators && latestBiaSummary.indicators.length > 0 && (
              <BiaCompositionPanel
                composition={latestBiaSummary}
                title={`Análise de bioimpedância (${latestMeasure?.recordedAtLabel || "última avaliação"})`}
              />
            )}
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
                        {m.recordedAtLabel} · [
                        {m.source === "WEB_BLUETOOTH"
                          ? "Balança BLE"
                          : m.source === "INBODY_CSV"
                            ? "CSV BIA"
                            : m.source === "BIA_REPORT_AI"
                              ? "Laudo IA"
                              : m.source === "WITHINGS"
                                ? "Withings"
                                : "Manual"}
                        ] {m.protocol || m.deviceModel || ""}
                      </p>
                      <p className="mt-0.5 text-[var(--muted)]">
                        {m.weightKg ?? "-"} kg · IMC {m.bmi ?? "-"} · %G {m.bodyFatPct ?? "-"}% · MLG{" "}
                        {m.leanMassKg ?? "-"} kg
                        {m.skeletalMuscleKg != null ? ` · MME ${m.skeletalMuscleKg} kg` : ""}
                        {m.totalBodyWaterL != null ? ` · Água ${m.totalBodyWaterL} L` : ""}
                        {m.visceralFatLevel != null ? ` · Visceral ${m.visceralFatLevel}` : ""}
                        {m.boneMassKg != null ? ` · Óssea ${m.boneMassKg} kg` : ""}
                        {m.bmrDeviceKcal != null ? ` · TMB ${Math.round(m.bmrDeviceKcal)} kcal` : ""}
                        {m.resistanceOhm != null ? ` · ${m.resistanceOhm} Ω` : ""}
                        {m.phaseAngleDeg != null ? ` · AF ${m.phaseAngleDeg}°` : ""}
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
        <div className="space-y-5">
          {/* Consolidated Behavioral Patterns Summary */}
          <div className="card space-y-4 p-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <HeartPulse className="h-5 w-5 text-[var(--brand)]" />
                <h2 className="font-heading text-xl">Padrões Comportamentais</h2>
              </div>
              <span className="text-xs text-[var(--muted)]">
                {data.behavioralSummary.behavioralEntries} de {data.behavioralSummary.totalEntries} registro(s) com sinais
              </span>
            </div>

            {data.behavioralSummary.behavioralEntries === 0 ? (
              <p className="text-xs text-[var(--muted)]">
                Ainda não há sinais comportamentais (fome, saciedade, humor, sintomas ou aderência) registrados neste diário.
              </p>
            ) : (
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                <div className="rounded-xl border border-[color-mix(in_oklab,var(--ink)_8%,transparent)] bg-[var(--paper)]/50 p-3">
                  <p className="text-[11px] font-semibold uppercase tracking-wider text-[var(--muted)]">Fome / Saciedade</p>
                  <p className="mt-1 font-heading text-xl text-[var(--ink)] tabular-nums">
                    {data.behavioralSummary.avgHungerBefore != null ? `${data.behavioralSummary.avgHungerBefore}/5` : "—"}
                    <span className="mx-1.5 text-sm font-normal text-[var(--muted)]">→</span>
                    {data.behavioralSummary.avgSatietyAfter != null ? `${data.behavioralSummary.avgSatietyAfter}/5` : "—"}
                  </p>
                  <p className="text-[11px] text-[var(--muted)]">Média antes → depois</p>
                </div>

                <div className="rounded-xl border border-[color-mix(in_oklab,var(--ink)_8%,transparent)] bg-[var(--paper)]/50 p-3">
                  <p className="text-[11px] font-semibold uppercase tracking-wider text-[var(--muted)]">Aderência</p>
                  <p className="mt-1 font-heading text-xl text-[var(--ink)] tabular-nums">
                    {data.behavioralSummary.adherenceCounts.onPlanPct != null
                      ? `${data.behavioralSummary.adherenceCounts.onPlanPct}% no plano`
                      : "—"}
                  </p>
                  <p className="text-[11px] text-[var(--muted)]">
                    No plano: {data.behavioralSummary.adherenceCounts.ON_PLAN} · Parcial: {data.behavioralSummary.adherenceCounts.PARTIAL} · Fora: {data.behavioralSummary.adherenceCounts.OFF_PLAN}
                  </p>
                </div>

                <div className="rounded-xl border border-[color-mix(in_oklab,var(--ink)_8%,transparent)] bg-[var(--paper)]/50 p-3">
                  <p className="text-[11px] font-semibold uppercase tracking-wider text-[var(--muted)]">Humor frequente</p>
                  <div className="mt-1.5 flex flex-wrap gap-1">
                    {data.behavioralSummary.moodCounts.length === 0 ? (
                      <span className="text-xs text-[var(--muted)]">—</span>
                    ) : (
                      data.behavioralSummary.moodCounts.slice(0, 3).map((m) => {
                        const meta = FOOD_LOG_MOOD_META[m.mood as FoodLogMoodKey];
                        return (
                          <span
                            key={m.mood}
                            className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-semibold ${
                              meta?.badgeClass || "bg-white text-[var(--ink)]"
                            }`}
                          >
                            {meta ? `${meta.emoji} ${meta.label}` : m.mood} ({m.count})
                          </span>
                        );
                      })
                    )}
                  </div>
                </div>

                <div className="rounded-xl border border-[color-mix(in_oklab,var(--ink)_8%,transparent)] bg-[var(--paper)]/50 p-3">
                  <p className="text-[11px] font-semibold uppercase tracking-wider text-[var(--muted)]">Sintomas relatados</p>
                  <div className="mt-1.5 flex flex-wrap gap-1">
                    {data.behavioralSummary.topSymptoms.length === 0 ? (
                      <span className="text-xs text-[var(--muted)]">Nenhum</span>
                    ) : (
                      data.behavioralSummary.topSymptoms.slice(0, 4).map((s) => (
                        <span
                          key={s.symptom}
                          className="inline-flex items-center rounded-full border border-amber-200 bg-amber-50 px-2 py-0.5 text-[10px] font-semibold text-amber-900"
                        >
                          {s.symptom} ({s.count})
                        </span>
                      ))
                    )}
                  </div>
                </div>
              </div>
            )}
          </div>

          <div className="card space-y-3 p-5">
            <h2 className="font-heading text-2xl">Diário Alimentar & Recordatório 24h</h2>
            {data.foodLogs.length === 0 ? (
              <p className="py-6 text-center text-sm text-[var(--muted)]">Paciente ainda não registrou no diário.</p>
            ) : (
              <div className="divide-y divide-[color-mix(in_oklab,var(--ink)_7%,transparent)]">
                {data.foodLogs.map((l) => (
                  <div key={l.id} className="flex flex-wrap items-center justify-between gap-3 py-3 text-sm">
                    <div className="flex min-w-0 flex-1 items-start gap-3">
                      <FoodThumbnail src={l.imagePath} alt={l.name} category={l.category} size="sm" />
                      <div className="min-w-0 flex-1">
                        <p className="truncate font-medium text-[var(--ink)]">{l.name}</p>
                        <p className="text-xs text-[var(--muted)]">
                          {l.mealName} · {Math.round(l.grams)}g · [{l.source}] · {l.loggedAtLabel}
                        </p>
                        {(l.hungerBefore != null ||
                          l.satietyAfter != null ||
                          l.mood ||
                          l.adherence ||
                          l.symptoms.length > 0) && (
                          <div className="mt-1.5 flex flex-wrap gap-1">
                            {l.adherence && FOOD_LOG_ADHERENCE_META[l.adherence] && (
                              <span
                                className={`inline-flex items-center rounded-full border px-2 py-0.5 text-[10px] font-semibold ${FOOD_LOG_ADHERENCE_META[l.adherence].badgeClass}`}
                              >
                                {FOOD_LOG_ADHERENCE_META[l.adherence].label}
                              </span>
                            )}
                            {l.mood && FOOD_LOG_MOOD_META[l.mood] && (
                              <span
                                className={`inline-flex items-center gap-0.5 rounded-full border px-2 py-0.5 text-[10px] font-semibold ${FOOD_LOG_MOOD_META[l.mood].badgeClass}`}
                              >
                                {FOOD_LOG_MOOD_META[l.mood].emoji} {FOOD_LOG_MOOD_META[l.mood].label}
                              </span>
                            )}
                            {l.hungerBefore != null && (
                              <span className="inline-flex items-center rounded-full bg-[var(--paper)] px-2 py-0.5 text-[10px] font-medium text-[var(--muted)]">
                                Fome {l.hungerBefore}/5
                              </span>
                            )}
                            {l.satietyAfter != null && (
                              <span className="inline-flex items-center rounded-full bg-[var(--paper)] px-2 py-0.5 text-[10px] font-medium text-[var(--muted)]">
                                Saciedade {l.satietyAfter}/5
                              </span>
                            )}
                            {l.symptoms.map((sym) => (
                              <span
                                key={sym}
                                className="inline-flex items-center rounded-full border border-amber-200 bg-amber-50 px-2 py-0.5 text-[10px] font-medium text-amber-900"
                              >
                                {sym}
                              </span>
                            ))}
                          </div>
                        )}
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

          <RemindersManager
            initialReminders={data.reminders}
            timezone={patient.timezone}
            patientId={patient.id}
            title="Lembretes Push do Paciente (Água, Suplementos & Hábitos)"
            subtitle={`Configure lembretes recorrentes no fuso do paciente (${patient.timezone}).`}
          />
        </div>
      )}

      {/* TAB: CLÍNICO (Transcrição por Áudio, Anamnese, Metas e Notas) */}
      {tab === "clinico" && (
        <div className="space-y-5">
          <ConsultationAudioTranscriber
            patientId={patient.id}
            patientName={patient.name}
            appointments={data.appointments}
            existingAllergies={patient.profile?.allergies ?? null}
            existingRestrictions={patient.profile?.restrictions ?? null}
          />

          <PatientQuestionnaires responses={data.questionnaireResponses} />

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
                    <li key={g.id} className="space-y-2 rounded-xl border bg-white px-3.5 py-2.5">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="min-w-0 flex-1">
                          <p className="font-medium">
                            {g.icon ? `${g.icon} ` : ""}
                            {g.title}
                          </p>
                          <p className="text-xs text-[var(--muted)]">
                            {g.target ? `Alvo: ${g.target} · ` : ""}
                            {g.frequency === "weekly" ? "Semanal" : g.frequency === "custom" ? "Personalizada" : "Diária"} ·{" "}
                            {g.streak.last14DaysRate}% em 14d (recorde {g.streak.longestStreak}d)
                          </p>
                        </div>
                        <span
                          className={`inline-flex shrink-0 items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-bold tabular-nums ${
                            g.streak.currentStreak > 0
                              ? "border border-amber-200 bg-amber-50 text-amber-800"
                              : "bg-[var(--paper)] text-[var(--muted)]"
                          }`}
                        >
                          <Flame className="h-3 w-3" />
                          {g.streak.currentStreak}d
                        </span>
                      </div>
                      <div className="flex items-center gap-1" title="Últimos 7 dias">
                        {g.last7Days.map((day) => (
                          <span
                            key={day.ymd}
                            title={`${day.ymd}: ${day.completed ? "Concluído" : "Sem check-in"}`}
                            className={`h-2 flex-1 rounded-xs ${
                              day.completed ? "bg-[var(--brand)]" : "bg-[var(--paper)]"
                            }`}
                          />
                        ))}
                      </div>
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
                      <p className="mt-1 whitespace-pre-wrap text-sm text-[var(--ink)]">{n.body}</p>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* TAB: RECEITUÁRIO */}
      {tab === "receituario" && (
        <PatientPrescriptions
          patientId={patient.id}
          patientName={patient.name}
          staffName={data.staffName}
          appointments={data.appointments.map((a) => ({
            id: a.id,
            when: a.when,
            typeName: a.typeName,
          }))}
          vitrineItems={data.vitrineItems}
          initialPrescriptions={data.prescriptions}
          initialTemplates={data.prescriptionTemplates}
        />
      )}

      {/* TAB: EXAMES LABORATORIAIS */}
      {tab === "exames" && (
        <PatientLabExams
          patientId={patient.id}
          patientName={patient.name}
          patientSex={patient.profile?.biologicalSex || null}
          staffName={data.staffName}
          biomarkers={data.labBiomarkers}
          initialRecords={data.labExamRecords}
          initialOrders={data.labExamOrders}
        />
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
          <FormField label="Rótulo da variação (opcional)" hint="Ex.: Dia de Treino, Dia de Descanso, Fim de Semana.">
            <input className="input" name="variantLabel" placeholder="Ex.: Dia de Treino" maxLength={60} />
          </FormField>
          <FormField label="Dias da semana (opcional)" hint="Deixe desmarcado se valer para todos os dias.">
            <div className="flex flex-wrap gap-1.5">
              {WEEKDAY_OPTIONS.map((wd) => (
                <label
                  key={wd.value}
                  className="inline-flex cursor-pointer items-center gap-1.5 rounded-full border border-[color-mix(in_oklab,var(--ink)_12%,transparent)] bg-[var(--paper)]/70 px-3 py-1.5 text-xs font-semibold text-[var(--ink)] has-[:checked]:border-[var(--brand)] has-[:checked]:bg-[var(--brand)] has-[:checked]:text-white"
                >
                  <input type="checkbox" name="weekdays" value={wd.value} className="sr-only" />
                  <span>{wd.short}</span>
                </label>
              ))}
            </div>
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
          <BioimpedanceTools
            patientId={patient.id}
            patientContext={{
              heightCm: biaValues.heightCm,
              ageYears: patient.ageYears,
              biologicalSex: patient.profile?.biologicalSex,
            }}
            onExtracted={mergeExtractedBia}
          />

          <form action={saveMeasurement} onSubmit={() => setMeasureOpen(false)} className="space-y-4">
            <input type="hidden" name="patientId" value={patient.id} />
            <input type="hidden" name="source" value={biaValues.source || "MANUAL"} />
            <input type="hidden" name="deviceModel" value={biaValues.deviceModel || ""} />
            <input type="hidden" name="reportFilePath" value={biaValues.reportFilePath || ""} />
            <input type="hidden" name="reactanceOhm" value={numInputVal(biaValues.reactanceOhm)} />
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
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-[11px] font-bold uppercase tracking-wider text-[var(--muted)]">
                  Bioimpedância
                </p>
                {biaValues.weightKg && biaValues.heightCm ? (
                  <button
                    type="button"
                    onClick={estimateBiaFromForm}
                    className="btn btn-outline btn-sm !h-7 !text-[11px]"
                  >
                    {biaValues.resistanceOhm
                      ? `Recalcular BIA (${biaValues.resistanceOhm} Ω)`
                      : "Estimar bioimpedância"}
                  </button>
                ) : null}
              </div>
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
                <input
                  className="input"
                  name="resistanceOhm"
                  placeholder="Impedância (Ω)"
                  value={numInputVal(biaValues.resistanceOhm)}
                  onChange={(e) =>
                    setBiaValues((p) => ({ ...p, resistanceOhm: e.target.value ? Number(e.target.value) : null }))
                  }
                />
              </div>
              <input className="input" name="notes" placeholder="Observações clínicas da avaliação" />
              {liveBiaPreview?.indicators && liveBiaPreview.indicators.length > 0 && (
                <BiaCompositionPanel
                  composition={liveBiaPreview}
                  title="Prévia da composição corporal (estimativa)"
                  compact
                />
              )}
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
        <form
          action={saveGoal}
          onSubmit={() => {
            setGoalOpen(false);
            setGoalIconInput("");
          }}
          className="space-y-4"
        >
          <input type="hidden" name="patientId" value={patient.id} />
          <FormField label="Meta" required>
            <input className="input" name="title" placeholder="Ex.: Beber 2,5L de água por dia" required />
          </FormField>
          <FormField label="Alvo" hint="Opcional">
            <input className="input" name="target" placeholder="Ex.: 7 dias seguidos" />
          </FormField>
          <div className="grid grid-cols-2 gap-3">
            <FormField label="Frequência">
              <select className="input" name="frequency" defaultValue="daily">
                {GOAL_FREQUENCY_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </FormField>
            <FormField label="Ícone" hint="Opcional">
              <input
                className="input"
                name="icon"
                maxLength={16}
                placeholder="💧"
                value={goalIconInput}
                onChange={(e) => setGoalIconInput(e.target.value)}
              />
            </FormField>
          </div>
          <div className="flex flex-wrap gap-1.5">
            {GOAL_ICON_PRESETS.map((emoji) => (
              <button
                key={emoji}
                type="button"
                onClick={() => setGoalIconInput(emoji)}
                className={`inline-flex h-8 w-8 items-center justify-center rounded-lg border text-sm transition ${
                  goalIconInput === emoji
                    ? "border-[var(--brand)] bg-[color-mix(in_oklab,var(--brand)_12%,white)]"
                    : "border-[color-mix(in_oklab,var(--ink)_10%,transparent)] bg-[var(--paper)]/60 hover:bg-[var(--paper)]"
                }`}
              >
                {emoji}
              </button>
            ))}
          </div>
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

      {/* MODAL: Configurar Variação & Dias da Semana */}
      <ResponsiveDialog
        open={Boolean(variantTarget)}
        onClose={() => !planBusyId && setVariantTarget(null)}
        size="md"
        title="Configurar variação e dias da semana"
        description={
          variantTarget
            ? `Defina o rótulo de rotina e os dias em que "${variantTarget.title}" entra automaticamente no app.`
            : undefined
        }
        footer={
          <>
            <button
              type="button"
              className="btn btn-ghost btn-sm"
              disabled={Boolean(planBusyId)}
              onClick={() => setVariantTarget(null)}
            >
              Cancelar
            </button>
            <button
              type="button"
              className="btn btn-primary btn-sm"
              disabled={Boolean(planBusyId)}
              onClick={handleSaveVariantConfig}
            >
              Salvar configuração
            </button>
          </>
        }
      >
        <div className="space-y-4">
          <FormField label="Rótulo da variação" hint="Aparece nas abas do paciente e na lista de compras ponderada.">
            <input
              className="input"
              value={variantLabelInput}
              onChange={(e) => setVariantLabelInput(e.target.value)}
              placeholder="Ex.: Dia de Treino"
              maxLength={60}
            />
            <div className="mt-2 flex flex-wrap gap-1.5">
              {VARIANT_LABEL_PRESETS.map((preset) => (
                <button
                  key={preset}
                  type="button"
                  onClick={() => setVariantLabelInput(preset)}
                  className="rounded-full bg-[var(--paper)] px-2.5 py-1 text-[11px] font-semibold text-[var(--muted)] hover:text-[var(--ink)]"
                >
                  {preset}
                </button>
              ))}
            </div>
          </FormField>
          <FormField label="Dias da semana" hint="Deixe vazio para aplicar em todos os dias sem variação específica.">
            <div className="flex flex-wrap gap-1.5">
              {WEEKDAY_OPTIONS.map((wd) => {
                const selected = variantWeekdaysInput.includes(wd.value);
                return (
                  <button
                    key={wd.value}
                    type="button"
                    onClick={() => setVariantWeekdaysInput((prev) => toggleWeekdayInList(prev, wd.value))}
                    className={`rounded-full border px-3 py-1.5 text-xs font-semibold transition ${
                      selected
                        ? "border-[var(--brand)] bg-[var(--brand)] text-white"
                        : "border-[color-mix(in_oklab,var(--ink)_12%,transparent)] bg-[var(--paper)]/70 text-[var(--ink)]"
                    }`}
                  >
                    {wd.short}
                  </button>
                );
              })}
            </div>
            <div className="mt-2 flex flex-wrap gap-1.5 text-[11px]">
              <button
                type="button"
                onClick={() => setVariantWeekdaysInput([1, 2, 3, 4, 5])}
                className="text-[var(--brand)] hover:underline"
              >
                Seg a Sex
              </button>
              <span>·</span>
              <button
                type="button"
                onClick={() => setVariantWeekdaysInput([0, 6])}
                className="text-[var(--brand)] hover:underline"
              >
                Sáb e Dom
              </button>
              <span>·</span>
              <button
                type="button"
                onClick={() => setVariantWeekdaysInput([])}
                className="text-[var(--muted)] hover:underline"
              >
                Limpar (todos)
              </button>
            </div>
          </FormField>
          <FormField label="Ordem de exibição" hint="Menor número aparece primeiro nas abas e vence empates.">
            <input
              type="number"
              min={0}
              max={99}
              className="input w-28"
              value={variantOrderInput}
              onChange={(e) => setVariantOrderInput(Number(e.target.value) || 0)}
            />
          </FormField>
        </div>
      </ResponsiveDialog>

      {/* MODAL: Clonar como Variação */}
      <ResponsiveDialog
        open={Boolean(cloneTarget)}
        onClose={() => !planBusyId && setCloneTarget(null)}
        size="md"
        title="Clonar plano como nova variação"
        description={
          cloneTarget
            ? `Duplica todas as refeições, itens, substituições e metas de "${cloneTarget.title}" com os dias complementares.`
            : undefined
        }
        footer={
          <>
            <button
              type="button"
              className="btn btn-ghost btn-sm"
              disabled={Boolean(planBusyId)}
              onClick={() => setCloneTarget(null)}
            >
              Cancelar
            </button>
            <button
              type="button"
              className="btn btn-primary btn-sm"
              disabled={Boolean(planBusyId)}
              onClick={handleCloneAsVariant}
            >
              <Layers className="h-3.5 w-3.5" />
              {planBusyId ? "Clonando…" : "Criar variação"}
            </button>
          </>
        }
      >
        <div className="space-y-4">
          <FormField label="Rótulo da nova variação">
            <input
              className="input"
              value={cloneLabelInput}
              onChange={(e) => setCloneLabelInput(e.target.value)}
              placeholder="Ex.: Dia de Descanso"
              maxLength={60}
            />
            <div className="mt-2 flex flex-wrap gap-1.5">
              {VARIANT_LABEL_PRESETS.map((preset) => (
                <button
                  key={preset}
                  type="button"
                  onClick={() => setCloneLabelInput(preset)}
                  className="rounded-full bg-[var(--paper)] px-2.5 py-1 text-[11px] font-semibold text-[var(--muted)] hover:text-[var(--ink)]"
                >
                  {preset}
                </button>
              ))}
            </div>
          </FormField>
          <FormField label="Título do novo plano">
            <input
              className="input"
              value={cloneTitleInput}
              onChange={(e) => setCloneTitleInput(e.target.value)}
              maxLength={140}
            />
          </FormField>
          <FormField label="Dias da semana da nova variação">
            <div className="flex flex-wrap gap-1.5">
              {WEEKDAY_OPTIONS.map((wd) => {
                const selected = cloneWeekdaysInput.includes(wd.value);
                return (
                  <button
                    key={wd.value}
                    type="button"
                    onClick={() => setCloneWeekdaysInput((prev) => toggleWeekdayInList(prev, wd.value))}
                    className={`rounded-full border px-3 py-1.5 text-xs font-semibold transition ${
                      selected
                        ? "border-[var(--brand)] bg-[var(--brand)] text-white"
                        : "border-[color-mix(in_oklab,var(--ink)_12%,transparent)] bg-[var(--paper)]/70 text-[var(--ink)]"
                    }`}
                  >
                    {wd.short}
                  </button>
                );
              })}
            </div>
          </FormField>
          <label className="flex cursor-pointer items-center gap-2 text-xs font-medium text-[var(--ink)]">
            <input
              type="checkbox"
              checked={cloneActivateInput}
              onChange={(e) => setCloneActivateInput(e.target.checked)}
              className="h-4 w-4 rounded accent-[var(--brand)]"
            />
            <span>Já ativar no aplicativo junto com os planos ativos atuais</span>
          </label>
        </div>
      </ResponsiveDialog>

      {/* MODAL: Renomear Plano */}
      <ResponsiveDialog
        open={Boolean(renameTarget)}
        onClose={() => setRenameTarget(null)}
        size="sm"
        title="Renomear plano alimentar"
        description={renameTarget ? `Altere o título exibido para "${renameTarget.title}".` : undefined}
        footer={
          <>
            <button type="button" className="btn btn-ghost btn-sm" onClick={() => setRenameTarget(null)}>
              Cancelar
            </button>
            <button
              type="button"
              className="btn btn-primary btn-sm"
              disabled={!renameValue.trim() || Boolean(planBusyId)}
              onClick={handleRenamePlan}
            >
              Salvar título
            </button>
          </>
        }
      >
        <FormField label="Novo título" required>
          <input
            className="input"
            value={renameValue}
            onChange={(e) => setRenameValue(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                void handleRenamePlan();
              }
            }}
            autoFocus
          />
        </FormField>
      </ResponsiveDialog>

      {/* MODAL: Confirmar Exclusão de Plano */}
      <ResponsiveDialog
        open={Boolean(deleteTarget)}
        onClose={() => !planBusyId && setDeleteTarget(null)}
        size="sm"
        title="Excluir plano alimentar?"
        description={
          deleteTarget?.isActive
            ? `Atenção: "${deleteTarget.title}" é o plano ATIVO deste paciente. Ao excluir, o paciente ficará sem plano ativo no aplicativo.`
            : deleteTarget
              ? `Tem certeza que deseja excluir "${deleteTarget.title}"? Esta ação não pode ser desfeita.`
              : undefined
        }
        footer={
          <>
            <button
              type="button"
              className="btn btn-ghost btn-sm"
              disabled={Boolean(planBusyId)}
              onClick={() => setDeleteTarget(null)}
            >
              Cancelar
            </button>
            <button
              type="button"
              className="btn btn-danger btn-sm"
              disabled={Boolean(planBusyId)}
              onClick={handleDeletePlan}
            >
              <Trash2 className="h-3.5 w-3.5" />
              {planBusyId ? "Excluindo…" : "Excluir definitivamente"}
            </button>
          </>
        }
      >
        <p className="text-xs leading-relaxed text-[var(--muted)]">
          Todas as refeições, alimentos, substituições e receitas deste plano serão removidos permanentemente.
        </p>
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
