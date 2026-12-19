import { createHmac, timingSafeEqual } from "crypto";

const GRAPH = "https://graph.facebook.com/v21.0";

export type WhatsAppProviderType = "meta" | "evolution" | "waha";

export type WhatsAppConfig = {
  provider?: WhatsAppProviderType;
  token: string;
  phoneNumberId: string;
  baseUrl?: string;
  instance?: string;
};

export type IncomingMessage = {
  from: string;
  name?: string;
  text?: string;
  buttonId?: string;
  buttonTitle?: string;
  imageId?: string;
  imageUrl?: string;
  documentId?: string;
  timestamp: string;
  messageId: string;
};

export function verifyWebhook(mode: string | null, token: string | null, challenge: string | null, expected: string) {
  if (mode === "subscribe" && token === expected && challenge) return challenge;
  return null;
}

export function verifyMetaSignature(
  rawBody: string | Buffer,
  signatureHeader: string | null,
  appSecret: string | undefined,
): boolean {
  if (!appSecret) return true; // not enforced when secret is not configured
  if (!signatureHeader || !signatureHeader.startsWith("sha256=")) return false;
  const provided = signatureHeader.slice("sha256=".length);
  const expected = createHmac("sha256", appSecret).update(rawBody).digest("hex");
  const a = Buffer.from(provided, "utf8");
  const b = Buffer.from(expected, "utf8");
  if (a.length !== b.length) return false;
  return timingSafeEqual(a, b);
}

export function parseIncoming(body: unknown): IncomingMessage[] {
  const out: IncomingMessage[] = [];
  const raw = body as Record<string, unknown>;

  // 1. Evolution API webhook format
  if (raw?.event === "messages.upsert" && raw?.data && typeof raw.data === "object") {
    const data = raw.data as {
      key?: { remoteJid?: string; id?: string; fromMe?: boolean };
      pushName?: string;
      messageTimestamp?: number | string;
      message?: {
        conversation?: string;
        extendedTextMessage?: { text?: string };
        imageMessage?: { caption?: string; url?: string };
      };
    };
    if (!data.key?.fromMe && data.key?.remoteJid) {
      const from = data.key.remoteJid.replace(/@.*/, "").replace(/\D/g, "");
      if (from) {
        out.push({
          from,
          name: data.pushName,
          text:
            data.message?.conversation ||
            data.message?.extendedTextMessage?.text ||
            data.message?.imageMessage?.caption,
          imageUrl: data.message?.imageMessage?.url,
          timestamp: String(data.messageTimestamp || Math.floor(Date.now() / 1000)),
          messageId: data.key.id || `evo-${Date.now()}`,
        });
      }
    }
    return out;
  }

  // 2. WAHA webhook format
  if (raw?.event === "message" && raw?.payload && typeof raw.payload === "object") {
    const p = raw.payload as {
      id?: string;
      from?: string;
      fromMe?: boolean;
      body?: string;
      timestamp?: number;
      mediaUrl?: string;
      _data?: { notifyName?: string };
    };
    if (!p.fromMe && p.from) {
      const from = p.from.replace(/@.*/, "").replace(/\D/g, "");
      if (from) {
        out.push({
          from,
          name: p._data?.notifyName,
          text: p.body,
          imageUrl: p.mediaUrl,
          timestamp: String(p.timestamp || Math.floor(Date.now() / 1000)),
          messageId: p.id || `waha-${Date.now()}`,
        });
      }
    }
    return out;
  }

  // 3. Official Meta Cloud API webhook format
  const payload = body as {
    entry?: Array<{
      changes?: Array<{
        value?: {
          contacts?: Array<{ profile?: { name?: string }; wa_id?: string }>;
          messages?: Array<{
            from: string;
            id: string;
            timestamp: string;
            type: string;
            text?: { body?: string };
            button?: { payload?: string; text?: string };
            interactive?: {
              button_reply?: { id?: string; title?: string };
              list_reply?: { id?: string; title?: string };
            };
            image?: { id?: string; caption?: string };
            document?: { id?: string };
          }>;
        };
      }>;
    }>;
  };

  for (const entry of payload.entry || []) {
    for (const change of entry.changes || []) {
      const value = change.value;
      const name = value?.contacts?.[0]?.profile?.name;
      for (const msg of value?.messages || []) {
        out.push({
          from: msg.from,
          name,
          text: msg.text?.body || msg.image?.caption,
          buttonId: msg.interactive?.button_reply?.id || msg.interactive?.list_reply?.id || msg.button?.payload,
          buttonTitle:
            msg.interactive?.button_reply?.title || msg.interactive?.list_reply?.title || msg.button?.text,
          imageId: msg.image?.id,
          documentId: msg.document?.id,
          timestamp: msg.timestamp,
          messageId: msg.id,
        });
      }
    }
  }
  return out;
}

