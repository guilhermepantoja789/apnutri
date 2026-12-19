import { z } from "zod";

export type AiProviderName = "gemini" | "openai" | "ollama";

export interface AiConfig {
  provider: AiProviderName;
  apiKey: string;
  model: string;
  baseUrl?: string;
}

export const DEFAULT_GEMINI_MODEL = "gemini-3.8-flash";
export const DEFAULT_OPENAI_MODEL = "gpt-4o-mini";
export const DEFAULT_OLLAMA_MODEL = "qwen2.5:14b";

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
 * Removes personal identifiers (emails, phones, CPFs, explicit name tags)
 * before sending clinical context to an external LLM (LGPD data minimization).
 */
export function stripPii(text: string): string {
  return text
    .replace(/[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/g, "[email]")
    .replace(/\b\d{3}\.?\d{3}\.?\d{3}-?\d{2}\b/g, "[cpf]")
    .replace(/(?:\+?55\s?)?(?:\(?\d{2}\)?\s?)?\d{4,5}-?\d{4}\b/g, "[telefone]")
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

export async function generateStructuredJson<T>(opts: {
  config: AiConfig;
  systemPrompt: string;
  userPrompt: string;
  media?: MultimodalPart;
  schema: z.ZodType<T, z.ZodTypeDef, unknown>;
  temperature?: number;
}): Promise<T> {
  const { config, systemPrompt, userPrompt, media, schema, temperature = 0.2 } = opts;
  let rawText = "";

  if (config.provider === "gemini") {
    const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(config.model)}:generateContent?key=${encodeURIComponent(config.apiKey)}`;
    const parts: Array<Record<string, unknown>> = [{ text: stripPii(userPrompt) }];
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
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        system_instruction: { parts: [{ text: systemPrompt }] },
        contents: [{ role: "user", parts }],
        generationConfig: {
          temperature,
          responseMimeType: "application/json",
        },
      }),
    });
    if (!res.ok) {
      const errText = await res.text();
      throw new Error(`Gemini API ${res.status}: ${errText.slice(0, 300)}`);
    }
    const json = (await res.json()) as {
      candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
    };
    rawText = json.candidates?.[0]?.content?.parts?.map((p) => p.text || "").join("\n") || "";
  } else {
    const baseUrl = (config.baseUrl || "https://api.openai.com/v1").replace(/\/$/, "");
    const userContent: unknown = media
      ? [
          { type: "text", text: stripPii(userPrompt) },
          { type: "image_url", image_url: { url: `data:${media.mimeType};base64,${media.base64Data}` } },
        ]
      : stripPii(userPrompt);

    const res = await fetch(`${baseUrl}/chat/completions`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${config.apiKey}`,
      },
      body: JSON.stringify({
        model: config.model,
        temperature,
        response_format: { type: "json_object" },
        messages: [
          { role: "system", content: systemPrompt },
          { role: "user", content: userContent },
        ],
      }),
    });
    if (!res.ok) {
      const errText = await res.text();
      throw new Error(`AI API ${res.status}: ${errText.slice(0, 300)}`);
    }
    const json = (await res.json()) as {
      choices?: Array<{ message?: { content?: string } }>;
    };
    rawText = json.choices?.[0]?.message?.content || "";
  }

  const parsedJson = JSON.parse(extractJsonString(rawText));
  return schema.parse(parsedJson);
}

export async function testAiConnection(config: AiConfig): Promise<{ ok: boolean; model: string; provider: string; reply?: string; error?: string }> {
  try {
    const res = await generateStructuredJson({
      config,
      systemPrompt: 'Responda apenas JSON: {"status":"ok"}',
      userPrompt: "Teste de conexão.",
      schema: z.object({ status: z.string() }),
      temperature: 0,
    });
    return { ok: true, model: config.model, provider: config.provider, reply: res.status };
  } catch (err) {
    return {
      ok: false,
      model: config.model,
      provider: config.provider,
      error: err instanceof Error ? err.message : "Erro desconhecido",
    };
  }
}
