import { z } from "zod";

export type AiProviderName = "gemini" | "openai" | "ollama";

export interface AiConfig {
  provider: AiProviderName;
  apiKey: string;
  model: string;
  baseUrl?: string;
}

export const DEFAULT_GEMINI_MODEL = "gemini-2.5-flash";
export const DEFAULT_OPENAI_MODEL = "gpt-4o-mini";
export const DEFAULT_OLLAMA_MODEL = "qwen2.5:14b";

const DEFAULT_TIMEOUT_MS = Math.min(
  60_000,
  Math.max(5_000, Number.parseInt(process.env.AI_TIMEOUT_MS || "25000", 10) || 25_000),
);
const DEFAULT_MAX_OUTPUT_TOKENS = 4096;

export function getAiConfigFromEnv(): AiConfig | null {
  const rawProvider = (process.env.AI_PROVIDER || "gemini").toLowerCase();
  const provider: AiProviderName =
    rawProvider === "openai" || rawProvider === "ollama" ? rawProvider : "gemini";

  const apiKey =
    process.env.AI_API_KEY ||
    (provider === "gemini" ? process.env.GEMINI_API_KEY : undefined) ||
    (provider === "openai" ? process.env.OPENAI_API_KEY : undefined) ||
    (provider === "ollama" ? "ollama" : "");

  if (!apiKey) return null;

  const model =
    process.env.AI_MODEL ||
    (provider === "gemini"
      ? DEFAULT_GEMINI_MODEL
      : provider === "openai"
        ? DEFAULT_OPENAI_MODEL
        : DEFAULT_OLLAMA_MODEL);

  const baseUrl =
    process.env.AI_BASE_URL ||
    (provider === "ollama" ? "http://127.0.0.1:11434/v1" : undefined);

  return { provider, apiKey, model, baseUrl };
}

/**
 * Validates AI provider baseUrl to prevent SSRF and plaintext remote transmission.
 * HTTP is permitted only for local Ollama hosts (127.0.0.1, localhost, ollama, host.docker.internal).
 */
export function validateAiBaseUrl(provider: AiProviderName, rawUrl: string): string {
  let url: URL;
  try {
    url = new URL(rawUrl);
  } catch {
    throw new Error("AI_BASE_URL inválida.");
  }
  if (url.username || url.password) {
    throw new Error("Credenciais na AI_BASE_URL não são permitidas.");
  }
  const host = url.hostname.toLowerCase();
  const isLocalOllamaHost =
    provider === "ollama" &&
    (host === "127.0.0.1" || host === "localhost" || host === "::1" || host === "ollama" || host === "host.docker.internal");

  if (url.protocol !== "https:" && !isLocalOllamaHost) {
    throw new Error("AI_BASE_URL remota deve usar HTTPS.");
  }
  if (!isLocalOllamaHost && (host === "169.254.169.254" || host === "metadata.google.internal")) {
    throw new Error("AI_BASE_URL aponta para endereço bloqueado.");
  }
  return url.toString().replace(/\/$/, "");
}

/**
 * Removes personal identifiers (emails, CPFs, RGs, CNS, CEPs, DOBs, labeled names, phones)
 * before sending clinical context to an external LLM (LGPD Art. 6 III & Art. 11 minimization).
 */
