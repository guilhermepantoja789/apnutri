import { describe, expect, it, vi } from "vitest";
import {
  getGoogleAuthConfig,
  getGoogleAuthErrorMessage,
  getGoogleOAuthRedirectUri,
  handleGoogleAccountLinked,
  isGoogleAvatarUrl,
  isGoogleLoginEnabled,
  validateGoogleOAuthPolicy,
} from "../lib/google-auth";

describe("Google auth configuration", () => {
  it("returns null when credentials are missing or placeholders", () => {
    expect(getGoogleAuthConfig({})).toBeNull();
    expect(
      getGoogleAuthConfig({
        GOOGLE_CLIENT_ID: "troque-id",
        GOOGLE_CLIENT_SECRET: "real-secret",
      }),
    ).toBeNull();
    expect(isGoogleLoginEnabled({ GOOGLE_CLIENT_ID: "only-id" })).toBe(false);
  });

  it("reuses GOOGLE_CLIENT_ID/SECRET when dedicated auth vars are absent", () => {
    const config = getGoogleAuthConfig({
      GOOGLE_CLIENT_ID: "  client-123  ",
      GOOGLE_CLIENT_SECRET: "  secret-456  ",
    });
    expect(config).toEqual({ clientId: "client-123", clientSecret: "secret-456" });
    expect(
      isGoogleLoginEnabled({
        GOOGLE_CLIENT_ID: "client-123",
        GOOGLE_CLIENT_SECRET: "secret-456",
      }),
    ).toBe(true);
  });

  it("prefers GOOGLE_AUTH_CLIENT_ID/SECRET over calendar credentials", () => {
    const config = getGoogleAuthConfig({
      GOOGLE_CLIENT_ID: "calendar-id",
      GOOGLE_CLIENT_SECRET: "calendar-secret",
      GOOGLE_AUTH_CLIENT_ID: "auth-id",
      GOOGLE_AUTH_CLIENT_SECRET: "auth-secret",
    });
    expect(config).toEqual({ clientId: "auth-id", clientSecret: "auth-secret" });
  });

  it("builds the Google OAuth callback URL without duplicate slashes", () => {
    expect(getGoogleOAuthRedirectUri("https://app.apnutri.com/")).toBe(
      "https://app.apnutri.com/api/auth/callback/google",
    );
    expect(
      getGoogleOAuthRedirectUri(undefined, {
        BETTER_AUTH_URL: "https://auth.example.com/",
        APP_URL: "https://app.example.com",
      }),
    ).toBe("https://auth.example.com/api/auth/callback/google");
  });
});

describe("validateGoogleOAuthPolicy", () => {
  it("ignores non-OAuth sources such as email/password signup", async () => {
    const lookup = vi.fn();
    const res = await validateGoogleOAuthPolicy(
      {
        user: { emailVerified: false },
        source: { method: "credential", action: "create-user" },
      },
      lookup,
    );
    expect(res).toBeUndefined();
    expect(lookup).not.toHaveBeenCalled();
  });

  it("rejects non-google OAuth providers", async () => {
    const lookup = vi.fn();
    const res = await validateGoogleOAuthPolicy(
      {
        user: { emailVerified: true },
        source: { method: "oauth", action: "create-user", oauth: { providerId: "github" } },
      },
      lookup,
    );
    expect(res?.error).toBe("provider_not_allowed");
    expect(lookup).not.toHaveBeenCalled();
  });

  it("rejects unverified Google emails", async () => {
    const lookup = vi.fn();
    const res = await validateGoogleOAuthPolicy(
      {
        user: { id: "u1", emailVerified: false },
        source: { method: "oauth", action: "create-user", oauth: { providerId: "google" } },
      },
      lookup,
    );
    expect(res?.error).toBe("email_not_verified");
    expect(lookup).not.toHaveBeenCalled();
  });

  it("allows verified new Google users on create-user", async () => {
    const lookup = vi.fn();
    const res = await validateGoogleOAuthPolicy(
      {
        user: { emailVerified: true, email: "paciente@gmail.com" },
        source: { method: "oauth", action: "create-user", oauth: { providerId: "google" } },
      },
      lookup,
    );
    expect(res).toBeUndefined();
    expect(lookup).not.toHaveBeenCalled();
  });

  it("allows active PATIENT without 2FA on sign-in and link-account", async () => {
    const lookup = vi.fn().mockResolvedValue({
      deletedAt: null,
      role: "PATIENT",
      twoFactorEnabled: false,
    });
    for (const action of ["sign-in", "link-account"] as const) {
      const res = await validateGoogleOAuthPolicy(
        {
          user: { id: "pat_1", emailVerified: true },
          source: { method: "oauth", action, oauth: { providerId: "google" } },
        },
        lookup,
      );
      expect(res).toBeUndefined();
    }
    expect(lookup).toHaveBeenCalledTimes(2);
  });

  it("blocks soft-deleted users", async () => {
    const lookup = vi.fn().mockResolvedValue({
      deletedAt: new Date("2026-01-01"),
      role: "PATIENT",
      twoFactorEnabled: false,
    });
    const res = await validateGoogleOAuthPolicy(
      {
        user: { id: "pat_del", emailVerified: true },
        source: { method: "oauth", action: "sign-in", oauth: { providerId: "google" } },
      },
      lookup,
    );
    expect(res?.error).toBe("account_disabled");
  });

  it("blocks ADMIN, NUTRITIONIST, and 2FA-enabled patients from bypassing password + TOTP", async () => {
    for (const candidate of [
      { deletedAt: null, role: "ADMIN", twoFactorEnabled: false },
      { deletedAt: null, role: "NUTRITIONIST", twoFactorEnabled: false },
      { deletedAt: null, role: "PATIENT", twoFactorEnabled: true },
    ]) {
      const lookup = vi.fn().mockResolvedValue(candidate);
      const res = await validateGoogleOAuthPolicy(
        {
          user: { id: "u_blocked", emailVerified: true },
          source: { method: "oauth", action: "sign-in", oauth: { providerId: "google" } },
        },
        lookup,
      );
      expect(res?.error).toBe("staff_oauth_blocked");
    }
  });

  it("rejects missing user record on sign-in", async () => {
    const lookup = vi.fn().mockResolvedValue(null);
    const res = await validateGoogleOAuthPolicy(
      {
        user: { id: "missing", emailVerified: true },
        source: { method: "oauth", action: "sign-in", oauth: { providerId: "google" } },
      },
      lookup,
    );
    expect(res?.error).toBe("user_not_found");
  });
});

