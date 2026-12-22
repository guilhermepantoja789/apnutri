export type AppEnvironment = "production" | "staging" | "development";

export function getAppEnvironment(env: NodeJS.ProcessEnv = process.env): AppEnvironment {
  const explicit = env.APP_ENV?.trim().toLowerCase();
  if (explicit === "staging") return "staging";
  if (explicit === "production") return "production";
  if (explicit === "development" || explicit === "dev") return "development";
  return env.NODE_ENV === "production" ? "production" : "development";
}

export function isStagingEnvironment(env: NodeJS.ProcessEnv = process.env): boolean {
  return getAppEnvironment(env) === "staging";
}

export function isProductionEnvironment(env: NodeJS.ProcessEnv = process.env): boolean {
  return getAppEnvironment(env) === "production";
}

export function shouldEnforceHttpsHeaders(env: NodeJS.ProcessEnv = process.env): boolean {
  if (!isProductionEnvironment(env)) return false;
  const appUrl = env.APP_URL?.trim();
  if (!appUrl) return true;
  return appUrl.startsWith("https://");
}

function normalizeOrigin(raw: string): string | null {
  const trimmed = raw.trim().replace(/\/$/, "");
  if (!trimmed) return null;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") return null;
    return parsed.origin;
  } catch {
    return null;
  }
}

export function resolveTrustedOrigins(env: NodeJS.ProcessEnv = process.env): string[] {
  const appUrl = (env.APP_URL || "http://localhost:3000").replace(/\/$/, "");
  const betterAuthUrl = (env.BETTER_AUTH_URL || appUrl).replace(/\/$/, "");
  const extraOrigins = (env.TRUSTED_ORIGINS || "")
    .split(",")
    .map(normalizeOrigin)
    .filter((value): value is string => Boolean(value));

  const devDefaults =
    env.NODE_ENV !== "production" || isStagingEnvironment(env)
      ? [
          "http://localhost:3000",
          "http://localhost:3001",
          "http://localhost:8080",
          "http://localhost:8081",
          "http://127.0.0.1:8082",
        ]
      : [];

  return Array.from(
    new Set(
      [appUrl, betterAuthUrl, ...extraOrigins, ...devDefaults]
        .map(normalizeOrigin)
        .filter((value): value is string => Boolean(value)),
    ),
  );
}

export function buildContentSecurityPolicy(opts: { upgradeInsecureRequests: boolean }): string {
  return [
    "default-src 'self'",
    "script-src 'self' 'unsafe-inline' https://www.googletagmanager.com https://www.google-analytics.com https://connect.facebook.net",
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data: blob: https://www.google-analytics.com https://www.facebook.com https://lh3.googleusercontent.com",
    "font-src 'self' data:",
    "connect-src 'self' https://www.google-analytics.com https://analytics.google.com https://www.facebook.com",
    "media-src 'self' blob:",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "frame-ancestors 'none'",
    ...(opts.upgradeInsecureRequests ? ["upgrade-insecure-requests"] : []),
  ].join("; ");
}
