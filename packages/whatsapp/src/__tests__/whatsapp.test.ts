import { createHmac } from "crypto";
import { describe, expect, it } from "vitest";
import { parseIncoming, verifyMetaSignature, verifyProviderWebhook } from "../index";

describe("@apnutri/whatsapp provider & security", () => {
  it("validates Meta HMAC-SHA256 webhook signature (fail-closed)", () => {
    const body = '{"entry":[]}';
    const secret = "super-secret-meta-key";
    const validSig = "sha256=" + createHmac("sha256", secret).update(body).digest("hex");

    expect(verifyMetaSignature(body, validSig, secret)).toBe(true);
    expect(verifyMetaSignature(body, "sha256=deadbeef", secret)).toBe(false);
    expect(verifyMetaSignature(body, null, secret)).toBe(false);
    // Fail-closed when appSecret is missing
    expect(verifyMetaSignature(body, null, undefined)).toBe(false);
    expect(verifyMetaSignature(body, validSig, "")).toBe(false);
  });

  it("verifies Evolution and WAHA webhooks fail-closed", () => {
    const body = '{"event":"message"}';
    const wahaSecret = "waha-secret-123";
    const wahaHmac = createHmac("sha256", wahaSecret).update(body).digest("hex");

    const hdrs = (map: Record<string, string>) => ({
      get: (name: string) => map[name.toLowerCase()] ?? null,
    });

    expect(
      verifyProviderWebhook({
        provider: "evolution",
        rawBody: body,
        headers: hdrs({ "x-webhook-secret": "evo-key" }),
        evolutionWebhookSecret: "evo-key",
      }),
    ).toBe(true);
    expect(
      verifyProviderWebhook({
        provider: "evolution",
        rawBody: body,
        headers: hdrs({}),
        evolutionWebhookSecret: "evo-key",
      }),
    ).toBe(false);
    expect(
      verifyProviderWebhook({
        provider: "evolution",
        rawBody: body,
        headers: hdrs({ "x-webhook-secret": "evo-key" }),
        evolutionWebhookSecret: "",
      }),
    ).toBe(false);

    expect(
      verifyProviderWebhook({
        provider: "waha",
        rawBody: body,
        headers: hdrs({ "x-webhook-hmac": `sha256=${wahaHmac}` }),
        wahaWebhookSecret: wahaSecret,
      }),
    ).toBe(true);
    expect(
      verifyProviderWebhook({
        provider: "waha",
        rawBody: body,
        headers: hdrs({ "x-webhook-hmac": "sha256=invalid" }),
        wahaWebhookSecret: wahaSecret,
      }),
    ).toBe(false);
  });

  it("parses Evolution API and WAHA incoming payloads and rejects group/null payloads", () => {
    const evo = parseIncoming({
      event: "messages.upsert",
      data: {
        key: { remoteJid: "5511999998888@s.whatsapp.net", id: "evo-1", fromMe: false },
        pushName: "Maria",
        message: { conversation: "Quero agendar" },
      },
    });
    expect(evo).toHaveLength(1);
    expect(evo[0].from).toBe("5511999998888");
    expect(evo[0].text).toBe("Quero agendar");

    // Rejects group JID (@g.us)
    const evoGroup = parseIncoming({
      event: "messages.upsert",
      data: {
        key: { remoteJid: "120363000000@g.us", id: "evo-g", fromMe: false },
        message: { conversation: "Oi grupo" },
      },
    });
    expect(evoGroup).toHaveLength(0);

    const waha = parseIncoming({
      event: "message",
      payload: { id: "waha-1", from: "5521988887777@c.us", fromMe: false, body: "Oi nutri" },
    });
    expect(waha).toHaveLength(1);
    expect(waha[0].from).toBe("5521988887777");
    expect(waha[0].text).toBe("Oi nutri");

    // Null/invalid body does not throw
    expect(parseIncoming(null)).toEqual([]);
    expect(parseIncoming(undefined)).toEqual([]);
  });
});
