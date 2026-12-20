import { createHmac, timingSafeEqual } from "crypto";

const GRAPH = "https://graph.facebook.com/v21.0";
const DEFAULT_TIMEOUT_MS = 15_000;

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

function safeEqual(a: string, b: string): boolean {
  const bufA = Buffer.from(a, "utf8");
  const bufB = Buffer.from(b, "utf8");
  if (bufA.length !== bufB.length) return false;
  return timingSafeEqual(bufA, bufB);
}

function normalizeRecipient(to: string): string {
  const digits = to.replace(/\D/g, "");
  if (digits.length < 8 || digits.length > 16) {
    throw new Error("Número de telefone WhatsApp inválido.");
  }
  return digits;
}

function assertHttpsLink(link: string) {
  let u: URL;
  try {
    u = new URL(link);
  } catch {
    throw new Error("Link de mídia WhatsApp inválido.");
  }
  if (u.protocol !== "https:" && process.env.NODE_ENV === "production") {
    throw new Error("Links de mídia WhatsApp devem usar HTTPS em produção.");
  }
}

export function verifyWebhook(mode: string | null, token: string | null, challenge: string | null, expected: string) {
  if (!expected || !token || !challenge) return null;
  if (mode === "subscribe" && safeEqual(token, expected)) return challenge;
  return null;
}

/**
 * Fail-closed HMAC-SHA256 verification for Meta WhatsApp Cloud API webhooks.
 */
export function verifyMetaSignature(
  rawBody: string | Buffer,
  signatureHeader: string | null,
  appSecret: string | undefined,
): boolean {
  if (!appSecret) return false;
  if (!signatureHeader || !signatureHeader.startsWith("sha256=")) return false;
  const provided = signatureHeader.slice("sha256=".length);
  const expected = createHmac("sha256", appSecret).update(rawBody).digest("hex");
  return safeEqual(provided, expected);
}

/**
 * Unified fail-closed webhook authentication across Meta, Evolution API, and WAHA.
 */
export function verifyProviderWebhook(opts: {
  provider: WhatsAppProviderType;
  rawBody: string | Buffer;
  headers: { get(name: string): string | null };
  metaAppSecret?: string;
  evolutionWebhookSecret?: string;
  wahaWebhookSecret?: string;
}): boolean {
  if (opts.provider === "meta") {
    return verifyMetaSignature(opts.rawBody, opts.headers.get("x-hub-signature-256"), opts.metaAppSecret);
  }

  if (opts.provider === "evolution") {
    const secret = opts.evolutionWebhookSecret?.trim();
    if (!secret) return false;
    const provided = opts.headers.get("x-webhook-secret") || opts.headers.get("apikey") || "";
    if (!provided) return false;
    return safeEqual(provided, secret);
  }

  if (opts.provider === "waha") {
    const secret = opts.wahaWebhookSecret?.trim();
    if (!secret) return false;
    const hmacHeader = opts.headers.get("x-webhook-hmac");
    if (hmacHeader) {
      const normalized = hmacHeader.startsWith("sha256=") ? hmacHeader.slice(7) : hmacHeader;
      const expected = createHmac("sha256", secret).update(opts.rawBody).digest("hex");
      return safeEqual(normalized, expected);
    }
    const plainHeader = opts.headers.get("x-webhook-secret") || opts.headers.get("x-api-key") || "";
    if (!plainHeader) return false;
    return safeEqual(plainHeader, secret);
  }

  return false;
}

function isDirectUserJid(jid: string | undefined): boolean {
  if (!jid) return false;
  if (jid.endsWith("@g.us") || jid.endsWith("@broadcast") || jid === "status@broadcast" || jid.endsWith("@newsletter")) {
    return false;
  }
  return true;
}

