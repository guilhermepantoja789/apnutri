import { stripPii } from "@apnutri/ai";
import type {
  AnamnesisContextItem,
  BodyCompositionContext,
  ClinicalGoalContext,
  PatientClinicalContext,
} from "@apnutri/ai";

export interface AiContextIncludeFlags {
  profile: boolean;
  anamnesis: boolean;
  bodyComposition: boolean;
  goals: boolean;
  clinicalNotes: boolean;
  labSummary: boolean;
}

export const DEFAULT_AI_CONTEXT_INCLUDE: AiContextIncludeFlags = {
  profile: true,
  anamnesis: true,
  bodyComposition: true,
  goals: true,
  clinicalNotes: false,
  labSummary: true,
};

/**
 * Explicit Prisma `select` for loading only clinical fields needed by the AI draft flow.
 * Excludes name, email, phone, emergency contacts, withings tokens, and adminNotes at the DB boundary.
 */
export const PATIENT_AI_CONTEXT_SELECT = {
  dateOfBirth: true,
  profile: {
    select: {
      biologicalSex: true,
      activityLevel: true,
      occupation: true,
      allergies: true,
      restrictions: true,
    },
  },
  anamnesis: {
    orderBy: { submittedAt: "desc" as const },
    take: 1,
    select: {
      submittedAt: true,
      answers: true,
      form: { select: { questions: true } },
    },
  },
  measurements: {
    orderBy: { recordedAt: "desc" as const },
    take: 2,
    select: {
      recordedAt: true,
      source: true,
      deviceModel: true,
      weightKg: true,
      heightCm: true,
      bmi: true,
      waistCm: true,
      hipCm: true,
      whr: true,
      whtr: true,
      bodyFatPct: true,
      fatMassKg: true,
      leanMassKg: true,
      skeletalMuscleKg: true,
      totalBodyWaterL: true,
      visceralFatLevel: true,
      boneMassKg: true,
      bmrDeviceKcal: true,
      phaseAngleDeg: true,
    },
  },
  goals: {
    where: { status: "active" },
    orderBy: { createdAt: "desc" as const },
    take: 8,
    select: {
      title: true,
      target: true,
      status: true,
    },
  },
  notes: {
    orderBy: { createdAt: "desc" as const },
    take: 3,
    select: {
      body: true,
      private: true,
      createdAt: true,
    },
  },
} as const;

export type AiContextSourceKey =
  | "perfil"
  | "alergias_restricoes"
  | "anamnese"
  | "bioimpedancia"
  | "objetivos"
  | "notas_clinicas"
  | "exames"
  | "observacoes_plano";

export interface RawPatientForAiContext {
  dateOfBirth: Date | null;
  profile: {
    biologicalSex: "MALE" | "FEMALE" | null;
    activityLevel: string | null;
    occupation: string | null;
    allergies: string | null;
    restrictions: string | null;
    adminNotes?: string | null;
  } | null;
  anamnesis: Array<{
    submittedAt: Date;
    answers: unknown;
    form?: { questions: unknown } | null;
  }>;
  measurements: Array<{
    recordedAt: Date;
    source?: string | null;
    deviceModel?: string | null;
    weightKg: number | null;
    heightCm: number | null;
    bmi: number | null;
    waistCm: number | null;
    hipCm: number | null;
    whr: number | null;
    whtr: number | null;
    bodyFatPct: number | null;
    fatMassKg: number | null;
    leanMassKg: number | null;
    skeletalMuscleKg: number | null;
    totalBodyWaterL: number | null;
    visceralFatLevel: number | null;
    boneMassKg: number | null;
    bmrDeviceKcal: number | null;
    phaseAngleDeg: number | null;
  }>;
  goals: Array<{
    title: string;
    target: string | null;
    status: string;
  }>;
  notes: Array<{
    body: string;
    private: boolean;
    createdAt: Date;
  }>;
}

