import { z } from "zod";

export const FOOD_LOG_MOOD_VALUES = [
  "CALM",
  "HAPPY",
  "ANXIOUS",
  "STRESSED",
  "TIRED",
  "RUSHED",
] as const;

export type FoodLogMoodKey = (typeof FOOD_LOG_MOOD_VALUES)[number];

export const FOOD_LOG_MOOD_META: Record<
  FoodLogMoodKey,
  { label: string; emoji: string; badgeClass: string }
> = {
  CALM: { label: "Tranquilo", emoji: "😌", badgeClass: "bg-emerald-50 text-emerald-800 border-emerald-200" },
  HAPPY: { label: "Feliz", emoji: "😊", badgeClass: "bg-lime-50 text-lime-800 border-lime-200" },
  ANXIOUS: { label: "Ansioso", emoji: "😰", badgeClass: "bg-amber-50 text-amber-800 border-amber-200" },
  STRESSED: { label: "Estressado", emoji: "😣", badgeClass: "bg-rose-50 text-rose-800 border-rose-200" },
  TIRED: { label: "Cansado", emoji: "😴", badgeClass: "bg-slate-100 text-slate-700 border-slate-200" },
  RUSHED: { label: "Com pressa", emoji: "⚡", badgeClass: "bg-orange-50 text-orange-800 border-orange-200" },
};

export const FOOD_LOG_ADHERENCE_VALUES = ["ON_PLAN", "PARTIAL", "OFF_PLAN"] as const;
export type FoodLogAdherenceKey = (typeof FOOD_LOG_ADHERENCE_VALUES)[number];

export const FOOD_LOG_ADHERENCE_META: Record<
  FoodLogAdherenceKey,
  { label: string; short: string; badgeClass: string }
> = {
  ON_PLAN: { label: "No plano", short: "No plano", badgeClass: "bg-emerald-50 text-emerald-800 border-emerald-200" },
  PARTIAL: { label: "Parcial", short: "Parcial", badgeClass: "bg-amber-50 text-amber-800 border-amber-200" },
  OFF_PLAN: { label: "Fora do plano", short: "Fora", badgeClass: "bg-rose-50 text-rose-800 border-rose-200" },
};

export const COMMON_DIARY_SYMPTOMS = [
  "Inchaço",
  "Refluxo",
  "Dor abdominal",
  "Sonolência",
  "Gases",
  "Náusea",
  "Azia",
  "Boa digestão",
] as const;

export const HUNGER_LEVEL_LABELS: Record<number, string> = {
  1: "Sem fome",
  2: "Fome leve",
  3: "Fome moderada",
  4: "Muita fome",
  5: "Fome extrema",
};

export const SATIETY_LEVEL_LABELS: Record<number, string> = {
  1: "Ainda com fome",
  2: "Levemente satisfeito",
  3: "Satisfeito",
  4: "Muito satisfeito",
  5: "Empanturrado",
};

export const GOAL_FREQUENCY_OPTIONS = [
  { value: "daily", label: "Diária" },
  { value: "weekly", label: "Semanal" },
  { value: "custom", label: "Personalizada" },
] as const;

export const GOAL_ICON_PRESETS = ["💧", "🥗", "🏋️", "😴", "💊", "🚶", "🍎", "🎯"] as const;

export const PATIENT_REMINDER_KIND_VALUES = [
  "HYDRATION",
  "SUPPLEMENT",
  "MEAL",
  "HABIT",
] as const;

export type PatientReminderKindKey = (typeof PATIENT_REMINDER_KIND_VALUES)[number];

export const REMINDER_KIND_META: Record<
  PatientReminderKindKey,
  { label: string; emoji: string; badgeClass: string; defaultTitle: string; defaultUrl: string }
> = {
  HYDRATION: {
    label: "Hidratação",
    emoji: "💧",
    badgeClass: "bg-sky-50 text-sky-800 border-sky-200",
    defaultTitle: "Hora de beber água",
    defaultUrl: "/conta/diario",
  },
  SUPPLEMENT: {
    label: "Suplemento",
    emoji: "💊",
    badgeClass: "bg-violet-50 text-violet-800 border-violet-200",
    defaultTitle: "Lembrete de suplemento",
    defaultUrl: "/conta/prescricoes",
  },
  MEAL: {
    label: "Refeição",
    emoji: "🍽️",
    badgeClass: "bg-emerald-50 text-emerald-800 border-emerald-200",
    defaultTitle: "Hora da refeição",
    defaultUrl: "/conta/diario",
  },
  HABIT: {
    label: "Hábito / Meta",
    emoji: "🎯",
    badgeClass: "bg-amber-50 text-amber-800 border-amber-200",
    defaultTitle: "Check-in de hábitos",
    defaultUrl: "/conta",
  },
};

export interface ReminderPreset {
  id: string;
  title: string;
  description: string;
  kind: PatientReminderKindKey;
  label: string;
  times: string[];
  intervalMin: number | null;
  windowStart: string | null;
  windowEnd: string | null;
  quietStart: string | null;
  quietEnd: string | null;
}