describe("Google auth error messages & avatar URL check", () => {
  it("maps known error codes to friendly Portuguese messages", () => {
    expect(getGoogleAuthErrorMessage(null)).toBeNull();
    expect(getGoogleAuthErrorMessage("account_not_linked")).toContain("e-mail e senha");
    expect(getGoogleAuthErrorMessage("staff_oauth_blocked")).toContain("2FA");
    expect(getGoogleAuthErrorMessage("access_denied")).toContain("cancelado");
    expect(getGoogleAuthErrorMessage("unknown_code", "Detalhe customizado")).toBe("Detalhe customizado");
  });

  it("allows only HTTPS googleusercontent avatar URLs", () => {
    expect(isGoogleAvatarUrl("https://lh3.googleusercontent.com/a/avatar")).toBe(true);
    expect(isGoogleAvatarUrl("http://lh3.googleusercontent.com/a/avatar")).toBe(false);
    expect(isGoogleAvatarUrl("https://evil.example.com/a.png")).toBe(false);
    expect(isGoogleAvatarUrl("not-a-url")).toBe(false);
    expect(isGoogleAvatarUrl(null)).toBe(false);
  });
});

describe("handleGoogleAccountLinked (account linking hygiene)", () => {
  it("preserves credentials on explicit link from authenticated session", async () => {
    const findUserEmailVerified = vi.fn();
    const clearUnverifiedCredentials = vi.fn();
    const recordAudit = vi.fn().mockResolvedValue(undefined);

    const res = await handleGoogleAccountLinked("u_1", true, {
      findUserEmailVerified,
      clearUnverifiedCredentials,
      recordAudit,
    });

    expect(res).toEqual({ clearedCredentials: false });
    expect(findUserEmailVerified).not.toHaveBeenCalled();
    expect(clearUnverifiedCredentials).not.toHaveBeenCalled();
    expect(recordAudit).toHaveBeenCalledWith("auth.google.linked", "u_1");
  });

  it("clears unverified credentials and audits on implicit auto-link", async () => {
    const findUserEmailVerified = vi.fn().mockResolvedValue(false);
    const clearUnverifiedCredentials = vi.fn().mockResolvedValue(1);
    const recordAudit = vi.fn().mockResolvedValue(undefined);

    const res = await handleGoogleAccountLinked("u_unverified", false, {
      findUserEmailVerified,
      clearUnverifiedCredentials,
      recordAudit,
    });

    expect(res).toEqual({ clearedCredentials: true });
    expect(clearUnverifiedCredentials).toHaveBeenCalledWith("u_unverified");
    expect(recordAudit).toHaveBeenCalledWith("auth.google.auto_linked", "u_unverified", {
      clearedUnverifiedCredentials: true,
    });
  });

  it("preserves credentials on implicit link when local email is already verified", async () => {
    const findUserEmailVerified = vi.fn().mockResolvedValue(true);
    const clearUnverifiedCredentials = vi.fn();
    const recordAudit = vi.fn().mockResolvedValue(undefined);

    const res = await handleGoogleAccountLinked("u_verified", false, {
      findUserEmailVerified,
      clearUnverifiedCredentials,
      recordAudit,
    });

    expect(res).toEqual({ clearedCredentials: false });
    expect(clearUnverifiedCredentials).not.toHaveBeenCalled();
    expect(recordAudit).toHaveBeenCalledWith("auth.google.linked", "u_verified", { implicit: true });
  });
});
