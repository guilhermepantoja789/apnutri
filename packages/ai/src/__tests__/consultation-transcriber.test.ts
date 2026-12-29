import { describe, expect, it, vi } from "vitest";
import {
  DEFAULT_GEMINI_MODEL,
  DEFAULT_OLLAMA_MODEL,
  DEFAULT_OPENAI_MODEL,
  formatStructuredClinicalNote,
  parseConsultationSummaryJson,
  transcribeAndSummarizeConsultation,
  validateWhisperUrl,
} from "../index";

describe("consultation-transcriber (APN-25)", () => {
  it("parses valid and markdown-fenced JSON, deduplicates alerts/suggestions, and preserves fallbackTranscript", () => {
    const fenced = `\`\`\`json
    {
      "summary": "Paciente busca emagrecimento sustentável com ajuste de rotina.",
      "objectives": "Reduzir 6 kg em 4 meses.",
      "dietaryRoutine": "Pula café da manhã e janta tarde.",
      "symptomsAndHistory": "Distensão abdominal após laticínios.",
      "lifestyleHabits": "Dorme 6h/noite, treina 3x/semana, bebe 1,5L de água.",
      "agreedConduct": "Incluir café da manhã proteico e aumentar hidratação para 2,5L.",
      "alerts": ["Intolerância à lactose", "intolerância à lactose", "Refluxo ocasional"],
      "suggestedAllergies": ["Lactose", "lactose", "Camarão"],
      "suggestedRestrictions": ["Sem carne vermelha", "sem carne vermelha"]
    }
    \`\`\``;

    const parsed = parseConsultationSummaryJson(fenced, "Transcrição bruta original da consulta.");
    expect(parsed.summary).toContain("emagrecimento sustentável");
    expect(parsed.alerts).toEqual(["Intolerância à lactose", "Refluxo ocasional"]);
    expect(parsed.suggestedAllergies).toEqual(["Lactose", "Camarão"]);
    expect(parsed.suggestedRestrictions).toEqual(["Sem carne vermelha"]);
    expect(parsed.rawTranscript).toBe("Transcrição bruta original da consulta.");
  });

  it("rejects malformed or non-object JSON in parseConsultationSummaryJson", () => {
    expect(() => parseConsultationSummaryJson("não é json")).toThrow(/JSON válido/);
    expect(() => parseConsultationSummaryJson("[]")).toThrow(/Estrutura JSON inválida/);
    expect(() => parseConsultationSummaryJson("")).toThrow(/vazia/);
  });

  it("formats structured clinical notes cleanly with optional rawTranscript", () => {
    const baseData = {
      summary: "Consulta de retorno com boa adesão.",
      objectives: "Ganho de massa magra.",
      dietaryRoutine: "4 refeições organizadas.",
      symptomsAndHistory: "",
      lifestyleHabits: "Sono 7h30/noite.",
      agreedConduct: "Aumentar carboidrato no pré-treino.",
      alerts: ["Alergia a amendoim"],
      suggestedAllergies: ["Amendoim"],
      suggestedRestrictions: [],
      rawTranscript: "Paciente relata que está treinando bem e evita amendoim.",
    };

    const noteWithoutRaw = formatStructuredClinicalNote(baseData);
    expect(noteWithoutRaw).toContain("## Registro de Consulta (Assistido por IA)");
    expect(noteWithoutRaw).toContain("### Resumo Executivo");
    expect(noteWithoutRaw).toContain("### Alertas, Alergias e Restrições");
    expect(noteWithoutRaw).toContain("- Alergia a amendoim");
    expect(noteWithoutRaw).not.toContain("### Sintomas e Histórico Clínico");
    expect(noteWithoutRaw).not.toContain("### Transcrição Bruta");

    const noteWithRaw = formatStructuredClinicalNote(baseData, { includeRawTranscript: true });
    expect(noteWithRaw).toContain("### Transcrição Bruta");
    expect(noteWithRaw).toContain("evita amendoim");
  });

  it("transcribes and summarizes consultation via Gemini multimodal inline audio", async () => {
    const fetchMock = vi.fn().mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          candidates: [
            {
              content: {
                parts: [
                  {
                    text: JSON.stringify({
                      summary: "Primeira consulta focada em controle glicêmico.",
                      objectives: "Melhorar HbA1c e energia à tarde.",
                      dietaryRoutine: "Café com pão branco, almoço fora de casa.",
                      symptomsAndHistory: "Sonolência pós-almoço.",
                      lifestyleHabits: "Caminhada 2x/semana, 1L água/dia.",
                      agreedConduct: "Aumentar fibras no almoço e fracionar lanche.",
                      alerts: ["Alergia a nozes"],
                      suggestedAllergies: ["Nozes"],
                      suggestedRestrictions: ["Reduzir açúcar refinado"],
                      rawTranscript: "Tenho muito sono depois do almoço e sou alérgica a nozes.",
                    }),
                  },
                ],
              },
            },
          ],
        }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      ),
    );

    const audio = Buffer.from([0x1a, 0x45, 0xdf, 0xa3, 0x01, 0x02, 0x03]);
    const res = await transcribeAndSummarizeConsultation({
      config: { provider: "gemini", apiKey: "gem-test-key", model: DEFAULT_GEMINI_MODEL },
      audioBuffer: audio,
      mimeType: "audio/webm;codecs=opus",
      fetchImpl: fetchMock as unknown as typeof fetch,
    });

    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toContain("gemini-2.5-flash:generateContent");
    expect((init.headers as Record<string, string>)["x-goog-api-key"]).toBe("gem-test-key");
    const body = JSON.parse(String(init.body));
    expect(body.contents[0].parts[1].inline_data.mime_type).toBe("audio/webm");
    expect(body.contents[0].parts[1].inline_data.data).toBe(audio.toString("base64"));

    expect(res.provider).toBe("gemini");
    expect(res.model).toBe(DEFAULT_GEMINI_MODEL);
    expect(res.suggestedAllergies).toEqual(["Nozes"]);
    expect(res.rawTranscript).toContain("alérgica a nozes");
  });

  it("uses OpenAI Whisper + strips PII before calling chat completions summarization", async () => {
    const rawWhisperText =
      "Paciente: Carla Mendes, CPF 123.456.789-01, e-mail carla@teste.com, telefone +55 (11) 98888-7777. Relata intolerância à lactose e quer ganhar massa muscular.";

    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ text: rawWhisperText }), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        }),
      )
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            choices: [
              {
                message: {
                  content: JSON.stringify({
                    summary: "Objetivo de hipertrofia com restrição à lactose.",
                    objectives: "Ganhar massa muscular.",
                    dietaryRoutine: "Refeições regulares.",
                    symptomsAndHistory: "Intolerância à lactose.",
                    lifestyleHabits: "Treino de força 4x/semana.",
                    agreedConduct: "Ajustar proteína para 1,8 g/kg sem lactose.",
                    alerts: ["Intolerância à lactose"],
                    suggestedAllergies: ["Lactose"],
                    suggestedRestrictions: ["Sem laticínios com lactose"],
                  }),
                },
              },
            ],
          }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        ),
      );

    const res = await transcribeAndSummarizeConsultation({
      config: { provider: "openai", apiKey: "sk-test-123", model: DEFAULT_OPENAI_MODEL },
      audioBuffer: Buffer.from("ID3fake-mp3-payload"),
      mimeType: "audio/mpeg",
      fetchImpl: fetchMock as unknown as typeof fetch,
    });

    expect(fetchMock).toHaveBeenCalledTimes(2);
    const [whisperUrl] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(whisperUrl).toBe("https://api.openai.com/v1/audio/transcriptions");

    const [chatUrl, chatInit] = fetchMock.mock.calls[1] as [string, RequestInit];
    expect(chatUrl).toBe("https://api.openai.com/v1/chat/completions");
    const chatBodyStr = String(chatInit.body);
    // Crucial LGPD check: PII must be stripped before hitting the summarization LLM
    expect(chatBodyStr).not.toContain("Carla Mendes");
    expect(chatBodyStr).not.toContain("123.456.789-01");
    expect(chatBodyStr).not.toContain("carla@teste.com");
    expect(chatBodyStr).not.toContain("98888-7777");
    expect(chatBodyStr).toContain("intolerância à lactose");

    expect(res.provider).toBe("openai");
    expect(res.model).toBe(`whisper-1+${DEFAULT_OPENAI_MODEL}`);
    expect(res.rawTranscript).toBe(rawWhisperText);
    expect(res.suggestedAllergies).toEqual(["Lactose"]);
  });

  it("uses Local Whisper + Ollama local LLM with PII stripping and SSRF URL checks", async () => {
    const rawLocalText =
      "Nome: Pedro Alves, CPF 999.888.777-66. Nega alergias, relata intestino preso e baixa ingestão hídrica.";

    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ text: rawLocalText }), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        }),
      )
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            choices: [
              {
                message: {
                  content: JSON.stringify({
                    summary: "Consulta local focada em saúde intestinal.",
                    objectives: "Regularizar hábito intestinal.",
                    dietaryRoutine: "Baixo consumo de fibras.",
                    symptomsAndHistory: "Constipação.",
                    lifestyleHabits: "Baixa ingestão hídrica.",
                    agreedConduct: "Aumentar água e incluir aveia/psyllium.",
                    alerts: [],
                    suggestedAllergies: [],
                    suggestedRestrictions: [],
                  }),
                },
              },
            ],
          }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        ),
      );

    const res = await transcribeAndSummarizeConsultation({
      config: {
        provider: "ollama",
        apiKey: "ollama",
        model: DEFAULT_OLLAMA_MODEL,
        baseUrl: "http://127.0.0.1:11434/v1",
      },
      localWhisperUrl: "http://127.0.0.1:8000",
      audioBuffer: Buffer.from("OggSfake-ogg"),
      mimeType: "audio/ogg",
      fetchImpl: fetchMock as unknown as typeof fetch,
    });

    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(fetchMock.mock.calls[0][0]).toBe("http://127.0.0.1:8000/v1/audio/transcriptions");
    expect(fetchMock.mock.calls[1][0]).toBe("http://127.0.0.1:11434/v1/chat/completions");
    const ollamaBody = String((fetchMock.mock.calls[1][1] as RequestInit).body);
    expect(ollamaBody).not.toContain("Pedro Alves");
    expect(ollamaBody).not.toContain("999.888.777-66");
    expect(ollamaBody).toContain("intestino preso");

    expect(res.provider).toBe("ollama");
    expect(res.model).toBe(`local-whisper+${DEFAULT_OLLAMA_MODEL}`);
    expect(res.agreedConduct).toContain("psyllium");
  });

  it("enforces error resilience, missing LOCAL_WHISPER_URL guard, SSRF blocking, and error redaction", async () => {
    expect(() => validateWhisperUrl("http://remote-server.example.com/v1")).toThrow(/HTTPS/);
    expect(() => validateWhisperUrl("https://169.254.169.254/latest")).toThrow(/bloqueado/);
    expect(validateWhisperUrl("http://whisper:8000/v1")).toBe("http://whisper:8000/v1/audio/transcriptions");

    await expect(
      transcribeAndSummarizeConsultation({
        config: { provider: "ollama", apiKey: "ollama", model: DEFAULT_OLLAMA_MODEL },
        localWhisperUrl: "",
        audioBuffer: Buffer.from("OggS1234"),
        mimeType: "audio/ogg",
      }),
    ).rejects.toThrow(/LOCAL_WHISPER_URL/);

    const failingFetch = vi.fn().mockResolvedValueOnce(
      new Response("Unauthorized Bearer super-secret-token-xyz ?key=secret-key-999", { status: 401 }),
    );
    await expect(
      transcribeAndSummarizeConsultation({
        config: { provider: "gemini", apiKey: "secret-key-999", model: DEFAULT_GEMINI_MODEL },
        audioBuffer: Buffer.from([0x1a, 0x45, 0xdf, 0xa3, 0x01]),
        mimeType: "audio/webm",
        fetchImpl: failingFetch as unknown as typeof fetch,
      }),
    ).rejects.toThrow(/Bearer \[REDACTED\]/);
  });
});