async function graph(config: WhatsAppConfig, path: string, body: unknown) {
  const res = await fetch(`${GRAPH}/${path}`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${config.token}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify(body),
  });
  if (!res.ok) {
    const err = await res.text();
    throw new Error(`WhatsApp API ${res.status}: ${err}`);
  }
  return res.json();
}

async function evolutionPost(config: WhatsAppConfig, endpoint: string, body: unknown) {
  const base = (config.baseUrl || "http://evolution:8080").replace(/\/$/, "");
  const instance = config.instance || "apnutri";
  const res = await fetch(`${base}/${endpoint}/${encodeURIComponent(instance)}`, {
    method: "POST",
    headers: {
      apikey: config.token,
      "Content-Type": "application/json",
    },
    body: JSON.stringify(body),
  });
  if (!res.ok) {
    const err = await res.text();
    throw new Error(`Evolution API ${res.status}: ${err}`);
  }
  return res.json();
}

async function wahaPost(config: WhatsAppConfig, endpoint: string, body: unknown) {
  const base = (config.baseUrl || "http://waha:3000").replace(/\/$/, "");
  const res = await fetch(`${base}/api/${endpoint}`, {
    method: "POST",
    headers: {
      "X-Api-Key": config.token,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ session: config.instance || "default", ...(body as object) }),
  });
  if (!res.ok) {
    const err = await res.text();
    throw new Error(`WAHA API ${res.status}: ${err}`);
  }
  return res.json();
}

function formatNumberedOptions(body: string, options: { title: string; description?: string }[]): string {
  const lines = options.map((o, idx) => `${idx + 1}. ${o.title}${o.description ? ` — ${o.description}` : ""}`);
  return `${body}\n\n${lines.join("\n")}\n\nResponda com o número da opção.`;
}

export async function sendText(config: WhatsAppConfig, to: string, body: string) {
  const provider = config.provider || "meta";
  if (provider === "evolution") {
    return evolutionPost(config, "message/sendText", { number: to, text: body });
  }
  if (provider === "waha") {
    return wahaPost(config, "sendText", { chatId: `${to}@c.us`, text: body });
  }
  return graph(config, `${config.phoneNumberId}/messages`, {
    messaging_product: "whatsapp",
    to,
    type: "text",
    text: { body, preview_url: false },
  });
}

export async function sendButtons(
  config: WhatsAppConfig,
  to: string,
  body: string,
  buttons: { id: string; title: string }[],
) {
  const provider = config.provider || "meta";
  if (provider === "evolution" || provider === "waha") {
    return sendText(config, to, formatNumberedOptions(body, buttons));
  }
  const limited = buttons.slice(0, 3).map((b) => ({
    type: "reply",
    reply: { id: b.id.slice(0, 256), title: b.title.slice(0, 20) },
  }));
  return graph(config, `${config.phoneNumberId}/messages`, {
    messaging_product: "whatsapp",
    to,
    type: "interactive",
    interactive: {
      type: "button",
      body: { text: body.slice(0, 1024) },
      action: { buttons: limited },
    },
  });
}

export async function sendList(
  config: WhatsAppConfig,
  to: string,
  body: string,
  button: string,
  rows: { id: string; title: string; description?: string }[],
) {
  const provider = config.provider || "meta";
  if (provider === "evolution" || provider === "waha") {
    return sendText(config, to, formatNumberedOptions(body, rows));
  }
  return graph(config, `${config.phoneNumberId}/messages`, {
    messaging_product: "whatsapp",
    to,
    type: "interactive",
    interactive: {
      type: "list",
      body: { text: body.slice(0, 1024) },
      action: {
        button: button.slice(0, 20),
        sections: [
          {
            title: "Opções",
            rows: rows.slice(0, 10).map((r) => ({
              id: r.id.slice(0, 200),
              title: r.title.slice(0, 24),
              description: r.description?.slice(0, 72),
            })),
          },
        ],
      },
    },
  });
}

