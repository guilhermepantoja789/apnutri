import { describe, expect, it } from "vitest";
import {
  DEFAULT_PRIVACY_PATH,
  DEFAULT_TERMS_PATH,
  isPublicHttpsUrl,
  isValidOptionalEmail,
  normalizePublicLegalUrl,
  resolveAbsolutePublicUrl,
} from "../lib/legal";

describe("legal URL & validation helpers", () => {
  it("normalizes internal relative paths safely", () => {
    expect(normalizePublicLegalUrl("/privacidade")).toEqual({
      href: "/privacidade",
      isExternal: false,
      valid: true,
    });
    expect(normalizePublicLegalUrl("  /termos  ", DEFAULT_TERMS_PATH)).toEqual({
      href: "/termos",
      isExternal: false,
      valid: true,
    });
    expect(normalizePublicLegalUrl("", DEFAULT_PRIVACY_PATH)).toEqual({
      href: "/privacidade",
      isExternal: false,
      valid: true,
    });
    expect(normalizePublicLegalUrl(undefined, DEFAULT_TERMS_PATH)).toEqual({
      href: "/termos",
      isExternal: false,
      valid: true,
    });
  });

  it("accepts valid external http(s) URLs", () => {
    expect(normalizePublicLegalUrl("https://clinica.com.br/politica-de-privacidade")).toEqual({
      href: "https://clinica.com.br/politica-de-privacidade",
      isExternal: true,
      valid: true,
    });
    expect(normalizePublicLegalUrl("http://example.com/privacy")).toEqual({
      href: "http://example.com/privacy",
      isExternal: true,
      valid: true,
    });
  });

  it("rejects unsafe schemes, protocol-relative URLs, and malformed values", () => {
    for (const bad of [
      "javascript:alert(1)",
      "JAVASCRIPT:alert(1)",
      "data:text/html,<h1>xss</h1>",
      "vbscript:msgbox(1)",
      "ftp://example.com/privacidade",
      "//evil.com/phish",
      "/privacidade com espaco",
      "/privacidade\\escape",
      "apenas-texto-invalido",
    ]) {
      expect(normalizePublicLegalUrl(bad, DEFAULT_PRIVACY_PATH)).toEqual({
        href: DEFAULT_PRIVACY_PATH,
        isExternal: false,
        valid: false,
      });
    }
  });

  it("resolves absolute public URLs from APP_URL", () => {
    expect(resolveAbsolutePublicUrl("/privacidade", "https://app.apnutri.com.br")).toBe(
      "https://app.apnutri.com.br/privacidade",
    );
    expect(resolveAbsolutePublicUrl("/privacidade", "https://app.apnutri.com.br///")).toBe(
      "https://app.apnutri.com.br/privacidade",
    );
    expect(resolveAbsolutePublicUrl("https://externo.com/privacidade", "https://app.apnutri.com.br")).toBe(
      "https://externo.com/privacidade",
    );
    expect(resolveAbsolutePublicUrl("/privacidade", "")).toBe("/privacidade");
  });

  it("identifies public HTTPS URLs suitable for Google OAuth and Meta", () => {
    expect(isPublicHttpsUrl("https://app.apnutri.com.br/privacidade")).toBe(true);
    expect(isPublicHttpsUrl("http://app.apnutri.com.br/privacidade")).toBe(false);
    expect(isPublicHttpsUrl("https://localhost:3000/privacidade")).toBe(false);
    expect(isPublicHttpsUrl("https://127.0.0.1/privacidade")).toBe(false);
    expect(isPublicHttpsUrl("https://apnutri.local/privacidade")).toBe(false);
    expect(isPublicHttpsUrl("/privacidade")).toBe(false);
  });

  it("validates optional contact email", () => {
    expect(isValidOptionalEmail("")).toBe(true);
    expect(isValidOptionalEmail("   ")).toBe(true);
    expect(isValidOptionalEmail(undefined)).toBe(true);
    expect(isValidOptionalEmail("privacidade@clinica.com.br")).toBe(true);
    expect(isValidOptionalEmail("invalido")).toBe(false);
    expect(isValidOptionalEmail("sem-dominio@")).toBe(false);
    expect(isValidOptionalEmail("com espaco@clinica.com")).toBe(false);
  });
});
