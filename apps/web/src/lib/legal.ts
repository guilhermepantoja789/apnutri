export const DEFAULT_PRIVACY_PATH = "/privacidade";
export const DEFAULT_TERMS_PATH = "/termos";

export type NormalizedLegalUrl = {
  href: string;
  isExternal: boolean;
  valid: boolean;
};

const UNSAFE_CHARS_RE = /[\s\u0000-\u001F\u007F\\]/;

/**
 * Validates and normalizes a public legal URL (Privacy Policy or Terms of Use).
 * Accepts relative internal paths (starting with a single `/`) or absolute `http(s)://` URLs.
 * Rejects dangerous schemes (`javascript:`, `data:`, etc.) and protocol-relative (`//`) URLs.
 */
export function normalizePublicLegalUrl(
  raw: string | null | undefined,
  fallbackPath: string = DEFAULT_PRIVACY_PATH,
): NormalizedLegalUrl {
  const trimmed = (raw ?? "").trim();
  if (!trimmed) {
    return { href: fallbackPath, isExternal: false, valid: true };
  }

  if (UNSAFE_CHARS_RE.test(trimmed)) {
    return { href: fallbackPath, isExternal: false, valid: false };
  }

  if (trimmed.startsWith("/")) {
    if (trimmed.startsWith("//")) {
      return { href: fallbackPath, isExternal: false, valid: false };
    }
    return { href: trimmed, isExternal: false, valid: true };
  }

  try {
    const parsed = new URL(trimmed);
    if ((parsed.protocol === "https:" || parsed.protocol === "http:") && parsed.hostname) {
      return { href: trimmed, isExternal: true, valid: true };
    }
  } catch {
    // Invalid URL format; fall through to fallback
  }

  return { href: fallbackPath, isExternal: false, valid: false };
}

/**
 * Resolves a legal URL against APP_URL to produce a full copyable public URL
 * (e.g., for Google Auth Platform OAuth consent screen or Meta for Developers).
 */
export function resolveAbsolutePublicUrl(href: string, appUrl?: string | null): string {
  const trimmedHref = href.trim();
  if (/^https?:\/\//i.test(trimmedHref)) {
    return trimmedHref;
  }
  const base = (appUrl ?? "").trim().replace(/\/+$/, "");
  if (!base) {
    return trimmedHref;
  }
  const normalizedPath = trimmedHref.startsWith("/") ? trimmedHref : `/${trimmedHref}`;
  return `${base}${normalizedPath}`;
}

/**
 * Checks whether a URL is a public HTTPS URL suitable for Google OAuth / Meta verification
 * (rejects HTTP, relative paths, and localhost/loopback hosts).
 */
export function isPublicHttpsUrl(url: string): boolean {
  try {
    const parsed = new URL(url.trim());
    if (parsed.protocol !== "https:") return false;
    const host = parsed.hostname.toLowerCase();
    if (
      !host ||
      host === "localhost" ||
      host === "127.0.0.1" ||
      host === "0.0.0.0" ||
      host === "::1" ||
      host === "[::1]" ||
      host.endsWith(".local") ||
      host.endsWith(".localhost")
    ) {
      return false;
    }
    return host.includes(".");
  } catch {
    return false;
  }
}

export function isValidOptionalEmail(value: string | null | undefined): boolean {
  const trimmed = (value ?? "").trim();
  if (!trimmed) return true;
  return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(trimmed);
}

export function getAppBaseUrl(): string {
  return (process.env.APP_URL || process.env.BETTER_AUTH_URL || "").trim().replace(/\/+$/, "");
}