export interface AvailableAiContextSnapshot {
  hasPatient: boolean;
  allergies: string | null;
  restrictions: string | null;
  profileSummary: PatientClinicalContext | null;
  anamnesis: {
    available: boolean;
    submittedAt: string | null;
    items: AnamnesisContextItem[];
  };
  bodyComposition: {
    available: boolean;
    recordedAt: string | null;
    source: string | null;
    deviceModel: string | null;
    data: BodyCompositionContext | null;
  };
  goals: {
    available: boolean;
    count: number;
    items: ClinicalGoalContext[];
  };
  clinicalNotes: {
    available: boolean;
    count: number;
    items: Array<{ createdAt: string; body: string }>;
  };
}

function cleanText(raw: string | null | undefined, maxLen: number): string | null {
  if (!raw) return null;
  const cleaned = stripPii(String(raw)).replace(/\s+/g, " ").trim();
  if (!cleaned) return null;
  return cleaned.slice(0, maxLen);
}

function round1(val: number | null | undefined): number | null {
  if (val == null || !Number.isFinite(val)) return null;
  return Math.round(val * 10) / 10;
}

export function computeAgeYears(dateOfBirth: Date | null | undefined, now = new Date()): number | null {
  if (!dateOfBirth || Number.isNaN(dateOfBirth.getTime())) return null;
  let age = now.getUTCFullYear() - dateOfBirth.getUTCFullYear();
  const monthDiff = now.getUTCMonth() - dateOfBirth.getUTCMonth();
  if (monthDiff < 0 || (monthDiff === 0 && now.getUTCDate() < dateOfBirth.getUTCDate())) {
    age--;
  }
  if (age < 0 || age > 120) return null;
  return age;
}

function resolveAnamnesisItems(
  entry: RawPatientForAiContext["anamnesis"][number] | undefined,
): AnamnesisContextItem[] {
  if (!entry || !entry.answers || typeof entry.answers !== "object" || Array.isArray(entry.answers)) {
    return [];
  }
  const answersMap = entry.answers as Record<string, unknown>;
  const labelById = new Map<string, string>();
  if (Array.isArray(entry.form?.questions)) {
    for (const q of entry.form.questions) {
      if (q && typeof q === "object" && "id" in q && typeof (q as { id: unknown }).id === "string") {
        const id = (q as { id: string }).id;
        const label =
          "label" in q && typeof (q as { label: unknown }).label === "string"
            ? (q as { label: string }).label
            : id;
        labelById.set(id, label);
      }
    }
  }

  let remaining = 1200;
  const items: AnamnesisContextItem[] = [];
  for (const [key, rawVal] of Object.entries(answersMap)) {
    if (remaining <= 0) break;
    if (rawVal == null) continue;
    const valStr = Array.isArray(rawVal) ? rawVal.join(", ") : String(rawVal);
    const answer = cleanText(valStr, Math.min(300, remaining));
    if (!answer) continue;
    const question = cleanText(labelById.get(key) || key, 140) || key;
    items.push({ question, answer });
    remaining -= answer.length;
  }
  return items;
}

function buildBodyComposition(
  measurements: RawPatientForAiContext["measurements"],
): BodyCompositionContext | null {
  const latest = measurements[0];
  if (!latest) return null;
  const prev = measurements[1] || null;

  const delta = (curr: number | null, old: number | null | undefined): number | null => {
    if (curr == null || old == null || !Number.isFinite(curr) || !Number.isFinite(old)) return null;
    return round1(curr - old);
  };

  const data: BodyCompositionContext = {
    recordedAt: latest.recordedAt.toISOString().slice(0, 10),
    weightKg: round1(latest.weightKg),
    heightCm: round1(latest.heightCm),
    bmi: round1(latest.bmi),
    waistCm: round1(latest.waistCm),
    hipCm: round1(latest.hipCm),
    whr: round1(latest.whr),
    whtr: round1(latest.whtr),
    bodyFatPct: round1(latest.bodyFatPct),
    fatMassKg: round1(latest.fatMassKg),
    leanMassKg: round1(latest.leanMassKg),
    skeletalMuscleKg: round1(latest.skeletalMuscleKg),
    totalBodyWaterL: round1(latest.totalBodyWaterL),
    visceralFatLevel: round1(latest.visceralFatLevel),
    boneMassKg: round1(latest.boneMassKg),
    bmrDeviceKcal: latest.bmrDeviceKcal != null ? Math.round(latest.bmrDeviceKcal) : null,
    phaseAngleDeg: round1(latest.phaseAngleDeg),
    deltaWeightKg: prev ? delta(latest.weightKg, prev.weightKg) : null,
    deltaBodyFatPct: prev ? delta(latest.bodyFatPct, prev.bodyFatPct) : null,
    deltaLeanMassKg: prev ? delta(latest.leanMassKg, prev.leanMassKg) : null,
  };

  const hasAnyNumeric = Object.entries(data).some(([k, v]) => k !== "recordedAt" && v != null);
  return hasAnyNumeric ? data : null;
}

