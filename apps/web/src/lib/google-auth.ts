import { isBackofficeRole } from "./admin-labels";

export interface GoogleAuthConfig {
  clientId: string;
  clientSecret: string;
}

export interface GooglePolicyUser {
  deletedAt: Date | null;
  role: string;
  twoFactorEnabled: boolean;
}

export interface ValidateOAuthInput {
  user: {
    id?: unknown;
    email?: unknown;
    emailVerified?: unknown;
  };
  source: {
    method: string;
    action?: string;
    oauth?: {
      providerId?: string;
    };
  };
}

export interface ValidationFailure {
  error: string;
  errorDescription: string;
}

function cleanEnvValue(value: string | undefined): string {
  const trimmed = (value || "").trim();
  if (!trimmed) return "";
  if (trimmed.toLowerCase().startsWith("troque-")) return "";
  return trimmed;
}

/**
 * Resolves Google OAuth credentials used for patient login.
 * Prefers dedicated GOOGLE_AUTH_CLIENT_ID / GOOGLE_AUTH_CLIENT_SECRET when set,
 * otherwise reuses the existing GOOGLE_CLIENT_ID / GOOGLE_CLIENT_SECRET pair.
 */
export function getGoogleAuthConfig(env: Record<string, string | undefined> = process.env): GoogleAuthConfig | null {
  const clientId = cleanEnvValue(env.GOOGLE_AUTH_CLIENT_ID) || cleanEnvValue(env.GOOGLE_CLIENT_ID);
  const clientSecret = cleanEnvValue(env.GOOGLE_AUTH_CLIENT_SECRET) || cleanEnvValue(env.GOOGLE_CLIENT_SECRET);
  if (!clientId || !clientSecret) return null;
  return { clientId, clientSecret };
}

export function isGoogleLoginEnabled(env: Record<string, string | undefined> = process.env): boolean {
  return getGoogleAuthConfig(env) !== null;
}

export function getGoogleOAuthRedirectUri(baseUrl?: string, env: Record<string, string | undefined> = process.env): string {
  const raw = baseUrl || env.BETTER_AUTH_URL || env.APP_URL || "http://localhost:3000";
  return `${raw.replace(/\/$/, "")}/api/auth/callback/google`;
}

/**
 * Enforces security invariants for OAuth sign-in, sign-up, and account linking:
 * - Only verified Google emails are accepted.
 * - Soft-deleted accounts can never sign in or be linked.
 * - Backoffice accounts (ADMIN / NUTRITIONIST / SECRETARY) and accounts with 2FA enabled cannot
 *   bypass password + TOTP via OAuth (matches /api/auth/whatsapp/verify policy).
 */
export async function validateGoogleOAuthPolicy(
  input: ValidateOAuthInput,
  lookupUser: (userId: string) => Promise<GooglePolicyUser | null>,
): Promise<ValidationFailure | undefined> {
  if (input.source.method !== "oauth") return undefined;

  if (input.source.oauth?.providerId !== "google") {
    return {
      error: "provider_not_allowed",
      errorDescription: "Provedor de login não permitido.",
    };
  }

  if (input.user.emailVerified !== true) {
    return {
      error: "email_not_verified",
      errorDescription: "Seu e-mail precisa estar verificado no Google para entrar.",
    };
  }

  const action = input.source.action;
  if (action === "create-user") {
    return undefined;
  }

  if (action === "sign-in" || action === "link-account") {
    const userId = typeof input.user.id === "string" ? input.user.id : "";
    if (!userId) {
      return {
        error: "user_not_found",
        errorDescription: "Não foi possível validar a conta selecionada.",
      };
    }

    const existing = await lookupUser(userId);
    if (!existing) {
      return {
        error: "user_not_found",
        errorDescription: "Conta não encontrada.",
      };
    }

    if (existing.deletedAt) {
      return {
        error: "account_disabled",
        errorDescription: "Esta conta está desativada. Entre em contato com a clínica para reativar o acesso.",
      };
    }

    if (isBackofficeRole(existing.role) || existing.twoFactorEnabled) {
      return {
        error: "staff_oauth_blocked",
        errorDescription:
          "Contas da equipe clínica ou com 2FA devem entrar com e-mail, senha e código autenticador.",
      };
    }
  }

  return undefined;
}

