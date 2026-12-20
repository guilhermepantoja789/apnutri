import { createCipheriv, createDecipheriv, createHash, createHmac, randomBytes, timingSafeEqual } from "crypto";
import { lookup } from "dns/promises";
import net from "net";

const ENC_PREFIX = "enc:v1:";

function deriveKey(purpose: string): Buffer | null {
  const raw = process.env.DATA_ENCRYPTION_KEY?.trim();
  if (raw) {
    return createHmac("sha256", raw).update(`apnutri:${purpose}`).digest();
  }
  if (process.env.NODE_ENV === "production") {
    return null;
  }
  const devFallback = process.env.BETTER_AUTH_SECRET?.trim() || "apnutri-dev-only-key";
  return createHmac("sha256", devFallback).update(`apnutri:dev:${purpose}`).digest();
}

export function isEncrypted(value: string | null | undefined): boolean {
  return typeof value === "string" && value.startsWith(ENC_PREFIX);
}

/**
 * Encrypts sensitive strings (OAuth tokens, webhook secrets, push keys) using AES-256-GCM.
 * Uses DATA_ENCRYPTION_KEY in production (fail-closed if unset).
 */
export function encryptSecret(plaintext: string): string {
  if (!plaintext) return plaintext;
  if (isEncrypted(plaintext)) return plaintext;
  const key = deriveKey("field-encryption");
  if (!key) {
    throw new Error("DATA_ENCRYPTION_KEY é obrigatória em produção para cifrar segredos em repouso.");
  }
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key, iv);
  const ciphertext = Buffer.concat([cipher.update(plaintext, "utf8"), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `${ENC_PREFIX}${iv.toString("base64url")}:${tag.toString("base64url")}:${ciphertext.toString("base64url")}`;
}

/**
 * Decrypts AES-256-GCM encrypted secrets. Transparently returns legacy plaintext values
 * so existing rows remain readable until re-saved or migrated.
 */
export function decryptSecret(value: string): string {
  if (!value || !isEncrypted(value)) return value;
  const key = deriveKey("field-encryption");
  if (!key) {
    throw new Error("DATA_ENCRYPTION_KEY é obrigatória para decifrar segredos em repouso.");
  }
  const payload = value.slice(ENC_PREFIX.length);
  const parts = payload.split(":");
  if (parts.length !== 3) {
    throw new Error("Formato de segredo cifrado inválido.");
  }
  const [ivB64, tagB64, ctB64] = parts;
  const iv = Buffer.from(ivB64, "base64url");
  const tag = Buffer.from(tagB64, "base64url");
  const ct = Buffer.from(ctB64, "base64url");
  const decipher = createDecipheriv("aes-256-gcm", key, iv);
  decipher.setAuthTag(tag);
  return Buffer.concat([decipher.update(ct), decipher.final()]).toString("utf8");
}

export function encryptNullable(value: string | null | undefined): string | null {
  if (value == null || value === "") return null;
  return encryptSecret(value);
}

export function decryptNullable(value: string | null | undefined): string | null {
  if (value == null || value === "") return null;
  return decryptSecret(value);
}

/**
 * Creates a short-lived HMAC-SHA256 signed token for authenticated file downloads
 * (e.g., temporary WhatsApp attachment links, max TTL 5 min by default).
 */
export function signFileAccessToken(filePath: string, ttlSeconds = 300): string {
  const key =
    deriveKey("file-signing") ||
    createHmac("sha256", process.env.BETTER_AUTH_SECRET || "apnutri-dev-file-key")
      .update("apnutri:file-signing")
      .digest();
  const exp = Math.floor(Date.now() / 1000) + Math.min(900, Math.max(30, ttlSeconds));
  const payload = `${filePath}|${exp}`;
  const sig = createHmac("sha256", key).update(payload).digest("base64url");
  return `${exp}.${sig}`;
}

export function verifyFileAccessToken(token: string | null | undefined, expectedFilePath: string): boolean {
  if (!token) return false;
  const dot = token.indexOf(".");
  if (dot <= 0) return false;
  const expStr = token.slice(0, dot);
  const providedSig = token.slice(dot + 1);
  const exp = Number(expStr);
  if (!Number.isInteger(exp) || exp < Math.floor(Date.now() / 1000)) return false;

  const key =
    deriveKey("file-signing") ||
    createHmac("sha256", process.env.BETTER_AUTH_SECRET || "apnutri-dev-file-key")
      .update("apnutri:file-signing")
      .digest();
  const expectedSig = createHmac("sha256", key).update(`${expectedFilePath}|${exp}`).digest("base64url");
  const a = Buffer.from(providedSig, "utf8");
  const b = Buffer.from(expectedSig, "utf8");
  if (a.length !== b.length) return false;
  return timingSafeEqual(a, b);
}

/**
 * Pseudonymizes IP addresses with a keyed hash for LGPD-compliant audit logging.
 */
export function hashIp(ip: string | null | undefined): string | null {
  if (!ip) return null;
  const cleaned = ip.split(",")[0]?.trim();
  if (!cleaned) return null;
  const salt = process.env.DATA_ENCRYPTION_KEY || process.env.BETTER_AUTH_SECRET || "apnutri-audit-salt";
  return createHash("sha256").update(`${salt}:${cleaned}`).digest("hex").slice(0, 24);
}

/**
 * Strips common secret patterns (Bearer tokens, query keys, basic auth) from error messages before logging.
 */
export function sanitizeLogError(err: unknown): string {
  const raw = err instanceof Error ? err.message : String(err ?? "Erro desconhecido");
  return raw
    .replace(/Bearer\s+[A-Za-z0-9._~+/-]+=*/gi, "Bearer [REDACTED]")
    .replace(/([?&](?:key|api_key|token|access_token|refresh_token|secret)=)[^&\s]+/gi, "$1[REDACTED]")
    .replace(/(https?:\/\/)([^:@\s]+):([^@\s]+)@/gi, "$1[REDACTED]:[REDACTED]@")
    .slice(0, 300);
}

function ipv4ToInt(ip: string): number {
  const parts = ip.split(".").map(Number);
  if (parts.length !== 4 || parts.some((p) => !Number.isInteger(p) || p < 0 || p > 255)) return -1;
  return ((parts[0] << 24) | (parts[1] << 16) | (parts[2] << 8) | parts[3]) >>> 0;
}

export function isPrivateIp(ip: string): boolean {
  const trimmed = ip.trim().toLowerCase();
  if (!trimmed) return true;

  // Handle IPv4-mapped IPv6 (e.g. ::ffff:127.0.0.1)
  if (trimmed.startsWith("::ffff:")) {
    const v4 = trimmed.slice(7);
    if (net.isIPv4(v4)) return isPrivateIp(v4);
  }

  if (net.isIPv4(trimmed)) {
    const n = ipv4ToInt(trimmed);
    if (n < 0) return true;
    const first = (n >>> 24) & 0xff;
    const second = (n >>> 16) & 0xff;
    if (first === 0) return true; // 0.0.0.0/8
    if (first === 10) return true; // 10.0.0.0/8 (RFC1918)
    if (first === 100 && second >= 64 && second <= 127) return true; // 100.64.0.0/10 (CGNAT)
    if (first === 127) return true; // 127.0.0.0/8 (loopback)
    if (first === 169 && second === 254) return true; // 169.254.0.0/16 (link-local / cloud metadata)
    if (first === 172 && second >= 16 && second <= 31) return true; // 172.16.0.0/12 (RFC1918)
    if (first === 192 && second === 168) return true; // 192.168.0.0/16 (RFC1918)
    if (first === 192 && second === 0 && ((n >>> 8) & 0xff) === 2) return true; // TEST-NET-1
    if (first === 198 && (second === 18 || second === 19)) return true; // Benchmark
    if (first >= 224) return true; // Multicast / reserved
    return false;
  }

  if (net.isIPv6(trimmed)) {
    if (trimmed === "::" || trimmed === "::1") return true; // unspecified / loopback
    if (trimmed.startsWith("fc") || trimmed.startsWith("fd")) return true; // fc00::/7 ULA
    if (/^fe[89ab]/.test(trimmed)) return true; // fe80::/10 link-local
    if (trimmed.startsWith("ff")) return true; // multicast
    return false;
  }

  return true;
}

export interface SafeUrlOptions {
  allowHttp?: boolean;
  allowPrivate?: boolean;
  allowedHostPatterns?: RegExp[];
  skipDns?: boolean;
}

/**
 * Validates an outbound URL against SSRF (protocol allowlist, optional host allowlist,
 * private/loopback/metadata IP blocking via DNS resolution).
 */
export async function assertSafeUrl(rawUrl: string, opts: SafeUrlOptions = {}): Promise<URL> {
  let url: URL;
  try {
    url = new URL(rawUrl);
  } catch {
    throw new Error("URL inválida.");
  }

  if (url.username || url.password) {
    throw new Error("Credenciais embutidas na URL não são permitidas.");
  }

  const allowedProtocols = opts.allowHttp ? new Set(["https:", "http:"]) : new Set(["https:"]);
  if (!allowedProtocols.has(url.protocol)) {
    throw new Error("Apenas URLs HTTPS são permitidas.");
  }

  const hostname = url.hostname.toLowerCase().replace(/^\[|\]$/g, "");
  if (!hostname) {
    throw new Error("Host inválido.");
  }

  if (opts.allowedHostPatterns && opts.allowedHostPatterns.length > 0) {
    const matched = opts.allowedHostPatterns.some((rx) => rx.test(hostname));
    if (!matched) {
      throw new Error(`Host não autorizado: ${hostname}`);
    }
  }

  if (!opts.allowPrivate) {
    if (
      hostname === "localhost" ||
      hostname.endsWith(".localhost") ||
      hostname.endsWith(".local") ||
      hostname.endsWith(".internal") ||
      hostname === "metadata.google.internal"
    ) {
      throw new Error("Acesso a hosts internos/locais não é permitido.");
    }

    if (net.isIP(hostname)) {
      if (isPrivateIp(hostname)) {
        throw new Error("Acesso a endereços IP privados ou de metadados não é permitido.");
      }
      return url;
    }

    if (!opts.skipDns) {
      const addresses = await lookup(hostname, { all: true }).catch(() => []);
      if (addresses.length === 0) {
        throw new Error("Não foi possível resolver o host informado.");
      }
      for (const addr of addresses) {
        if (isPrivateIp(addr.address)) {
          throw new Error("O host informado resolve para endereço privado/interno bloqueado.");
        }
      }
    }
  }

  return url;
}