export function buildAvailableAiContext(
  patient: RawPatientForAiContext | null | undefined,
  now = new Date(),
): AvailableAiContextSnapshot {
  if (!patient) {
    return {
      hasPatient: false,
      allergies: null,
      restrictions: null,
      profileSummary: null,
      anamnesis: { available: false, submittedAt: null, items: [] },
      bodyComposition: { available: false, recordedAt: null, source: null, deviceModel: null, data: null },
      goals: { available: false, count: 0, items: [] },
      clinicalNotes: { available: false, count: 0, items: [] },
    };
  }

  const ageYears = computeAgeYears(patient.dateOfBirth, now);
  const allergies = cleanText(patient.profile?.allergies, 300);
  const restrictions = cleanText(patient.profile?.restrictions, 300);

  // Never include adminNotes, name, email, phone, CPF or exact birth date.
  const profileSummary: PatientClinicalContext = {
    ageYears,
    biologicalSex: patient.profile?.biologicalSex ?? null,
    activityLevel: cleanText(patient.profile?.activityLevel, 60),
    occupation: cleanText(patient.profile?.occupation, 80),
  };
  const hasProfile =
    profileSummary.ageYears != null ||
    profileSummary.biologicalSex != null ||
    Boolean(profileSummary.activityLevel) ||
    Boolean(profileSummary.occupation);

  const latestAnamnesis = patient.anamnesis[0];
  const anamnesisItems = resolveAnamnesisItems(latestAnamnesis);

  const bodyData = buildBodyComposition(patient.measurements);
  const latestMeasurement = patient.measurements[0];

  const activeGoals = patient.goals
    .filter((g) => g.status === "active")
    .slice(0, 8)
    .map((g): ClinicalGoalContext | null => {
      const title = cleanText(g.title, 120);
      if (!title) return null;
      return { title, target: cleanText(g.target, 100) };
    })
    .filter((x): x is ClinicalGoalContext => x !== null);

  let remainingNotes = 600;
  const noteItems: Array<{ createdAt: string; body: string }> = [];
  for (const n of patient.notes.slice(0, 3)) {
    if (remainingNotes <= 0) break;
    const body = cleanText(n.body, Math.min(300, remainingNotes));
    if (!body) continue;
    noteItems.push({ createdAt: n.createdAt.toISOString().slice(0, 10), body });
    remainingNotes -= body.length;
  }

  return {
    hasPatient: true,
    allergies,
    restrictions,
    profileSummary: hasProfile ? profileSummary : null,
    anamnesis: {
      available: anamnesisItems.length > 0,
      submittedAt: latestAnamnesis ? latestAnamnesis.submittedAt.toISOString().slice(0, 10) : null,
      items: anamnesisItems,
    },
    bodyComposition: {
      available: Boolean(bodyData),
      recordedAt: bodyData?.recordedAt ?? null,
      source: latestMeasurement?.source ?? null,
      deviceModel: cleanText(latestMeasurement?.deviceModel, 60),
      data: bodyData,
    },
    goals: {
      available: activeGoals.length > 0,
      count: activeGoals.length,
      items: activeGoals,
    },
    clinicalNotes: {
      available: noteItems.length > 0,
      count: noteItems.length,
      items: noteItems,
    },
  };
}

