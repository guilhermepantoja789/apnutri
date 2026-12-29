export type BadgeTone = "success" | "warning" | "danger" | "info" | "neutral";

export interface StatusMeta {
  label: string;
  tone: BadgeTone;
}

export const APPOINTMENT_STATUS_META: Record<string, StatusMeta> = {
  REQUESTED: { label: "Solicitada", tone: "warning" },
  SCHEDULED: { label: "Agendada", tone: "info" },
  CONFIRMED: { label: "Confirmada", tone: "success" },
  COMPLETED: { label: "Concluída", tone: "neutral" },
  CANCELLED: { label: "Cancelada", tone: "danger" },
  NO_SHOW: { label: "Falta", tone: "warning" },
  RESCHEDULED: { label: "Remarcada", tone: "info" },
};

export const PAYMENT_STATUS_META: Record<string, StatusMeta> = {
  PENDING: { label: "Pendente", tone: "warning" },
  SUBMITTED: { label: "Comprovante enviado", tone: "info" },
  PAID: { label: "Pago", tone: "success" },
  REJECTED: { label: "Rejeitado", tone: "danger" },
  WAIVED: { label: "Isento", tone: "neutral" },
};

export const WAITLIST_STATUS_META: Record<string, StatusMeta> = {
  ACTIVE: { label: "Aguardando vaga", tone: "info" },
  OFFERED: { label: "Vaga ofertada", tone: "warning" },
  BOOKED: { label: "Agendado", tone: "success" },
  EXPIRED: { label: "Oferta expirada", tone: "neutral" },
  CANCELLED: { label: "Cancelada", tone: "danger" },
};

export {
  type AppRole,
  type BackofficeRole,
  type ClinicalRole,
  CLINICAL_FILE_FOLDERS,
  SECRETARY_ALLOWED_FILE_FOLDERS,
  canAccessFileFolder,
  canClinicalUserAccessPatient,
  isBackofficeRole,
  isClinicalRole,
  isReceptionRole,
  isSecretaryRole,
  isStaffRole,
  shouldShowProfessionalSelector,
} from "./rbac";
import type { AppRole } from "./rbac";

export const ROLE_META: Record<string, StatusMeta> = {
  ADMIN: { label: "Administrador", tone: "info" },
  NUTRITIONIST: { label: "Nutricionista", tone: "success" },
  SECRETARY: { label: "Secretária", tone: "warning" },
  PATIENT: { label: "Paciente", tone: "neutral" },
};

export const MODALITY_META: Record<string, StatusMeta> = {
  PRESENTIAL: { label: "Presencial", tone: "neutral" },
  ONLINE: { label: "Online", tone: "info" },
};

export const FEED_KIND_LABELS: Record<string, string> = {
  DISH: "Prato recomendado",
  TIP: "Dica nutricional",
  RECIPE: "Receita prática",
  VIDEO: "Vídeo curto",
  NOTICE: "Aviso da clínica",
};

export const CHALLENGE_KIND_LABELS: Record<string, string> = {
  HYDRATION: "Hidratação",
  ADHERENCE: "Constância no plano",
  RECIPE: "Receitas saudáveis",
  CUSTOM: "Personalizado",
};

export const FOOD_SOURCE_LABELS: Record<string, string> = {
  TACO: "TACO (Unicamp)",
  IBGE: "IBGE / Clínicos",
  OFF: "Open Food Facts",
  USDA: "USDA FoodData",
  CUSTOM: "Próprios",
};

export const FLOW_TRIGGER_LABELS: Record<string, string> = {
  WELCOME: "Boas-vindas / Menu inicial",
  BOOKING: "Agendamento de consulta",
  MANAGE: "Remarcar ou cancelar consulta",
  ANAMNESIS: "Preenchimento de anamnese",
  PIX: "Envio de QR Code e comprovante Pix",
  WAITLIST: "Entrada na lista de espera",
  FOLLOWUP: "Acompanhamento pós-consulta",
};

