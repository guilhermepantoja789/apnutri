import { z } from "zod";
import { stripPii, validateAiBaseUrl, type AiConfig } from "./client";

const ALLOWED_AUDIO_MIMES: Record<string, string> = {
  "audio/webm": "audio/webm",
  "video/webm": "audio/webm",
  "audio/ogg": "audio/ogg",
  "audio/mp4": "audio/mp4",
  "video/mp4": "audio/mp4",
  "audio/x-m4a": "audio/mp4",
  "audio/m4a": "audio/mp4",
  "audio/mpeg": "audio/mpeg",
  "audio/mp3": "audio/mpeg",
  "audio/wav": "audio/wav",
  "audio/wave": "audio/wav",
  "audio/x-wav": "audio/wav",
  "audio/aac": "audio/aac",
};

const MIME_TO_FILENAME_EXT: Record<string, string> = {
  "audio/webm": "webm",
  "audio/ogg": "ogg",
  "audio/mp4": "m4a",
  "audio/mpeg": "mp3",
  "audio/wav": "wav",
  "audio/aac": "aac",
};

const DEFAULT_AUDIO_TIMEOUT_MS = Math.min(
  180_000,
  Math.max(10_000, Number.parseInt(process.env.AI_AUDIO_TIMEOUT_MS || "90000", 10) || 90_000),
);

export const ConsultationSummarySchema = z.object({
  summary: z.string().max(4000).default(""),
  objectives: z.string().max(4000).default(""),
  dietaryRoutine: z.string().max(6000).default(""),
  symptomsAndHistory: z.string().max(6000).default(""),
  lifestyleHabits: z.string().max(4000).default(""),
  agreedConduct: z.string().max(6000).default(""),
  alerts: z.array(z.string().max(300)).max(30).default([]),
  suggestedAllergies: z.array(z.string().max(150)).max(30).default([]),
  suggestedRestrictions: z.array(z.string().max(150)).max(30).default([]),
  rawTranscript: z.string().max(100_000).default(""),
});

export type ConsultationSummaryData = z.infer<typeof ConsultationSummarySchema>;

export interface ConsultationTranscriptionResult extends ConsultationSummaryData {
  provider: string;
  model: string;
}

export interface TranscribeConsultationInput {
  config: AiConfig;
  audioBuffer: Buffer;
  mimeType: string;
  filename?: string;
  language?: string;
  localWhisperUrl?: string;
  whisperModel?: string;
  timeoutMs?: number;
  fetchImpl?: typeof fetch;
}

const CLINICAL_SUMMARY_SYSTEM_PROMPT = `Você é um assistente clínico especializado em nutrição funcional e clínica no Brasil.
Analise a consulta ou anamnese nutricional e estruture um resumo objetivo em português brasileiro para revisão do nutricionista antes de salvar no prontuário (ClinicalNote).

Regras obrigatórias:
- Baseie-se APENAS no que foi dito na consulta; nunca invente diagnósticos, exames ou valores não mencionados.
- Omita dados identificadores pessoais (nome completo, CPF, RG, telefone, e-mail, endereço) do resumo estruturado.
- Se alguma seção não tiver sido mencionada no áudio, retorne string vazia "" (ou lista vazia [] para arrays).
- Em "alerts", destaque alergias, intolerâncias, restrições importantes, uso de medicamentos relevantes ou sinais clínicos de atenção mencionados.
- Em "suggestedAllergies", liste termos curtos e objetivos de alergias/intolerâncias citadas (ex.: "Lactose", "Camarão", "Amendoim").
- Em "suggestedRestrictions", liste termos curtos de restrições/preferências alimentares citadas (ex.: "Vegetariano", "Sem glúten", "Não consome carne vermelha").
- Responda ESTRITAMENTE com um objeto JSON válido contendo as chaves:
{
  "summary": "Resumo executivo da consulta em 2 a 4 frases",
  "objectives": "Queixa principal e objetivos declarados pelo paciente",
  "dietaryRoutine": "Rotina alimentar, horários de refeições e recordatório mencionado",
  "symptomsAndHistory": "Sintomas gastrointestinais/clínicos, patologias, exames ou medicações citadas",
  "lifestyleHabits": "Sono, atividade física, hidratação, hábito intestinal e estresse",
  "agreedConduct": "Conduta nutricional acordada, metas e próximos passos",
  "alerts": ["..."],
  "suggestedAllergies": ["..."],
  "suggestedRestrictions": ["..."],
  "rawTranscript": "Transcrição fiel da consulta em português"
}`;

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