export function resolveSelectedAiContext(
  snapshot: AvailableAiContextSnapshot,
  opts: {
    include?: Partial<AiContextIncludeFlags>;
    clinicalNotes?: string | null;
    labSummary?: string | null;
  },
) {
  const flags: AiContextIncludeFlags = {
    ...DEFAULT_AI_CONTEXT_INCLUDE,
    ...(opts.include || {}),
  };

  const sourcesUsed: AiContextSourceKey[] = [];
  if (snapshot.allergies || snapshot.restrictions) {
    sourcesUsed.push("alergias_restricoes");
  }

  const patientContext = flags.profile && snapshot.profileSummary ? snapshot.profileSummary : null;
  if (patientContext) sourcesUsed.push("perfil");

  const anamnesisSummary = flags.anamnesis && snapshot.anamnesis.available ? snapshot.anamnesis.items : null;
  if (anamnesisSummary) sourcesUsed.push("anamnese");

  const bodyComposition =
    flags.bodyComposition && snapshot.bodyComposition.available ? snapshot.bodyComposition.data : null;
  if (bodyComposition) sourcesUsed.push("bioimpedancia");

  const goals = flags.goals && snapshot.goals.available ? snapshot.goals.items : null;
  if (goals) sourcesUsed.push("objetivos");

  const recentClinicalNotes =
    flags.clinicalNotes && snapshot.clinicalNotes.available
      ? snapshot.clinicalNotes.items.map((n) => n.body)
      : null;
  if (recentClinicalNotes) sourcesUsed.push("notas_clinicas");

  const labSummary = flags.labSummary ? cleanText(opts.labSummary, 600) : null;
  if (labSummary) sourcesUsed.push("exames");

  const clinicalNotes = cleanText(opts.clinicalNotes, 600);
  if (clinicalNotes) sourcesUsed.push("observacoes_plano");

  return {
    allergies: snapshot.allergies,
    restrictions: snapshot.restrictions,
    patientContext,
    anamnesisSummary,
    bodyComposition,
    goals,
    recentClinicalNotes,
    labSummary,
    clinicalNotes,
    sourcesUsed,
  };
}

function normalizeToken(s: string): string {
  return s
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .toLowerCase()
    .trim();
}

function parseAllergyTerms(allergies?: string | null): string[] {
  if (!allergies) return [];
  return allergies
    .split(/[,;\n/|]+/)
    .map(normalizeToken)
    .filter((t) => t.length >= 3 && t !== "nenhuma" && t !== "nao" && t !== "sem");
}

/**
 * Selects a diverse catalog distributed across substitutionGroupId/category buckets
 * so high-priority foods from A-C do not starve other food groups alphabetically.
 */
export function selectBalancedCandidateFoods<
  T extends {
    id: string;
    name: string;
    category: string;
    priority: number;
    substitutionGroupId?: string | null;
  },
>(foods: T[], opts: { limit?: number; allergies?: string | null } = {}): T[] {
  const limit = opts.limit ?? 110;
  const terms = parseAllergyTerms(opts.allergies);
  const safe = foods.filter((f) => {
    if (terms.length === 0) return true;
    const hay = normalizeToken(`${f.name} ${f.category || ""}`);
    return !terms.some((t) => hay.includes(t));
  });

  const buckets = new Map<string, T[]>();
  for (const food of safe) {
    const key = food.substitutionGroupId || normalizeToken(food.category || "outros") || "outros";
    let list = buckets.get(key);
    if (!list) {
      list = [];
      buckets.set(key, list);
    }
    list.push(food);
  }

  for (const list of buckets.values()) {
    list.sort((a, b) => b.priority - a.priority || a.name.localeCompare(b.name, "pt-BR"));
  }

  const orderedBuckets = [...buckets.values()].sort(
    (a, b) => (b[0]?.priority ?? 0) - (a[0]?.priority ?? 0) || b.length - a.length,
  );

  const selected: T[] = [];
  let round = 0;
  while (selected.length < limit) {
    let addedInRound = false;
    for (const list of orderedBuckets) {
      if (selected.length >= limit) break;
      const candidate = list[round];
      if (candidate) {
        selected.push(candidate);
        addedInRound = true;
      }
    }
    if (!addedInRound) break;
    round++;
  }

  return selected;
}