export function parseIncoming(body: unknown, provider?: WhatsAppProviderType): IncomingMessage[] {
  const out: IncomingMessage[] = [];
  if (!body || typeof body !== "object") return out;
  const raw = body as Record<string, unknown>;

  // 1. Evolution API webhook format
  if ((!provider || provider === "evolution") && raw.event === "messages.upsert" && raw.data && typeof raw.data === "object") {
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
    if (!data.key?.fromMe && isDirectUserJid(data.key?.remoteJid)) {
      const from = data.key!.remoteJid!.replace(/@.*/, "").replace(/\D/g, "");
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
          messageId: data.key!.id || `evo-${Date.now()}`,
        });
      }
    }
    return out;
  }

  // 2. WAHA webhook format
  if ((!provider || provider === "waha") && raw.event === "message" && raw.payload && typeof raw.payload === "object") {
    const p = raw.payload as {
      id?: string;
      from?: string;
      fromMe?: boolean;
      body?: string;
      timestamp?: number;
      mediaUrl?: string;
      _data?: { notifyName?: string };
    };
    if (!p.fromMe && isDirectUserJid(p.from)) {
      const from = p.from!.replace(/@.*/, "").replace(/\D/g, "");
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

  if (provider && provider !== "meta") return out;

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
        const from = String(msg.from || "").replace(/\D/g, "");
        if (!from) continue;
        out.push({
          from,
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

async function fetchJsonWithTimeout(url: string, init: RequestInit, label: string, timeoutMs = DEFAULT_TIMEOUT_MS) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, { ...init, signal: controller.signal, redirect: "error" });
    if (!res.ok) {
      const err = (await res.text()).slice(0, 300);
      throw new Error(`${label} ${res.status}: ${err}`);
    }
    return res.json();
  } finally {
    clearTimeout(timer);
  }
}

async function graph(config: WhatsAppConfig, path: string, body: unknown) {
  return fetchJsonWithTimeout(
    `${GRAPH}/${path}`,
    {
      method: "POST",
      headers: {
        Authorization: `Bearer ${config.token}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify(body),
    },
    "WhatsApp API",
  );
}

function validateSelfHostedBaseUrl(raw: string, fallback: string): string {
  const value = (raw || fallback).replace(/\/$/, "");
  let u: URL;
  try {
    u = new URL(value);
  } catch {
    throw new Error("URL do provedor WhatsApp inválida.");
  }
  if (u.protocol !== "https:" && u.protocol !== "http:") {
    throw new Error("Protocolo inválido para provedor WhatsApp.");
  }
  if (u.username || u.password) {
    throw new Error("Credenciais embutidas na URL do provedor WhatsApp não são permitidas.");
  }
  return value;
}

async function evolutionPost(config: WhatsAppConfig, endpoint: string, body: unknown) {
  const base = validateSelfHostedBaseUrl(config.baseUrl || "", "http://evolution:8080");
  const instance = config.instance || "apnutri";
  return fetchJsonWithTimeout(
    `${base}/${endpoint}/${encodeURIComponent(instance)}`,
    {
      method: "POST",
      headers: {
        apikey: config.token,
        "Content-Type": "application/json",
      },
      body: JSON.stringify(body),
    },
    "Evolution API",
  );
}

async function wahaPost(config: WhatsAppConfig, endpoint: string, body: unknown) {
  const base = validateSelfHostedBaseUrl(config.baseUrl || "", "http://waha:3000");
  return fetchJsonWithTimeout(
    `${base}/api/${endpoint}`,
    {
      method: "POST",
      headers: {
        "X-Api-Key": config.token,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ session: config.instance || "default", ...(body as object) }),
    },
    "WAHA API",
  );
}

function formatNumberedOptions(body: string, options: { title: string; description?: string }[]): string {
  const lines = options.map((o, idx) => `${idx + 1}. ${o.title}${o.description ? ` — ${o.description}` : ""}`);
  return `${body}\n\n${lines.join("\n")}\n\nResponda com o número da opção.`;
}

function phonePath(config: WhatsAppConfig) {
  return `${encodeURIComponent(config.phoneNumberId)}/messages`;
}

export async function sendText(config: WhatsAppConfig, to: string, body: string) {
  const recipient = normalizeRecipient(to);
  const provider = config.provider || "meta";
  if (provider === "evolution") {
    return evolutionPost(config, "message/sendText", { number: recipient, text: body });
  }
  if (provider === "waha") {
    return wahaPost(config, "sendText", { chatId: `${recipient}@c.us`, text: body });
  }
  return graph(config, phonePath(config), {
    messaging_product: "whatsapp",
    to: recipient,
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
  const recipient = normalizeRecipient(to);
  const provider = config.provider || "meta";
  if (provider === "evolution" || provider === "waha") {
    return sendText(config, recipient, formatNumberedOptions(body, buttons));
  }
  const limited = buttons.slice(0, 3).map((b) => ({
    type: "reply",
    reply: { id: b.id.slice(0, 256), title: b.title.slice(0, 20) },
  }));
  return graph(config, phonePath(config), {
    messaging_product: "whatsapp",
    to: recipient,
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
  const recipient = normalizeRecipient(to);
  const provider = config.provider || "meta";
  if (provider === "evolution" || provider === "waha") {
    return sendText(config, recipient, formatNumberedOptions(body, rows));
  }
  return graph(config, phonePath(config), {
    messaging_product: "whatsapp",
    to: recipient,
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
  const recipient = normalizeRecipient(to);
  const provider = config.provider || "meta";
  if (provider === "evolution" || provider === "waha") {
    return sendText(config, recipient, parameters.length ? `${name}: ${parameters.join(" · ")}` : name);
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
  return graph(config, phonePath(config), {
    messaging_product: "whatsapp",
    to: recipient,
    type: "template",
    template: {
      name,
      language: { code: language },
      components,
    },
  });
}

export async function sendImageByLink(config: WhatsAppConfig, to: string, link: string, caption?: string) {
  const recipient = normalizeRecipient(to);
  assertHttpsLink(link);
  const provider = config.provider || "meta";
  if (provider === "evolution") {
    return evolutionPost(config, "message/sendMedia", {
      number: recipient,
      mediatype: "image",
      media: link,
      caption: caption || "",
    });
  }
  if (provider === "waha") {
    return wahaPost(config, "sendImage", { chatId: `${recipient}@c.us`, file: { url: link }, caption: caption || "" });
  }
  return graph(config, phonePath(config), {
    messaging_product: "whatsapp",
    to: recipient,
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
  const recipient = normalizeRecipient(to);
  assertHttpsLink(link);
  const provider = config.provider || "meta";
  if (provider === "evolution") {
    return evolutionPost(config, "message/sendMedia", {
      number: recipient,
      mediatype: "document",
      fileName: filename,
      media: link,
      caption: caption || "",
    });
  }
  if (provider === "waha") {
    return wahaPost(config, "sendFile", {
      chatId: `${recipient}@c.us`,
      file: { url: link, filename },
      caption: caption || "",
    });
  }
  return graph(config, phonePath(config), {
    messaging_product: "whatsapp",
    to: recipient,
    type: "document",
    document: { link, filename, caption },
  });
}

/**
 * Uploads binary media directly to Meta WhatsApp Cloud API so clinical PDFs/documents
 * never need to be exposed via public URLs.
 */
export async function uploadMetaMedia(
  config: WhatsAppConfig,
  buffer: Buffer,
  mimeType: string,
  filename: string,
): Promise<string> {
  const form = new FormData();
  form.append("messaging_product", "whatsapp");
  form.append("type", mimeType);
  form.append("file", new Blob([new Uint8Array(buffer)], { type: mimeType }), filename);

  const json = (await fetchJsonWithTimeout(
    `${GRAPH}/${encodeURIComponent(config.phoneNumberId)}/media`,
    {
      method: "POST",
      headers: { Authorization: `Bearer ${config.token}` },
      body: form,
    },
    "WhatsApp Media Upload",
    30_000,
  )) as { id?: string };

  if (!json.id) {
    throw new Error("Meta Media Upload não retornou media_id.");
  }
  return json.id;
}

export async function sendDocumentByMediaId(
  config: WhatsAppConfig,
  to: string,
  mediaId: string,
  filename: string,
  caption?: string,
) {
  const recipient = normalizeRecipient(to);
  return graph(config, phonePath(config), {
    messaging_product: "whatsapp",
    to: recipient,
    type: "document",
    document: { id: mediaId, filename, caption },
  });
}

export async function markRead(config: WhatsAppConfig, messageId: string) {
  const provider = config.provider || "meta";
  if (provider !== "meta") return { ok: true };
  return graph(config, phonePath(config), {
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