export function stripPii(text: string): string {
  return text
    .replace(/[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/g, "[email]")
    .replace(/\b\d{3}\.?\d{3}\.?\d{3}-\d{2}\b/g, "[cpf]")
    .replace(/\b\d{11}\b(?=\s|$|[,.;)\]}])/g, (m) => {
      // Avoid redacting non-CPF IDs unless formatted as 11-digit standalone number
      return /^\d{11}$/.test(m) ? "[cpf]" : m;
    })
    .replace(/\b\d{3}\s?\d{4}\s?\d{4}\s?\d{4}\b/g, "[cns]")
    .replace(/\bRG\s*[:#-]?\s*[0-9A-Za-z.\-]{5,14}\b/gi, "RG: [rg]")
    .replace(/\bCEP\s*[:#-]?\s*\d{5}-?\d{3}\b/gi, "CEP: [cep]")
    .replace(/\b(?:nasc(?:imento|\.)?|d\.?n\.?)\s*[:#-]?\s*\d{2}[/-]\d{2}[/-]\d{2,4}\b/gi, "[data_nascimento]")
    .replace(
      /\b(paciente|nome(?:\s+completo)?|cliente)\s*[:=-]\s*([A-ZÀ-Ý][a-zà-ý]+(?:\s+(?:de|da|do|dos|das|e|[A-ZÀ-Ý][a-zà-ý]+)){0,4})/gi,
      "$1: [nome]",
    )
    .replace(/(?:\+55\s?|\(\d{2}\)\s?)\d{4,5}-\d{4}\b/g, "[telefone]")
    .replace(/(?:\+55\s?|\(\d{2}\)\s?)9\d{8}\b/g, "[telefone]")
    .replace(/\b\d{2}\s+9\d{4}-?\d{4}\b/g, "[telefone]")
    .replace(/\b\d{4,5}-\d{4}\b/g, "[telefone]")
    .trim();
}

export interface MultimodalPart {
  mimeType: string;
  base64Data: string;
}

function extractJsonString(raw: string): string {
  const trimmed = raw.trim();
  const fence = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
  if (fence?.[1]) return fence[1].trim();
  const firstBrace = trimmed.indexOf("{");
  const lastBrace = trimmed.lastIndexOf("}");
  if (firstBrace !== -1 && lastBrace > firstBrace) {
    return trimmed.slice(firstBrace, lastBrace + 1);
  }
  return trimmed;
}

function sanitizeUpstreamError(prefix: string, status: number, body: string): Error {
  const cleaned = body
    .replace(/Bearer\s+[A-Za-z0-9._~+/-]+=*/gi, "Bearer [REDACTED]")
    .replace(/([?&]key=)[^&\s"]+/gi, "$1[REDACTED]")
    .slice(0, 200);
  return new Error(`${prefix} ${status}: ${cleaned}`);
}

export async function generateStructuredJson<T>(opts: {
  config: AiConfig;
  systemPrompt: string;
  userPrompt: string;
  media?: MultimodalPart;
  schema: z.ZodType<T, z.ZodTypeDef, unknown>;
  temperature?: number;
  timeoutMs?: number;
  maxOutputTokens?: number;
}): Promise<T> {
  const {
    config,
    systemPrompt,
    userPrompt,
    media,
    schema,
    temperature = 0.2,
    timeoutMs = DEFAULT_TIMEOUT_MS,
    maxOutputTokens = DEFAULT_MAX_OUTPUT_TOKENS,
  } = opts;
  let rawText = "";

  const safeSystemPrompt = stripPii(systemPrompt);
  const safeUserPrompt = stripPii(userPrompt);

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  try {
    if (config.provider === "gemini") {
      const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(config.model)}:generateContent`;
      const parts: Array<Record<string, unknown>> = [{ text: safeUserPrompt }];
      if (media) {
        parts.push({
          inline_data: {
            mime_type: media.mimeType,
            data: media.base64Data,
          },
        });
      }
      const res = await fetch(endpoint, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-goog-api-key": config.apiKey,
        },
        body: JSON.stringify({
          system_instruction: { parts: [{ text: safeSystemPrompt }] },
          contents: [{ role: "user", parts }],
          generationConfig: {
            temperature,
            maxOutputTokens,
            responseMimeType: "application/json",
          },
        }),
        signal: controller.signal,
        redirect: "error",
      });
      if (!res.ok) {
        const errText = await res.text();
        throw sanitizeUpstreamError("Gemini API", res.status, errText);
      }
      const json = (await res.json()) as {
        candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
      };
      rawText = json.candidates?.[0]?.content?.parts?.map((p) => p.text || "").join("\n") || "";
    } else {
      const baseUrl = validateAiBaseUrl(config.provider, config.baseUrl || "https://api.openai.com/v1");
      if (media && media.mimeType === "application/pdf") {
        throw new Error(
          "Envio direto de PDF não é suportado pelo endpoint chat/completions de imagens. Utilize imagem anonimizada ou provedor compatível.",
        );
      }
      const userContent: unknown = media
        ? [
            { type: "text", text: safeUserPrompt },
            { type: "image_url", image_url: { url: `data:${media.mimeType};base64,${media.base64Data}` } },
          ]
        : safeUserPrompt;

      const res = await fetch(`${baseUrl}/chat/completions`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${config.apiKey}`,
        },
        body: JSON.stringify({
          model: config.model,
          temperature,
          max_tokens: maxOutputTokens,
          response_format: { type: "json_object" },
          messages: [
            { role: "system", content: safeSystemPrompt },
            { role: "user", content: userContent },
          ],
        }),
        signal: controller.signal,
        redirect: "error",
      });
      if (!res.ok) {
        const errText = await res.text();
        throw sanitizeUpstreamError("AI API", res.status, errText);
      }
      const json = (await res.json()) as {
        choices?: Array<{ message?: { content?: string } }>;
      };
      rawText = json.choices?.[0]?.message?.content || "";
    }
  } finally {
    clearTimeout(timer);
  }

  const parsedJson = JSON.parse(extractJsonString(rawText));
  return schema.parse(parsedJson);
}

/**
 * Streams incremental text chunks from Gemini, OpenAI, or local Ollama as a Web ReadableStream
 * with PII stripping and an explicit request timeout so HTTP routes stay responsive.
 */
export async function streamTextResponse(opts: {
  config: AiConfig;
  systemPrompt: string;
  userPrompt: string;
  temperature?: number;
  timeoutMs?: number;
  maxOutputTokens?: number;
}): Promise<ReadableStream<string>> {
  const {
    config,
    systemPrompt,
    userPrompt,
    temperature = 0.3,
    timeoutMs = DEFAULT_TIMEOUT_MS,
    maxOutputTokens = DEFAULT_MAX_OUTPUT_TOKENS,
  } = opts;

  const safeSystemPrompt = stripPii(systemPrompt);
  const safeUserPrompt = stripPii(userPrompt);
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  let res: Response;
  try {
    if (config.provider === "gemini") {
      const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(config.model)}:streamGenerateContent?alt=sse`;
      res = await fetch(endpoint, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-goog-api-key": config.apiKey,
        },
        body: JSON.stringify({
          system_instruction: { parts: [{ text: safeSystemPrompt }] },
          contents: [{ role: "user", parts: [{ text: safeUserPrompt }] }],
          generationConfig: { temperature, maxOutputTokens },
        }),
        signal: controller.signal,
        redirect: "error",
      });
    } else {
      const baseUrl = validateAiBaseUrl(config.provider, config.baseUrl || "https://api.openai.com/v1");
      res = await fetch(`${baseUrl}/chat/completions`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${config.apiKey}`,
        },
        body: JSON.stringify({
          model: config.model,
          temperature,
          max_tokens: maxOutputTokens,
          stream: true,
          messages: [
            { role: "system", content: safeSystemPrompt },
            { role: "user", content: safeUserPrompt },
          ],
        }),
        signal: controller.signal,
        redirect: "error",
      });
    }
  } catch (err) {
    clearTimeout(timer);
    throw err;
  }

  if (!res.ok || !res.body) {
    clearTimeout(timer);
    const errText = await res.text().catch(() => "");
    throw sanitizeUpstreamError(config.provider === "gemini" ? "Gemini API" : "AI API", res.status, errText);
  }

  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";

  return new ReadableStream<string>({
    async pull(streamController) {
      try {
        while (true) {
          const { done, value } = await reader.read();
          if (done) {
            clearTimeout(timer);
            streamController.close();
            return;
          }
          buffer += decoder.decode(value, { stream: true });
          const lines = buffer.split("\n");
          buffer = lines.pop() || "";

          for (const rawLine of lines) {
            const line = rawLine.trim();
            if (!line.startsWith("data:")) continue;
            const payload = line.slice(5).trim();
            if (!payload || payload === "[DONE]") continue;
            try {
              const parsed = JSON.parse(payload) as {
                candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
                choices?: Array<{ delta?: { content?: string } }>;
              };
              const chunk =
                config.provider === "gemini"
                  ? parsed.candidates?.[0]?.content?.parts?.map((p) => p.text || "").join("") || ""
                  : parsed.choices?.[0]?.delta?.content || "";
              if (chunk) {
                streamController.enqueue(chunk);
                return;
              }
            } catch {
              // Ignore partial/malformed SSE frames
            }
          }
        }
      } catch (err) {
        clearTimeout(timer);
        streamController.error(err);
      }
    },
    cancel() {
      clearTimeout(timer);
      controller.abort();
      void reader.cancel().catch(() => null);
    },
  });
}

export async function testAiConnection(
  config: AiConfig,
): Promise<{ ok: boolean; model: string; provider: string; reply?: string; error?: string }> {
  try {
    const res = await generateStructuredJson({
      config,
      systemPrompt: 'Responda apenas JSON: {"status":"ok"}',
      userPrompt: "Teste de conexão.",
      schema: z.object({ status: z.string().max(32) }),
      temperature: 0,
      timeoutMs: 15_000,
      maxOutputTokens: 64,
    });
    return { ok: true, model: config.model, provider: config.provider, reply: res.status };
  } catch (err) {
    return {
      ok: false,
      model: config.model,
      provider: config.provider,
      error: err instanceof Error ? err.message.slice(0, 200) : "Erro desconhecido",
    };
  }
}
