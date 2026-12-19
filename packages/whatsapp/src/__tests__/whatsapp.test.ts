import { createHmac } from "crypto";
import { describe, expect, it } from "vitest";
import { parseIncoming, verifyMetaSignature } from "../index";

describe("@apnutri/whatsapp provider & security", () => {
  it("validates Meta HMAC-SHA256 webhook signature", () => {
    const body = '{"entry":[]}';
    const secret = "super-secret-meta-key";
    const validSig = "sha256=" + createHmac("sha256", secret).update(body).digest("hex");

    expect(verifyMetaSignature(body, validSig, secret)).toBe(true);
    expect(verifyMetaSignature(body, "sha256=deadbeef", secret)).toBe(false);
    expect(verifyMetaSignature(body, null, secret)).toBe(false);
    expect(verifyMetaSignature(body, null, undefined)).toBe(true);
  });

  it("parses Evolution API and WAHA incoming payloads alongside Meta Cloud API", () => {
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

    const waha = parseIncoming({
      event: "message",
      payload: { id: "waha-1", from: "5521988887777@c.us", fromMe: false, body: "Oi nutri" },
    });
    expect(waha).toHaveLength(1);
    expect(waha[0].from).toBe("5521988887777");
    expect(waha[0].text).toBe("Oi nutri");
  });
});