export const REMINDER_PRESETS: ReminderPreset[] = [
  {
    id: "water-2h",
    title: "Água a cada 2h",
    description: "08:00 às 20:00 · silêncio 22:00–07:00",
    kind: "HYDRATION",
    label: "Beber 1 copo de água (250 ml)",
    times: [],
    intervalMin: 120,
    windowStart: "08:00",
    windowEnd: "20:00",
    quietStart: "22:00",
    quietEnd: "07:00",
  },
  {
    id: "supplements-morning",
    title: "Suplementos da manhã",
    description: "Todos os dias às 08:00",
    kind: "SUPPLEMENT",
    label: "Tomar suplementos da manhã",
    times: ["08:00"],
    intervalMin: null,
    windowStart: null,
    windowEnd: null,
    quietStart: "22:00",
    quietEnd: "07:00",
  },
  {
    id: "supplements-night",
    title: "Suplementos da noite",
    description: "Todos os dias às 21:00",
    kind: "SUPPLEMENT",
    label: "Tomar suplementos da noite",
    times: ["21:00"],
    intervalMin: null,
    windowStart: null,
    windowEnd: null,
    quietStart: "22:30",
    quietEnd: "07:00",
  },
  {
    id: "meal-lunch",
    title: "Registrar almoço",
    description: "Todos os dias às 13:00",
    kind: "MEAL",
    label: "Registrar almoço no diário alimentar",
    times: ["13:00"],
    intervalMin: null,
    windowStart: null,
    windowEnd: null,
    quietStart: "22:00",
    quietEnd: "07:00",
  },
  {
    id: "habit-evening",
    title: "Check-in de metas",
    description: "Todos os dias às 20:00",
    kind: "HABIT",
    label: "Marcar check-in das metas de hoje",
    times: ["20:00"],
    intervalMin: null,
    windowStart: null,
    windowEnd: null,
    quietStart: "22:00",
    quietEnd: "07:00",
  },
];

export const HHMM_REGEX = /^([01]\d|2[0-3]):([0-5]\d)$/;
export const YMD_REGEX = /^\d{4}-\d{2}-\d{2}$/;

export function normalizeSymptoms(symptoms?: string[] | null): string[] {
  if (!symptoms) return [];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const raw of symptoms) {
    const clean = raw.trim();
    if (!clean) continue;
    const key = clean.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(clean);
  }
  return out;
}

export function normalizeReminderTimes(times?: string[] | null): string[] {
  if (!times) return [];
  const unique = new Set<string>();
  for (const t of times) {
    const clean = t.trim();
    if (HHMM_REGEX.test(clean)) unique.add(clean);
  }
  return [...unique].sort();
}

export const BehavioralDiaryFieldsSchema = z.object({
  hungerBefore: z.number().int().min(1).max(5).optional().nullable(),
  satietyAfter: z.number().int().min(1).max(5).optional().nullable(),
  mood: z.enum(FOOD_LOG_MOOD_VALUES).optional().nullable(),
  symptoms: z.array(z.string().trim().min(1).max(40)).max(12).optional(),
  adherence: z.enum(FOOD_LOG_ADHERENCE_VALUES).optional().nullable(),
});

export const HabitCheckInSchema = z.object({
  goalId: z.string().min(1),
  date: z.string().regex(YMD_REGEX, "Data deve estar no formato YYYY-MM-DD").optional(),
  completed: z.boolean().optional(),
  value: z.number().finite().min(0).max(100_000).optional().nullable(),
  note: z.string().trim().max(240).optional().nullable(),
});

const OptionalHhmmSchema = z
  .string()
  .trim()
  .regex(HHMM_REGEX, "Horário deve estar no formato HH:mm")
  .optional()
  .nullable()
  .or(z.literal("").transform(() => null));

export const CreateReminderSchema = z
  .object({
    patientId: z.string().min(1).optional(),
    kind: z.enum(PATIENT_REMINDER_KIND_VALUES),
    label: z.string().trim().min(1, "Informe uma descrição").max(80, "Descrição muito longa"),
    times: z
      .array(z.string().trim().regex(HHMM_REGEX, "Horário inválido (use HH:mm)"))
      .max(12)
      .optional()
      .default([]),
    intervalMin: z.number().int().min(15).max(720).optional().nullable(),
    windowStart: OptionalHhmmSchema,
    windowEnd: OptionalHhmmSchema,
    quietStart: OptionalHhmmSchema,
    quietEnd: OptionalHhmmSchema,
    active: z.boolean().optional().default(true),
  })
  .refine(
    (data) => (data.times && data.times.length > 0) || (data.intervalMin != null && data.intervalMin >= 15),
    {
      message: "Defina pelo menos um horário fixo (HH:mm) ou um intervalo em minutos.",
      path: ["times"],
    },
  );

export const UpdateReminderSchema = z.object({
  kind: z.enum(PATIENT_REMINDER_KIND_VALUES).optional(),
  label: z.string().trim().min(1).max(80).optional(),
  times: z
    .array(z.string().trim().regex(HHMM_REGEX, "Horário inválido (use HH:mm)"))
    .max(12)
    .optional(),
  intervalMin: z.number().int().min(15).max(720).optional().nullable(),
  windowStart: OptionalHhmmSchema,
  windowEnd: OptionalHhmmSchema,
  quietStart: OptionalHhmmSchema,
  quietEnd: OptionalHhmmSchema,
  active: z.boolean().optional(),
});