export async function sendTemplate(
  config: WhatsAppConfig,
  to: string,
  name: string,
  language: string,
  parameters: string[] = [],
  opts?: { otpButton?: boolean },
) {
  const provider = config.provider || "meta";
  if (provider === "evolution" || provider === "waha") {
    return sendText(config, to, parameters.length ? `${name}: ${parameters.join(" · ")}` : name);
  }
  const components: Array<Record<string, unknown>> = [];
  if (parameters.length > 0) {
    components.push({
      type: "body",
      parameters: parameters.map((text) => ({ type: "text", text })),
    });
  }
  if (opts?.otpButton && parameters[0]) {
    components.push({
      type: "button",
      sub_type: "url",
      index: "0",
      parameters: [{ type: "text", text: parameters[0] }],
    });
  }
  return graph(config, `${config.phoneNumberId}/messages`, {
    messaging_product: "whatsapp",
    to,
    type: "template",
    template: {
      name,
      language: { code: language },
      components,
    },
  });
}

export async function sendImageByLink(config: WhatsAppConfig, to: string, link: string, caption?: string) {
  const provider = config.provider || "meta";
  if (provider === "evolution") {
    return evolutionPost(config, "message/sendMedia", {
      number: to,
      mediatype: "image",
      media: link,
      caption: caption || "",
    });
  }
  if (provider === "waha") {
    return wahaPost(config, "sendImage", { chatId: `${to}@c.us`, file: { url: link }, caption: caption || "" });
  }
  return graph(config, `${config.phoneNumberId}/messages`, {
    messaging_product: "whatsapp",
    to,
    type: "image",
    image: { link, caption },
  });
}

export async function sendDocumentByLink(
  config: WhatsAppConfig,
  to: string,
  link: string,
  filename: string,
  caption?: string,
) {
  const provider = config.provider || "meta";
  if (provider === "evolution") {
    return evolutionPost(config, "message/sendMedia", {
      number: to,
      mediatype: "document",
      fileName: filename,
      media: link,
      caption: caption || "",
    });
  }
  if (provider === "waha") {
    return wahaPost(config, "sendFile", {
      chatId: `${to}@c.us`,
      file: { url: link, filename },
      caption: caption || "",
    });
  }
  return graph(config, `${config.phoneNumberId}/messages`, {
    messaging_product: "whatsapp",
    to,
    type: "document",
    document: { link, filename, caption },
  });
}

export async function markRead(config: WhatsAppConfig, messageId: string) {
  const provider = config.provider || "meta";
  if (provider !== "meta") return { ok: true };
  return graph(config, `${config.phoneNumberId}/messages`, {
    messaging_product: "whatsapp",
    status: "read",
    message_id: messageId,
  });
}

export function getConfigFromEnv(): WhatsAppConfig | null {
  const rawProvider = (process.env.WHATSAPP_PROVIDER || "meta").toLowerCase();
  const provider: WhatsAppProviderType =
    rawProvider === "evolution" || rawProvider === "waha" ? rawProvider : "meta";

  if (provider === "evolution") {
    const token = process.env.EVOLUTION_API_KEY;
    const baseUrl = process.env.EVOLUTION_API_URL;
    if (!token || !baseUrl) return null;
    return {
      provider: "evolution",
      token,
      baseUrl,
      instance: process.env.EVOLUTION_INSTANCE || "apnutri",
      phoneNumberId: process.env.EVOLUTION_INSTANCE || "apnutri",
    };
  }

  if (provider === "waha") {
    const token = process.env.WAHA_API_KEY;
    const baseUrl = process.env.WAHA_API_URL;
    if (!token || !baseUrl) return null;
    return {
      provider: "waha",
      token,
      baseUrl,
      instance: process.env.WAHA_SESSION || "default",
      phoneNumberId: process.env.WAHA_SESSION || "default",
    };
  }

  const token = process.env.WHATSAPP_TOKEN;
  const phoneNumberId = process.env.WHATSAPP_PHONE_NUMBER_ID;
  if (!token || !phoneNumberId) return null;
  return { provider: "meta", token, phoneNumberId };
}
