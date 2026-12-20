import { describe, expect, it } from "vitest";
import {
  APPOINTMENT_STATUS_META,
  getInitials,
  isActivePixPending,
  isStaffRole,
  minutesToTimeString,
  ROLE_META,
  sanitizePixEmvText,
  shouldShowPaymentBadge,
  timeStringToMinutes,
  validateUserLifecycleGuard,
} from "../lib/admin-labels";
import { computeSetupSummary } from "../lib/setup-summary";
import { buildWhatsappUrl, defaultWhatsappMessage } from "../lib/utils";

describe("admin-labels helpers", () => {
  it("converts HH:MM strings to minutes and back", () => {
    expect(timeStringToMinutes("08:00")).toBe(480);
    expect(timeStringToMinutes("18:30")).toBe(1110);
    expect(timeStringToMinutes("00:00")).toBe(0);
    expect(timeStringToMinutes("23:59")).toBe(1439);
    expect(timeStringToMinutes("24:00")).toBeNull();
    expect(timeStringToMinutes("invalid")).toBeNull();

    expect(minutesToTimeString(480)).toBe("08:00");
    expect(minutesToTimeString(1110)).toBe("18:30");
    expect(minutesToTimeString(0)).toBe("00:00");
  });

  it("extracts avatar initials cleanly", () => {
    expect(getInitials("Ana Paula")).toBe("AP");
    expect(getInitials("Maria Clara da Silva")).toBe("MS");
    expect(getInitials("Nutri")).toBe("NU");
    expect(getInitials("")).toBe("?");
  });

  it("sanitizes Pix EMV text removing accents and respecting max length", () => {
    expect(sanitizePixEmvText("Clínica Nutrição São Paulo!", 25)).toBe("CLINICA NUTRICAO SAO PAUL");
    expect(sanitizePixEmvText("São Paulo", 15)).toBe("SAO PAULO");
  });

  it("enforces user lifecycle safety guards", () => {
    // Self actions blocked
    expect(
      validateUserLifecycleGuard({
        actorUserId: "u1",
        targetUserId: "u1",
        targetRole: "ADMIN",
        targetIsActive: true,
        activeAdminCount: 2,
        action: "deactivate",
      }).allowed,
    ).toBe(false);

    // Last active admin protected
    expect(
      validateUserLifecycleGuard({
        actorUserId: "u2",
        targetUserId: "u1",
        targetRole: "ADMIN",
        targetIsActive: true,
        activeAdminCount: 1,
        action: "demote",
      }).allowed,
    ).toBe(false);

    expect(
      validateUserLifecycleGuard({
        actorUserId: "u2",
        targetUserId: "u1",
        targetRole: "ADMIN",
        targetIsActive: true,
        activeAdminCount: 1,
        action: "delete",
      }).allowed,
    ).toBe(false);

    // Allowed when multiple admins exist
    expect(
      validateUserLifecycleGuard({
        actorUserId: "u2",
        targetUserId: "u1",
        targetRole: "ADMIN",
        targetIsActive: true,
        activeAdminCount: 2,
        action: "deactivate",
      }).allowed,
    ).toBe(true);

    // Allowed for patients
    expect(
      validateUserLifecycleGuard({
        actorUserId: "admin1",
        targetUserId: "pat1",
        targetRole: "PATIENT",
        targetIsActive: true,
        activeAdminCount: 1,
        action: "delete",
      }).allowed,
    ).toBe(true);

    // Allowed for nutritionists even when there is only 1 active admin
    expect(
      validateUserLifecycleGuard({
        actorUserId: "admin1",
        targetUserId: "nutri1",
        targetRole: "NUTRITIONIST",
        targetIsActive: true,
        activeAdminCount: 1,
        action: "deactivate",
      }).allowed,
    ).toBe(true);
  });

  it("recognizes ADMIN and NUTRITIONIST as staff roles and exposes labels", () => {
    expect(isStaffRole("ADMIN")).toBe(true);
    expect(isStaffRole("NUTRITIONIST")).toBe(true);
    expect(isStaffRole("PATIENT")).toBe(false);
    expect(isStaffRole(null)).toBe(false);
    expect(isStaffRole(undefined)).toBe(false);

    expect(ROLE_META.ADMIN.label).toBe("Administrador");
    expect(ROLE_META.NUTRITIONIST.label).toBe("Nutricionista");
    expect(ROLE_META.PATIENT.label).toBe("Paciente");
  });

  it("handles REQUESTED free booking requests and Pix badge visibility accurately", () => {
    expect(APPOINTMENT_STATUS_META.REQUESTED).toEqual({ label: "Solicitada", tone: "warning" });

    // Free request without Pix initiated should not show "Pix: Pendente" nor count as active Pix pending
    expect(shouldShowPaymentBadge({ status: "REQUESTED", paymentStatus: "PENDING", pixPayload: null })).toBe(false);
    expect(isActivePixPending({ status: "REQUESTED", paymentStatus: "PENDING", pixPayload: null })).toBe(false);

    // Once patient starts Pix (pixPayload generated), it shows and counts
    expect(shouldShowPaymentBadge({ status: "REQUESTED", paymentStatus: "PENDING", pixPayload: "000201..." })).toBe(true);
    expect(isActivePixPending({ status: "REQUESTED", paymentStatus: "PENDING", pixPayload: "000201..." })).toBe(true);

    // Submitted proof always shows and counts (unless cancelled)
    expect(shouldShowPaymentBadge({ status: "SCHEDULED", paymentStatus: "SUBMITTED", pixPayload: "000201..." })).toBe(true);
    expect(isActivePixPending({ status: "SCHEDULED", paymentStatus: "SUBMITTED", pixPayload: "000201..." })).toBe(true);
    expect(isActivePixPending({ status: "CANCELLED", paymentStatus: "SUBMITTED", pixPayload: "000201..." })).toBe(false);

    // Rejected Pix after initiating counts for retry; waived free appointment does not
    expect(isActivePixPending({ status: "REQUESTED", paymentStatus: "REJECTED", pixPayload: "000201..." })).toBe(true);
    expect(isActivePixPending({ status: "SCHEDULED", paymentStatus: "WAIVED", pixPayload: null })).toBe(false);
    expect(shouldShowPaymentBadge({ status: "SCHEDULED", paymentStatus: "WAIVED", pixPayload: null })).toBe(true);
  });
});

