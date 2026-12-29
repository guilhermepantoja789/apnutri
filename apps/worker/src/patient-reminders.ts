import { PatientReminderKind, shouldTriggerReminder } from "@apnutri/db";

export interface PatientReminderDispatchRecord {
  id: string;
  patientId: string;
  kind: PatientReminderKind;
  label: string;
  times: string[];
  intervalMin: number | null;
  windowStart: string | null;
  windowEnd: string | null;
  quietStart: string | null;
  quietEnd: string | null;
  active: boolean;
  lastSentAt: Date | null;
  patient: {
    id: string;
    name: string;
    timezone: string;
  };
}

export interface PatientReminderDispatchDeps {
  findActiveReminders: () => Promise<PatientReminderDispatchRecord[]>;
  claimReminder: (id: string, expectedLastSentAt: Date | null, now: Date) => Promise<number>;
  sendPush: (userId: string, title: string, body: string, url: string) => Promise<void>;
}

export function buildReminderPushMessage(reminder: {
  kind: PatientReminderKind;
  label: string;
}): { title: string; body: string; url: string } {
  switch (reminder.kind) {
    case PatientReminderKind.HYDRATION:
      return {
        title: "Hora de beber água",
        body: reminder.label || "Faça uma pausa para se hidratar.",
        url: "/conta/diario",
      };
    case PatientReminderKind.SUPPLEMENT:
      return {
        title: "Lembrete de suplemento",
        body: reminder.label || "Hora de tomar sua suplementação.",
        url: "/conta/prescricoes",
      };
    case PatientReminderKind.MEAL:
      return {
        title: "Hora da refeição",
        body: reminder.label || "Lembre-se de registrar sua refeição no diário.",
        url: "/conta/diario",
      };
    case PatientReminderKind.HABIT:
    default:
      return {
        title: "Check-in de hábitos",
        body: reminder.label || "Marque o progresso das suas metas de hoje.",
        url: "/conta",
      };
  }
}

export async function dispatchPatientRemindersWithDeps(
  now: Date,
  deps: PatientReminderDispatchDeps,
): Promise<{ checked: number; sent: number; skipped: number }> {
  const activeReminders = await deps.findActiveReminders();
  let sent = 0;
  let skipped = 0;

  for (const reminder of activeReminders) {
    const decision = shouldTriggerReminder(reminder, now, reminder.patient.timezone);
    if (!decision.due) {
      skipped += 1;
      continue;
    }

    // Optimistic atomic claim on lastSentAt guarantees zero duplicate pushes across overlapping ticks
    const claimed = await deps.claimReminder(reminder.id, reminder.lastSentAt, now);
    if (claimed === 0) {
      skipped += 1;
      continue;
    }

    const message = buildReminderPushMessage(reminder);
    await deps.sendPush(reminder.patientId, message.title, message.body, message.url);
    sent += 1;
  }

  return { checked: activeReminders.length, sent, skipped };
}
