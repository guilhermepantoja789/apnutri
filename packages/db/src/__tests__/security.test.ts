import { describe, expect, it } from "vitest";
import {
  assertSafeUrl,
  buildPixPayload,
  decryptSecret,
  encryptSecret,
  isEncrypted,
  isPrivateIp,
  newTxid,
  sanitizeLogError,
  signFileAccessToken,
  verifyFileAccessToken,
} from "../index";

describe("@apnutri/db security & LGPD primitives", () => {
  it("encrypts and decrypts secrets with AES-256-GCM and supports legacy plaintext read", () => {
    process.env.DATA_ENCRYPTION_KEY = "unit-test-encryption-key-32-bytes-minimum";
    const plain = "ya29.secret-oauth-refresh-token";
    const enc = encryptSecret(plain);

    expect(isEncrypted(enc)).toBe(true);
    expect(enc).not.toContain(plain);
    expect(decryptSecret(enc)).toBe(plain);
    // Idempotent if already encrypted
    expect(encryptSecret(enc)).toBe(enc);
    // Legacy plaintext remains readable
    expect(decryptSecret("legacy-plain-value")).toBe("legacy-plain-value");
  });

  it("blocks private, loopback, link-local metadata, and IPv4-mapped IPv6 addresses", async () => {
    expect(isPrivateIp("127.0.0.1")).toBe(true);
    expect(isPrivateIp("10.0.0.5")).toBe(true);
    expect(isPrivateIp("172.16.0.1")).toBe(true);
    expect(isPrivateIp("192.168.1.10")).toBe(true);
    expect(isPrivateIp("169.254.169.254")).toBe(true);
    expect(isPrivateIp("::1")).toBe(true);
    expect(isPrivateIp("::ffff:127.0.0.1")).toBe(true);
    expect(isPrivateIp("8.8.8.8")).toBe(false);

    await expect(assertSafeUrl("http://169.254.169.254/latest/meta-data", { allowHttp: true })).rejects.toThrow();
    await expect(assertSafeUrl("https://127.0.0.1/admin")).rejects.toThrow();
    await expect(assertSafeUrl("https://localhost/secret")).rejects.toThrow();
    await expect(assertSafeUrl("http://example.com/hook", { skipDns: true })).rejects.toThrow(/HTTPS/);
    const ok = await assertSafeUrl("https://8.8.8.8/hook", { skipDns: true });
    expect(ok.hostname).toBe("8.8.8.8");
  });

  it("issues and validates short-lived signed file access tokens bound to path", () => {
    const token = signFileAccessToken("plans/abcdef1234567890abcdef12.pdf", 120);
    expect(verifyFileAccessToken(token, "plans/abcdef1234567890abcdef12.pdf")).toBe(true);
    expect(verifyFileAccessToken(token, "plans/other.pdf")).toBe(false);
    expect(verifyFileAccessToken("1.invalid", "plans/abcdef1234567890abcdef12.pdf")).toBe(false);
  });

  it("sanitizes Bearer tokens and query keys from log errors", () => {
    const msg = sanitizeLogError(new Error("GET https://api.example.com?key=secret123 failed Authorization: Bearer abc.def.ghi"));
    expect(msg).not.toContain("secret123");
    expect(msg).not.toContain("abc.def.ghi");
    expect(msg).toContain("[REDACTED]");
  });

  it("validates Pix EMV TLV limits and generates high-entropy txid", () => {
    const payload = buildPixPayload({
      key: "nutri@clinica.com.br",
      merchantName: "Clinica Apnutri",
      merchantCity: "Sao Paulo",
      amount: 250,
      txid: newTxid(),
    });
    expect(payload).toContain("010211");
    expect(() =>
      buildPixPayload({
        key: "x".repeat(80),
        merchantName: "Clinica",
        merchantCity: "SP",
      }),
    ).toThrow(/77/);
    expect(newTxid()).not.toBe(newTxid());
  });
});