describe("computeSetupSummary", () => {
  it("computes essential readiness and optional totals accurately", () => {
    const summary = computeSetupSummary([
      { required: true, status: "ok" },
      { required: true, status: "ok" },
      { required: true, status: "pending" },
      { required: true, status: "warning" },
      { required: false, status: "ok" },
      { required: false, status: "optional" },
    ]);

    expect(summary).toEqual({
      essentialTotal: 4,
      essentialOk: 2,
      essentialPending: 2,
      warningsCount: 1,
      optionalOk: 1,
      optionalTotal: 2,
      readinessPct: 50,
    });
  });

  it("returns 100% readiness when all essential items are ok", () => {
    const summary = computeSetupSummary([
      { required: true, status: "ok" },
      { required: false, status: "optional" },
    ]);
    expect(summary.readinessPct).toBe(100);
    expect(summary.essentialPending).toBe(0);
  });
});

describe("WhatsApp URL helpers", () => {
  it("builds a wa.me URL with a default message including the clinic name", () => {
    const url = buildWhatsappUrl("+55 (11) 99999-8888", "", "Apnutri");
    expect(url).toBe(
      `https://wa.me/5511999998888?text=${encodeURIComponent(defaultWhatsappMessage("Apnutri"))}`,
    );
  });

  it("uses the custom message when provided and returns null for empty phone", () => {
    expect(buildWhatsappUrl("5511999998888", "Quero agendar!", "Apnutri")).toBe(
      `https://wa.me/5511999998888?text=${encodeURIComponent("Quero agendar!")}`,
    );
    expect(buildWhatsappUrl("", "Oi")).toBeNull();
  });
});