export const WEEKDAYS_SHORT = ["Dom", "Seg", "Ter", "Qua", "Qui", "Sex", "Sáb"] as const;
export const WEEKDAYS_FULL = [
  "Domingo",
  "Segunda-feira",
  "Terça-feira",
  "Quarta-feira",
  "Quinta-feira",
  "Sexta-feira",
  "Sábado",
] as const;

/** Hide misleading "Pix: Pendente" badge on free booking requests that have not started advance Pix payment. */
export function shouldShowPaymentBadge(params: {
  status: string;
  paymentStatus: string;
  pixPayload?: string | null;
}): boolean {
  if (params.status === "REQUESTED" && params.paymentStatus === "PENDING" && !params.pixPayload) {
    return false;
  }
  return true;
}

/** Whether an appointment represents an active Pix obligation/review item (excludes free requests without Pix initiated). */
export function isActivePixPending(params: {
  status: string;
  paymentStatus: string;
  pixPayload?: string | null;
}): boolean {
  if (params.status === "CANCELLED") return false;
  if (params.paymentStatus === "SUBMITTED") return true;
  if (params.paymentStatus === "PENDING" && Boolean(params.pixPayload)) return true;
  if (params.paymentStatus === "REJECTED" && Boolean(params.pixPayload)) return true;
  return false;
}

export function getStatusMeta(map: Record<string, StatusMeta>, key: string): StatusMeta {
  return map[key] || { label: key, tone: "neutral" };
}

/** Convert "HH:MM" (24h) to minutes since midnight. Returns null if invalid. */
export function timeStringToMinutes(value: string): number | null {
  const m = /^(\d{1,2}):(\d{2})$/.exec(value.trim());
  if (!m) return null;
  const h = Number(m[1]);
  const min = Number(m[2]);
  if (!Number.isInteger(h) || !Number.isInteger(min) || h < 0 || h > 23 || min < 0 || min > 59) {
    return null;
  }
  return h * 60 + min;
}

/** Convert minutes since midnight to "HH:MM". */
export function minutesToTimeString(minutes: number): string {
  const clamped = Math.max(0, Math.min(23 * 60 + 59, Math.floor(minutes)));
  const h = Math.floor(clamped / 60);
  const m = clamped % 60;
  return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`;
}

export function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "?";
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

/** Normalize merchant name / city for Pix EMV (ASCII uppercase, maxLen). */
export function sanitizePixEmvText(value: string, maxLen: number): string {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-zA-Z0-9 .\-]/g, "")
    .trim()
    .toUpperCase()
    .slice(0, maxLen);
}

/** Guard rules for admin account lifecycle actions (demote, deactivate, delete). */
export function validateUserLifecycleGuard(params: {
  actorUserId: string;
  targetUserId: string;
  targetRole: AppRole;
  targetIsActive: boolean;
  activeAdminCount: number;
  action: "demote" | "deactivate" | "delete";
}): { allowed: true } | { allowed: false; reason: string } {
  const { actorUserId, targetUserId, targetRole, targetIsActive, activeAdminCount, action } = params;

  if (actorUserId === targetUserId) {
    if (action === "demote") return { allowed: false, reason: "Você não pode remover seu próprio papel de administrador." };
    if (action === "deactivate") return { allowed: false, reason: "Você não pode desativar sua própria conta enquanto estiver logado." };
    return { allowed: false, reason: "Você não pode excluir sua própria conta." };
  }

  if (targetRole === "ADMIN" && targetIsActive && activeAdminCount <= 1) {
    if (action === "demote") {
      return { allowed: false, reason: "Não é possível rebaixar o único administrador ativo da aplicação." };
    }
    if (action === "deactivate") {
      return { allowed: false, reason: "Não é possível desativar o único administrador ativo da aplicação." };
    }
    return { allowed: false, reason: "Não é possível excluir o único administrador ativo da aplicação." };
  }

  return { allowed: true };
}