const GOOGLE_ERROR_MESSAGES: Record<string, string> = {
  account_disabled: "Esta conta está desativada. Entre em contato com a clínica para reativar o acesso.",
  staff_oauth_blocked:
    "Contas da equipe clínica ou com 2FA devem entrar com e-mail, senha e código autenticador.",
  account_not_linked:
    "Já existe uma conta cadastrada com este e-mail. Entre com e-mail e senha e, se desejar, vincule sua conta Google em Meus Dados.",
  access_denied: "Acesso com Google cancelado. Você pode tentar novamente quando quiser.",
  email_not_verified: "Seu e-mail precisa estar verificado no Google para continuar.",
  email_not_found: "O Google não retornou um e-mail válido para esta conta.",
  email_does_not_match: "A conta Google selecionada usa um e-mail diferente da sua conta atual.",
  account_already_linked_to_different_user: "Esta conta Google já está vinculada a outro usuário.",
  unable_to_link_account: "Não foi possível vincular sua conta Google. Tente novamente.",
  unable_to_create_user: "Não foi possível criar sua conta com Google. Tente novamente.",
  state_mismatch: "Sessão de autenticação expirada ou inválida. Tente entrar com Google novamente.",
  state_not_found: "Sessão de autenticação expirada. Tente entrar com Google novamente.",
  invalid_code: "Código de autorização inválido ou expirado. Tente novamente.",
  signup_disabled: "Novos cadastros via Google estão temporariamente desabilitados.",
  provider_not_found: "Login com Google não está configurado neste ambiente.",
  provider_not_allowed: "Provedor de login não permitido.",
  validation_failed: "Não foi possível validar sua conta Google. Tente novamente.",
  user_not_found: "Conta não encontrada.",
  session_is_not_fresh: "Por segurança, saia e entre novamente antes de desvincular sua conta Google.",
  fresh_session_required: "Por segurança, saia e entre novamente antes de desvincular sua conta Google.",
  internal_server_error: "Erro ao comunicar com o Google. Tente novamente em instantes.",
};

export interface GoogleAccountLinkDeps {
  findUserEmailVerified: (userId: string) => Promise<boolean | null>;
  clearUnverifiedCredentials: (userId: string) => Promise<number>;
  recordAudit: (action: string, userId: string, meta?: Record<string, unknown>) => Promise<void>;
}

/**
 * Handles post-link security hygiene when a Google account is linked to a user.
 * - Explicit links from an authenticated session (`isExplicitLink = true`) keep existing credentials.
 * - Implicit links on sign-in against an unverified local email account remove the unverified
 *   credential password and revoke prior sessions to eliminate pre-account-takeover attacks.
 */
export async function handleGoogleAccountLinked(
  userId: string,
  isExplicitLink: boolean,
  deps: GoogleAccountLinkDeps,
): Promise<{ clearedCredentials: boolean }> {
  if (isExplicitLink) {
    await deps.recordAudit("auth.google.linked", userId);
    return { clearedCredentials: false };
  }

  const emailVerified = await deps.findUserEmailVerified(userId);
  if (emailVerified === false) {
    const removedCount = await deps.clearUnverifiedCredentials(userId);
    await deps.recordAudit("auth.google.auto_linked", userId, {
      clearedUnverifiedCredentials: removedCount > 0,
    });
    return { clearedCredentials: removedCount > 0 };
  }

  await deps.recordAudit("auth.google.linked", userId, { implicit: true });
  return { clearedCredentials: false };
}

export function getGoogleAuthErrorMessage(
  errorCode: string | null | undefined,
  description?: string | null,
): string | null {
  if (!errorCode) return null;
  const normalized = errorCode.trim().toLowerCase();
  if (GOOGLE_ERROR_MESSAGES[normalized]) return GOOGLE_ERROR_MESSAGES[normalized];
  const fallbackDesc = (description || "").trim();
  if (fallbackDesc && fallbackDesc.length <= 220) return fallbackDesc;
  return "Não foi possível concluir o login com Google. Tente novamente.";
}

export function isGoogleAvatarUrl(url: string | null | undefined): url is string {
  if (!url) return false;
  try {
    const parsed = new URL(url);
    return (
      parsed.protocol === "https:" &&
      (parsed.hostname === "lh3.googleusercontent.com" || parsed.hostname.endsWith(".googleusercontent.com"))
    );
  } catch {
    return false;
  }
}
