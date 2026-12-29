export type AppRole = "ADMIN" | "NUTRITIONIST" | "SECRETARY" | "PATIENT";

export type ClinicalRole = "ADMIN" | "NUTRITIONIST";
export type BackofficeRole = "ADMIN" | "NUTRITIONIST" | "SECRETARY";

/**
 * Clinical staff roles with full access to patient medical/nutritional records (LGPD Art. 11).
 * SECRETARY is intentionally excluded under least-privilege.
 */
export function isClinicalRole(role?: string | null): role is ClinicalRole {
  return role === "ADMIN" || role === "NUTRITIONIST";
}

/**
 * Alias for clinical staff access so every clinical route, server action, and API endpoint
 * automatically locks out SECRETARY and PATIENT.
 */
export function isStaffRole(role?: string | null): role is ClinicalRole {
  return isClinicalRole(role);
}

/**
 * Roles allowed in reception & scheduling operations (agenda, waitlist, basic patient directory, Pix reconciliation).
 */
export function isReceptionRole(role?: string | null): role is BackofficeRole {
  return role === "ADMIN" || role === "NUTRITIONIST" || role === "SECRETARY";
}

/**
 * Any clinic backoffice role accessing `/admin` surfaces.
 */
export function isBackofficeRole(role?: string | null): role is BackofficeRole {
  return isReceptionRole(role);
}

export function isSecretaryRole(role?: string | null): role is "SECRETARY" {
  return role === "SECRETARY";
}

export const CLINICAL_FILE_FOLDERS: ReadonlySet<string> = new Set([
  "plans",
  "bia-reports",
  "meals",
  "lab-exams",
  "chat-media",
  "chat-audio",
]);

export const SECRETARY_ALLOWED_FILE_FOLDERS: ReadonlySet<string> = new Set([
  "brand",
  "foods",
  "feed",
  "vitrine",
  "proofs",
]);

/**
 * Checks whether a role is permitted to access files in a given upload folder (at role-policy level).
 * - ADMIN & NUTRITIONIST: full access to clinical & operational folders.
 * - SECRETARY: strictly limited to brand, foods, feed, vitrine, and payment proofs (NEVER clinical folders).
 * - PATIENT: public/catalog folders (`brand`, `foods`) plus ownership-verified personal files.
 */
export function canAccessFileFolder(role: string | null | undefined, folder: string): boolean {
  if (!role || !folder) return false;
  if (isClinicalRole(role)) return true;
  if (isSecretaryRole(role)) {
    return SECRETARY_ALLOWED_FILE_FOLDERS.has(folder);
  }
  if (role === "PATIENT") {
    return folder === "brand" || folder === "foods";
  }
  return false;
}

/**
 * Determines whether a clinical actor may view/edit a specific patient's clinical chart.
 * - ADMIN: always true (full clinic oversight).
 * - NUTRITIONIST: true when assigned (`primaryNutritionistId === actorId`), unassigned (`!primaryNutritionistId`),
 *   or when the clinic explicitly enables `sharePatientsAcrossClinic`.
 * - SECRETARY / PATIENT: always false for clinical chart access.
 */
export function canClinicalUserAccessPatient(params: {
  actorId: string;
  actorRole: string | null | undefined;
  primaryNutritionistId: string | null | undefined;
  sharePatientsAcrossClinic?: boolean;
}): boolean {
  const { actorId, actorRole, primaryNutritionistId, sharePatientsAcrossClinic = false } = params;
  if (actorRole === "ADMIN") return true;
  if (actorRole === "NUTRITIONIST") {
    if (sharePatientsAcrossClinic) return true;
    if (!primaryNutritionistId) return true;
    return primaryNutritionistId === actorId;
  }
  return false;
}

/**
 * Solo clinics (<= 1 active professional) keep the booking flow streamlined by hiding the selector.
 * Clinics with >= 2 active professionals show the professional picker automatically.
 */
export function shouldShowProfessionalSelector(activeProfessionalsCount: number): boolean {
  return Number.isFinite(activeProfessionalsCount) && activeProfessionalsCount > 1;
}