function normalizeStringField(value: unknown): string {
  if (typeof value === "string") return value.trim();
  if (Array.isArray(value)) {
    return value
      .map((item) => (typeof item === "string" ? item.trim() : ""))
      .filter(Boolean)
      .join("\n");
  }
  return "";
}

function normalizeStringArray(value: unknown): string[] {
  const rawItems: string[] = Array.isArray(value)
    ? value.map((item) => (typeof item === "string" ? item.trim() : ""))
    : typeof value === "string"
      ? value.split(/[,;\n]+/).map((item) => item.trim())
      : [];

  const seen = new Set<string>();
  const deduped: string[] = [];
  for (const item of rawItems) {
    if (!item) continue;
    const key = item.toLocaleLowerCase("pt-BR");
    if (seen.has(key)) continue;
    seen.add(key);
    deduped.push(item);
  }
  return deduped;
}

function sanitizeUpstreamError(prefix: string, status: number, body: string): Error {
  const cleaned = body
    .replace(/Bearer\s+[A-Za-z0-9._~+/-]+=*/gi, "Bearer [REDACTED]")
    .replace(/([?&](?:key|api_key|token|secret)=)[^&\s"]+/gi, "$1[REDACTED]")
    .replace(/(https?:\/\/)([^:@\s]+):([^@\s]+)@/gi, "$1[REDACTED]:[REDACTED]@")
    .slice(0, 200);
  return new Error(`${prefix} ${status}: ${cleaned}`);
}

export function normalizeConsultationAudioMime(rawMime: string): string {
  const base = (rawMime || "").split(";")[0].trim().toLowerCase();
  const normalized = ALLOWED_AUDIO_MIMES[base];
  if (!normalized) {
    throw new Error("Formato de áudio não suportado para transcrição. Use WebM, OGG, MP4/M4A, MP3, WAV ou AAC.");
  }
  return normalized;
}

/**
 * Validates local or remote Whisper transcription endpoint URL to prevent SSRF.
 * HTTP is permitted only for local/container hostnames.
 */
export function validateWhisperUrl(rawUrl: string): string {
  let url: URL;
  try {
    url = new URL(rawUrl.trim());
  } catch {
    throw new Error("LOCAL_WHISPER_URL inválida.");
  }
  if (url.username || url.password) {
    throw new Error("Credenciais na LOCAL_WHISPER_URL não são permitidas.");
  }
  const host = url.hostname.toLowerCase();
  const isLocalHost =
    host === "127.0.0.1" ||
    host === "localhost" ||
    host === "::1" ||
    host === "whisper" ||
    host === "faster-whisper" ||
    host === "ollama" ||
    host === "host.docker.internal";

  if (url.protocol !== "https:" && !isLocalHost) {
    throw new Error("LOCAL_WHISPER_URL remota deve usar HTTPS.");
  }
  if (!isLocalHost && (host === "169.254.169.254" || host === "metadata.google.internal")) {
    throw new Error("LOCAL_WHISPER_URL aponta para endereço bloqueado.");
  }
  const clean = url.toString().replace(/\/$/, "");
  const pathname = url.pathname.replace(/\/$/, "");
  if (!pathname || pathname === "") {
    return `${clean}/v1/audio/transcriptions`;
  }
  if (pathname === "/v1") {
    return `${clean}/audio/transcriptions`;
  }
  return clean;
}

/**
 * Parses and validates raw JSON text or object returned by an LLM into a strongly typed
 * ConsultationSummaryData structure. Pure and deterministic for unit testing.
 */
export function parseConsultationSummaryJson(
  raw: string | unknown,
  fallbackTranscript = "",
): ConsultationSummaryData {
  let obj: unknown = raw;
  if (typeof raw === "string") {
    const extracted = extractJsonString(raw);
    if (!extracted) {
      throw new Error("Resposta da IA vazia ao estruturar resumo da consulta.");
    }
    try {
      obj = JSON.parse(extracted);
    } catch {
      throw new Error("Resposta da IA não contém JSON válido para o resumo clínico.");
    }
  }

  if (!obj || typeof obj !== "object" || Array.isArray(obj)) {
    throw new Error("Estrutura JSON inválida no resumo clínico da consulta.");
  }

  const record = obj as Record<string, unknown>;
  const rawTranscript = normalizeStringField(record.rawTranscript) || fallbackTranscript.trim();

  const normalized = {
    summary: normalizeStringField(record.summary),
    objectives: normalizeStringField(record.objectives),
    dietaryRoutine: normalizeStringField(record.dietaryRoutine),
    symptomsAndHistory: normalizeStringField(record.symptomsAndHistory),
    lifestyleHabits: normalizeStringField(record.lifestyleHabits),
    agreedConduct: normalizeStringField(record.agreedConduct),
    alerts: normalizeStringArray(record.alerts),
    suggestedAllergies: normalizeStringArray(record.suggestedAllergies),
    suggestedRestrictions: normalizeStringArray(record.suggestedRestrictions),
    rawTranscript,
  };

  return ConsultationSummarySchema.parse(normalized);
}

/**
 * Formats a structured clinical summary draft into a clean, readable ClinicalNote body.
 */
export function formatStructuredClinicalNote(
  data: Partial<ConsultationSummaryData>,
  opts: { includeRawTranscript?: boolean } = {},
): string {
  const sections: string[] = [];

  const pushSection = (title: string, value: string | undefined) => {
    const clean = (value || "").trim();
    if (!clean) return;
    sections.push(`### ${title}\n${clean}`);
  };

  pushSection("Resumo Executivo", data.summary);
  pushSection("Queixa Principal e Objetivos", data.objectives);
  pushSection("Rotina Alimentar / Recordatório", data.dietaryRoutine);
  pushSection("Sintomas e Histórico Clínico", data.symptomsAndHistory);
  pushSection("Hábitos de Vida", data.lifestyleHabits);
  pushSection("Conduta Acordada", data.agreedConduct);

  const alerts = (data.alerts || []).map((a) => a.trim()).filter(Boolean);
  if (alerts.length > 0) {
    sections.push(`### Alertas, Alergias e Restrições\n${alerts.map((a) => `- ${a}`).join("\n")}`);
  }

  if (opts.includeRawTranscript && data.rawTranscript?.trim()) {
    sections.push(`### Transcrição Bruta\n${data.rawTranscript.trim()}`);
  }

  if (sections.length === 0) {
    return "";
  }

  return `## Registro de Consulta (Assistido por IA)\n\n${sections.join("\n\n")}`;
}

async function transcribeWithWhisperEndpoint(opts: {
  endpoint: string;
  apiKey?: string;
  model: string;
  audioBuffer: Buffer;
  mimeType: string;
  filename: string;
  language: string;
  signal: AbortSignal;
  fetchImpl: typeof fetch;
  providerLabel: string;
}): Promise<string> {
  const form = new FormData();
  const blob = new Blob([new Uint8Array(opts.audioBuffer)], { type: opts.mimeType });
  form.append("file", blob, opts.filename);
  form.append("model", opts.model);
  if (opts.language) {
    form.append("language", opts.language);
  }
  form.append("response_format", "json");

  const headers: Record<string, string> = {};
  if (opts.apiKey) {
    headers.Authorization = `Bearer ${opts.apiKey}`;
  }

  const res = await opts.fetchImpl(opts.endpoint, {
    method: "POST",
    headers,
    body: form,
    signal: opts.signal,
    redirect: "error",
  });

  if (!res.ok) {
    const errText = await res.text().catch(() => "");
    throw sanitizeUpstreamError(opts.providerLabel, res.status, errText);
  }

  const contentType = (res.headers.get("content-type") || "").toLowerCase();
  let transcript = "";
  if (contentType.includes("application/json")) {
    const json = (await res.json()) as { text?: string; transcript?: string };
    transcript = (json.text || json.transcript || "").trim();
  } else {
    transcript = (await res.text()).trim();
  }

  if (!transcript) {
    throw new Error("A transcrição retornou vazia. Verifique se o áudio possui fala audível.");
  }

  return transcript;
}

async function summarizeTranscriptWithChatCompletions(opts: {
  baseUrl: string;
  apiKey: string;
  model: string;
  rawTranscript: string;
  signal: AbortSignal;
  fetchImpl: typeof fetch;
}): Promise<ConsultationSummaryData> {
  // LGPD minimization: strip personal identifiers before sending transcript to the summarization LLM
  const safeTranscript = stripPii(opts.rawTranscript);
  const safeSystemPrompt = stripPii(CLINICAL_SUMMARY_SYSTEM_PROMPT);
  const userPrompt = `Transcrevemos a consulta nutricional abaixo (dados pessoais já minimizados). Estruture o resumo clínico em JSON conforme o formato solicitado (pode deixar rawTranscript vazio ou omitido):\n\n<transcricao>\n${safeTranscript}\n</transcricao>`;

  const res = await opts.fetchImpl(`${opts.baseUrl}/chat/completions`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${opts.apiKey}`,
    },
    body: JSON.stringify({
      model: opts.model,
      temperature: 0.1,
      max_tokens: 4096,
      response_format: { type: "json_object" },
      messages: [
        { role: "system", content: safeSystemPrompt },
        { role: "user", content: userPrompt },
      ],
    }),
    signal: opts.signal,
    redirect: "error",
  });

  if (!res.ok) {
    const errText = await res.text().catch(() => "");
    throw sanitizeUpstreamError("AI API", res.status, errText);
  }

  const json = (await res.json()) as {
    choices?: Array<{ message?: { content?: string } }>;
  };
  const content = json.choices?.[0]?.message?.content || "";
  return parseConsultationSummaryJson(content, opts.rawTranscript);
}

/**
 * Transcribes and summarizes a consultation/anamnesis audio recording into structured clinical sections.
 * Supports:
 *   1. Gemini multimodal audio (inline audio + structured JSON output)
 *   2. OpenAI Whisper (/v1/audio/transcriptions) + OpenAI LLM summarization (with stripPii())
 *   3. Local Whisper (LOCAL_WHISPER_URL) + Ollama local LLM summarization (with stripPii())
 */
export async function transcribeAndSummarizeConsultation(
  input: TranscribeConsultationInput,
): Promise<ConsultationTranscriptionResult> {
  if (!input.audioBuffer || input.audioBuffer.length === 0) {
    throw new Error("Arquivo de áudio vazio.");
  }

  const normalizedMime = normalizeConsultationAudioMime(input.mimeType);
  const ext = MIME_TO_FILENAME_EXT[normalizedMime] || "webm";
  const filename = input.filename || `consulta.${ext}`;
  const language = (input.language || "pt").trim();
  const timeoutMs = input.timeoutMs ?? DEFAULT_AUDIO_TIMEOUT_MS;
  const fetchImpl = input.fetchImpl ?? fetch;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  try {
    if (input.config.provider === "gemini") {
      const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(input.config.model)}:generateContent`;
      const safeSystemPrompt = stripPii(CLINICAL_SUMMARY_SYSTEM_PROMPT);
      const safeUserPrompt = stripPii(
        `Transcreva o áudio desta consulta nutricional (idioma principal: ${language}) em "rawTranscript" e preencha todas as seções clínicas estruturadas em JSON.`,
      );

      const res = await fetchImpl(endpoint, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-goog-api-key": input.config.apiKey,
        },
        body: JSON.stringify({
          system_instruction: { parts: [{ text: safeSystemPrompt }] },
          contents: [
            {
              role: "user",
              parts: [
                { text: safeUserPrompt },
                {
                  inline_data: {
                    mime_type: normalizedMime,
                    data: input.audioBuffer.toString("base64"),
                  },
                },
              ],
            },
          ],
          generationConfig: {
            temperature: 0.1,
            maxOutputTokens: 8192,
            responseMimeType: "application/json",
          },
        }),
        signal: controller.signal,
        redirect: "error",
      });

      if (!res.ok) {
        const errText = await res.text().catch(() => "");
        throw sanitizeUpstreamError("Gemini API", res.status, errText);
      }

      const json = (await res.json()) as {
        candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
      };
      const rawText = json.candidates?.[0]?.content?.parts?.map((p) => p.text || "").join("\n") || "";
      const parsed = parseConsultationSummaryJson(rawText);

      return {
        ...parsed,
        provider: "gemini",
        model: input.config.model,
      };
    }

    if (input.config.provider === "openai") {
      const baseUrl = validateAiBaseUrl("openai", input.config.baseUrl || "https://api.openai.com/v1");
      const whisperModel = input.whisperModel || process.env.AI_WHISPER_MODEL || "whisper-1";

      const rawTranscript = await transcribeWithWhisperEndpoint({
        endpoint: `${baseUrl}/audio/transcriptions`,
        apiKey: input.config.apiKey,
        model: whisperModel,
        audioBuffer: input.audioBuffer,
        mimeType: normalizedMime,
        filename,
        language,
        signal: controller.signal,
        fetchImpl,
        providerLabel: "OpenAI Whisper API",
      });

      const parsed = await summarizeTranscriptWithChatCompletions({
        baseUrl,
        apiKey: input.config.apiKey,
        model: input.config.model,
        rawTranscript,
        signal: controller.signal,
        fetchImpl,
      });

      return {
        ...parsed,
        provider: "openai",
        model: `${whisperModel}+${input.config.model}`,
      };
    }

    // Privacy-first local pipeline: Local Whisper + Ollama
    const rawWhisperUrl = (input.localWhisperUrl ?? process.env.LOCAL_WHISPER_URL ?? "").trim();
    if (!rawWhisperUrl) {
      throw new Error(
        "LOCAL_WHISPER_URL não configurado. Configure um endpoint Whisper local compatível (ex.: http://127.0.0.1:8000/v1/audio/transcriptions) para transcrição local com Ollama.",
      );
    }

    const whisperEndpoint = validateWhisperUrl(rawWhisperUrl);
    const whisperModel = input.whisperModel || process.env.LOCAL_WHISPER_MODEL || "whisper-1";
    const whisperApiKey = process.env.LOCAL_WHISPER_API_KEY?.trim() || undefined;
    const ollamaBaseUrl = validateAiBaseUrl("ollama", input.config.baseUrl || "http://127.0.0.1:11434/v1");

    const rawTranscript = await transcribeWithWhisperEndpoint({
      endpoint: whisperEndpoint,
      apiKey: whisperApiKey,
      model: whisperModel,
      audioBuffer: input.audioBuffer,
      mimeType: normalizedMime,
      filename,
      language,
      signal: controller.signal,
      fetchImpl,
      providerLabel: "Local Whisper API",
    });

    const parsed = await summarizeTranscriptWithChatCompletions({
      baseUrl: ollamaBaseUrl,
      apiKey: input.config.apiKey || "ollama",
      model: input.config.model,
      rawTranscript,
      signal: controller.signal,
      fetchImpl,
    });

    return {
      ...parsed,
      provider: "ollama",
      model: `local-whisper+${input.config.model}`,
    };
  } finally {
    clearTimeout(timer);
  }
}
