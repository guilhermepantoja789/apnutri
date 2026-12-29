"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import {
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  FileAudio,
  Loader2,
  Mic,
  Pause,
  Play,
  RotateCcw,
  Save,
  ShieldCheck,
  Sparkles,
  Square,
  Upload,
} from "lucide-react";
import {
  formatStructuredClinicalNote,
  type ConsultationTranscriptionResult,
} from "@apnutri/ai";
import {
  mergePatientClinicalAlertsAction,
  saveStructuredClinicalNoteAction,
} from "@/app/admin/actions";

const MAX_AUDIO_MB = 25;
const MAX_AUDIO_BYTES = MAX_AUDIO_MB * 1024 * 1024;

function pickConsultationRecorderMime(): string {
  if (typeof MediaRecorder === "undefined" || typeof MediaRecorder.isTypeSupported !== "function") {
    return "";
  }
  const candidates = [
    "audio/webm;codecs=opus",
    "audio/mp4;codecs=mp4a.40.2",
    "audio/mp4",
    "audio/ogg;codecs=opus",
    "audio/webm",
    "audio/ogg",
  ];
  for (const mime of candidates) {
    if (MediaRecorder.isTypeSupported(mime)) return mime;
  }
  return "";
}

function extensionFromMime(mime: string): string {
  const base = (mime || "").toLowerCase().split(";")[0].trim();
  switch (base) {
    case "audio/webm":
    case "video/webm":
      return "webm";
    case "audio/ogg":
      return "ogg";
    case "audio/mp4":
    case "video/mp4":
    case "audio/x-m4a":
    case "audio/m4a":
      return "m4a";
    case "audio/mpeg":
    case "audio/mp3":
      return "mp3";
    case "audio/wav":
    case "audio/wave":
    case "audio/x-wav":
      return "wav";
    case "audio/aac":
      return "aac";
    default:
      return "webm";
  }
}

function formatTimer(seconds: number): string {
  const mins = Math.floor(seconds / 60);
  const secs = seconds % 60;
  return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export interface ConsultationAudioTranscriberProps {
  patientId: string;
  patientName: string;
  appointments: Array<{ id: string; when: string; typeName: string; status: string }>;
  existingAllergies: string | null;
  existingRestrictions: string | null;
}

type RecorderState = "idle" | "recording" | "paused" | "ready";

interface EditableDraft {
  summary: string;
  objectives: string;
  dietaryRoutine: string;
  symptomsAndHistory: string;
  lifestyleHabits: string;
  agreedConduct: string;
  alerts: string[];
  suggestedAllergies: string[];
  suggestedRestrictions: string[];
  rawTranscript: string;
  provider: string;
  model: string;
}

export function ConsultationAudioTranscriber({
  patientId,
  patientName,
  appointments,
  existingAllergies,
  existingRestrictions,
}: ConsultationAudioTranscriberProps) {
  const router = useRouter();
  const [consentConfirmed, setConsentConfirmed] = useState(false);
  const [recorderState, setRecorderState] = useState<RecorderState>("idle");
  const [elapsedSec, setElapsedSec] = useState(0);
  const [audioFile, setAudioFile] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [processing, setProcessing] = useState(false);
  const [savingNote, setSavingNote] = useState(false);
  const [applyingProfile, setApplyingProfile] = useState(false);
  const [profileApplied, setProfileApplied] = useState(false);
  const [selectedAppointmentId, setSelectedAppointmentId] = useState<string>("");
  const [showRawTranscript, setShowRawTranscript] = useState(false);
  const [includeRawInNote, setIncludeRawInNote] = useState(false);
  const [draft, setDraft] = useState<EditableDraft | null>(null);
  const [feedback, setFeedback] = useState<{ tone: "ok" | "err"; text: string } | null>(null);

  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const mediaStreamRef = useRef<MediaStream | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  function stopTimer() {
    if (timerRef.current) {
      clearInterval(timerRef.current);
      timerRef.current = null;
    }
  }

  function startTimer() {
    stopTimer();
    timerRef.current = setInterval(() => {
      setElapsedSec((prev) => prev + 1);
    }, 1000);
  }

  function stopMediaTracks() {
    if (mediaStreamRef.current) {
      for (const track of mediaStreamRef.current.getTracks()) {
        track.stop();
      }
      mediaStreamRef.current = null;
    }
  }

  function replacePreviewUrl(nextUrl: string | null) {
    setPreviewUrl((prev) => {
      if (prev) URL.revokeObjectURL(prev);
      return nextUrl;
    });
  }

  useEffect(() => {
    return () => {
      stopTimer();
      stopMediaTracks();
      if (previewUrl) URL.revokeObjectURL(previewUrl);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function handleStartRecording() {
    if (!consentConfirmed) {
      setFeedback({
        tone: "err",
        text: "Confirme o consentimento do paciente antes de iniciar a gravação.",
      });
      return;
    }
    if (typeof navigator === "undefined" || !navigator.mediaDevices?.getUserMedia) {
      setFeedback({
        tone: "err",
        text: "Seu navegador não suporta captura de microfone. Use o upload de arquivo de áudio.",
      });
      return;
    }
    if (typeof MediaRecorder === "undefined") {
      setFeedback({
        tone: "err",
        text: "Gravação nativa (MediaRecorder) indisponível neste navegador. Envie um arquivo de áudio.",
      });
      return;
    }

    setFeedback(null);
    setAudioFile(null);
    replacePreviewUrl(null);
    chunksRef.current = [];
    setElapsedSec(0);

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      mediaStreamRef.current = stream;
      const mime = pickConsultationRecorderMime();
      const recorder = mime
        ? new MediaRecorder(stream, { mimeType: mime })
        : new MediaRecorder(stream);
      mediaRecorderRef.current = recorder;

      recorder.ondataavailable = (ev) => {
        if (ev.data && ev.data.size > 0) {
          chunksRef.current.push(ev.data);
        }
      };

      recorder.onstop = () => {
        stopTimer();
        stopMediaTracks();
        const resolvedMime = recorder.mimeType || mime || chunksRef.current[0]?.type || "audio/webm";
        const ext = extensionFromMime(resolvedMime);
        const blob = new Blob(chunksRef.current, { type: resolvedMime });
        if (blob.size === 0) {
          setRecorderState("idle");
          setFeedback({ tone: "err", text: "Nenhum áudio capturado. Tente gravar novamente." });
          return;
        }
        if (blob.size > MAX_AUDIO_BYTES) {
          setRecorderState("idle");
          setFeedback({
            tone: "err",
            text: `A gravação excedeu ${MAX_AUDIO_MB} MB (${formatBytes(blob.size)}). Grave em blocos menores.`,
          });
          return;
        }
        const file = new File([blob], `consulta-${Date.now()}.${ext}`, {
          type: resolvedMime.split(";")[0].trim() || `audio/${ext}`,
        });
        setAudioFile(file);
        replacePreviewUrl(URL.createObjectURL(blob));
        setRecorderState("ready");
      };

      recorder.start(1000);
      setRecorderState("recording");
      startTimer();
    } catch {
      stopMediaTracks();
      setRecorderState("idle");
      setFeedback({
        tone: "err",
        text: "Não foi possível acessar o microfone. Verifique a permissão no navegador.",
      });
    }
  }

  function handlePauseRecording() {
    const rec = mediaRecorderRef.current;
    if (rec && rec.state === "recording") {
      rec.pause();
      stopTimer();
      setRecorderState("paused");
    }
  }

  function handleResumeRecording() {
    const rec = mediaRecorderRef.current;
    if (rec && rec.state === "paused") {
      rec.resume();
      startTimer();
      setRecorderState("recording");
    }
  }

  function handleStopRecording() {
    const rec = mediaRecorderRef.current;
    if (rec && (rec.state === "recording" || rec.state === "paused")) {
      rec.stop();
    }
  }

  function handleDiscardAudio() {
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== "inactive") {
      mediaRecorderRef.current.onstop = null;
      mediaRecorderRef.current.stop();
    }
    stopTimer();
    stopMediaTracks();
    chunksRef.current = [];
    setAudioFile(null);
    replacePreviewUrl(null);
    setElapsedSec(0);
    setRecorderState("idle");
    if (fileInputRef.current) fileInputRef.current.value = "";
  }

  function handleFileUploadChange(e: React.ChangeEvent<HTMLInputElement>) {
    setFeedback(null);
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size === 0) {
      setFeedback({ tone: "err", text: "O arquivo selecionado está vazio." });
      e.target.value = "";
      return;
    }
    if (file.size > MAX_AUDIO_BYTES) {
      setFeedback({
        tone: "err",
        text: `Arquivo muito grande (${formatBytes(file.size)}). O limite máximo é ${MAX_AUDIO_MB} MB.`,
      });
      e.target.value = "";
      return;
    }
    setAudioFile(file);
    replacePreviewUrl(URL.createObjectURL(file));
    setElapsedSec(0);
    setRecorderState("ready");
  }

  async function handleTranscribe() {
    if (!consentConfirmed) {
      setFeedback({
        tone: "err",
        text: "Confirme o consentimento do paciente antes de enviar o áudio para transcrição.",
      });
      return;
    }
    if (!audioFile) {
      setFeedback({ tone: "err", text: "Grave ou selecione um arquivo de áudio primeiro." });
      return;
    }

    setProcessing(true);
    setFeedback(null);
    setProfileApplied(false);

    try {
      const form = new FormData();
      form.append("patientId", patientId);
      form.append("consentConfirmed", "true");
      if (selectedAppointmentId) form.append("appointmentId", selectedAppointmentId);
      if (elapsedSec > 0) form.append("durationSec", String(elapsedSec));
      form.append("audio", audioFile);

      const res = await fetch("/api/clinical/transcribe-audio", {
        method: "POST",
        body: form,
      });
      const payload = (await res.json().catch(() => ({}))) as {
        result?: ConsultationTranscriptionResult;
        error?: string;
      };

      if (!res.ok || !payload.result) {
        setFeedback({
          tone: "err",
          text: payload.error || "Não foi possível transcrever o áudio da consulta.",
        });
        return;
      }

      const r = payload.result;
      setDraft({
        summary: r.summary || "",
        objectives: r.objectives || "",
        dietaryRoutine: r.dietaryRoutine || "",
        symptomsAndHistory: r.symptomsAndHistory || "",
        lifestyleHabits: r.lifestyleHabits || "",
        agreedConduct: r.agreedConduct || "",
        alerts: r.alerts || [],
        suggestedAllergies: r.suggestedAllergies || [],
        suggestedRestrictions: r.suggestedRestrictions || [],
        rawTranscript: r.rawTranscript || "",
        provider: r.provider,
        model: r.model,
      });
      setShowRawTranscript(false);
      setIncludeRawInNote(false);
      handleDiscardAudio();
      setFeedback({
        tone: "ok",
        text: "Resumo estruturado gerado! O áudio temporário foi descartado do servidor. Revise as seções antes de salvar no prontuário.",
      });
    } catch {
      setFeedback({
        tone: "err",
        text: "Erro de comunicação ao processar o áudio da consulta. Tente novamente.",
      });
    } finally {
      setProcessing(false);
    }
  }

  async function handleSaveClinicalNote() {
    if (!draft) return;
    const formatted = formatStructuredClinicalNote(draft, {
      includeRawTranscript: includeRawInNote,
    });
    if (!formatted.trim()) {
      setFeedback({ tone: "err", text: "Preencha pelo menos uma seção antes de salvar no prontuário." });
      return;
    }

    setSavingNote(true);
    setFeedback(null);
    try {
      const res = await saveStructuredClinicalNoteAction({
        patientId,
        appointmentId: selectedAppointmentId || null,
        body: formatted,
      });
      if (!res.ok) {
        setFeedback({ tone: "err", text: res.error || "Erro ao salvar nota clínica." });
        return;
      }
      setDraft(null);
      setProfileApplied(false);
      setFeedback({
        tone: "ok",
        text: "Resumo clínico salvo no prontuário (ClinicalNote) com sucesso!",
      });
      router.refresh();
    } finally {
      setSavingNote(false);
    }
  }

  async function handleApplyProfileSuggestions() {
    if (!draft) return;
    if (draft.suggestedAllergies.length === 0 && draft.suggestedRestrictions.length === 0) return;

    setApplyingProfile(true);
    setFeedback(null);
    try {
      const res = await mergePatientClinicalAlertsAction({
        patientId,
        suggestedAllergies: draft.suggestedAllergies,
        suggestedRestrictions: draft.suggestedRestrictions,
      });
      if (!res.ok) {
        setFeedback({ tone: "err", text: res.error || "Erro ao atualizar perfil do paciente." });
        return;
      }
      setProfileApplied(true);
      setFeedback({
        tone: "ok",
        text: "Alergias e restrições sugeridas foram mescladas ao perfil do paciente (sem sobrescrever registros anteriores).",
      });
      router.refresh();
    } finally {
      setApplyingProfile(false);
    }
  }

  const hasAlertsOrSuggestions =
    Boolean(draft) &&
    ((draft?.alerts.length || 0) > 0 ||
      (draft?.suggestedAllergies.length || 0) > 0 ||
      (draft?.suggestedRestrictions.length || 0) > 0);

  return (
    <div className="card space-y-4 p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <Sparkles className="h-5 w-5 text-[var(--brand)]" />
            <h2 className="font-heading text-xl sm:text-2xl">
              Transcrição e Resumo de Consulta por Áudio (IA)
            </h2>
          </div>
          <p className="mt-1 text-xs text-[var(--muted)]">
            Grave a consulta ou envie um áudio pré-gravado de {patientName} para estruturar automaticamente o resumo
            clínico por temas. O áudio bruto nunca é armazenado permanentemente (LGPD).
          </p>
        </div>

        {(recorderState === "recording" || recorderState === "paused") && (
          <div
            role="status"
            aria-live="polite"
            className={`inline-flex items-center gap-2 rounded-full border px-3 py-1.5 text-xs font-bold ${
              recorderState === "recording"
                ? "border-rose-300 bg-rose-50 text-rose-800"
                : "border-amber-300 bg-amber-50 text-amber-800"
            }`}
          >
            <span className="relative flex h-2.5 w-2.5">
              {recorderState === "recording" && (
                <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-rose-500 opacity-75" />
              )}
              <span
                className={`relative inline-flex h-2.5 w-2.5 rounded-full ${
                  recorderState === "recording" ? "bg-rose-600" : "bg-amber-500"
                }`}
              />
            </span>
            <span>{recorderState === "recording" ? "Gravando" : "Pausado"}</span>
            <span className="font-mono tabular-nums">{formatTimer(elapsedSec)}</span>
          </div>
        )}
      </div>

      {/* Mandatory LGPD Patient Consent Gate */}
      <label className="flex cursor-pointer items-start gap-2.5 rounded-2xl border border-[color-mix(in_oklab,var(--brand)_25%,transparent)] bg-[color-mix(in_oklab,var(--brand)_6%,white)] p-3.5 text-xs text-[var(--ink)]">
        <input
          type="checkbox"
          checked={consentConfirmed}
          onChange={(e) => setConsentConfirmed(e.target.checked)}
          disabled={recorderState === "recording" || recorderState === "paused" || processing}
          className="mt-0.5 h-4 w-4 shrink-0 rounded accent-[var(--brand)]"
        />
        <span className="space-y-0.5 leading-relaxed">
          <span className="flex items-center gap-1.5 font-semibold text-[var(--ink)]">
            <ShieldCheck className="h-3.5 w-3.5 text-[var(--brand)]" />
            Consentimento obrigatório do paciente (LGPD)
          </span>
          <span className="block text-[var(--muted)]">
            Confirmo que o paciente concedeu consentimento verbal ou registrado para captação temporária de áudio e
            geração de resumo clínico assistido por IA. O arquivo de áudio é excluído do servidor logo após o
            processamento.
          </span>
        </span>
      </label>

      {feedback && (
        <div
          role="status"
          className={`flex items-start gap-2 rounded-xl border px-3.5 py-2.5 text-xs font-medium ${
            feedback.tone === "err"
              ? "border-rose-200 bg-rose-50 text-rose-900"
              : "border-emerald-200 bg-emerald-50 text-emerald-900"
          }`}
        >
          {feedback.tone === "err" ? (
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
          ) : (
            <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
          )}
          <span>{feedback.text}</span>
        </div>
      )}

      {/* Audio Capture & Upload Controls */}
      <div className="grid gap-3 md:grid-cols-2">
        <div className="space-y-3 rounded-2xl border border-[color-mix(in_oklab,var(--ink)_9%,transparent)] bg-[var(--paper)]/45 p-4">
          <div className="flex items-center justify-between gap-2">
            <p className="text-xs font-bold uppercase tracking-wider text-[var(--muted)]">
              Gravador da consulta
            </p>
            <span className="font-mono text-xs font-semibold tabular-nums text-[var(--ink)]">
              {formatTimer(elapsedSec)}
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {recorderState === "idle" || recorderState === "ready" ? (
              <button
                type="button"
                disabled={!consentConfirmed || processing}
                onClick={handleStartRecording}
                className="btn btn-primary btn-sm disabled:opacity-50"
              >
                <Mic className="h-4 w-4" />
                {recorderState === "ready" ? "Gravar novamente" : "Iniciar gravação"}
              </button>
            ) : null}

            {recorderState === "recording" && (
              <>
                <button type="button" onClick={handlePauseRecording} className="btn btn-outline btn-sm">
                  <Pause className="h-4 w-4" />
                  Pausar
                </button>
                <button
                  type="button"
                  onClick={handleStopRecording}
                  className="btn btn-sm bg-rose-600 text-white hover:bg-rose-700"
                >
                  <Square className="h-3.5 w-3.5" />
                  Finalizar
                </button>
              </>
            )}

            {recorderState === "paused" && (
              <>
                <button type="button" onClick={handleResumeRecording} className="btn btn-primary btn-sm">
                  <Play className="h-4 w-4" />
                  Retomar
                </button>
                <button
                  type="button"
                  onClick={handleStopRecording}
                  className="btn btn-sm bg-rose-600 text-white hover:bg-rose-700"
                >
                  <Square className="h-3.5 w-3.5" />
                  Finalizar
                </button>
              </>
            )}

            {audioFile && recorderState === "ready" && (
              <button
                type="button"
                disabled={processing}
                onClick={handleDiscardAudio}
                className="btn btn-ghost btn-sm"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                Descartar
              </button>
            )}
          </div>
          <p className="text-[11px] text-[var(--muted)]">
            Captura nativa via MediaRecorder (WebM/Opus ou MP4/AAC conforme navegador).
          </p>
        </div>

        <div className="space-y-3 rounded-2xl border border-[color-mix(in_oklab,var(--ink)_9%,transparent)] bg-[var(--paper)]/45 p-4">
          <p className="text-xs font-bold uppercase tracking-wider text-[var(--muted)]">
            Ou enviar áudio já gravado
          </p>
          <label
            className={`flex cursor-pointer items-center justify-center gap-2 rounded-xl border border-dashed border-[color-mix(in_oklab,var(--ink)_20%,transparent)] bg-white px-4 py-3 text-xs font-semibold transition ${
              !consentConfirmed || processing || recorderState === "recording" || recorderState === "paused"
                ? "cursor-not-allowed opacity-50"
                : "hover:border-[var(--brand)] hover:text-[var(--brand)]"
            }`}
          >
            <Upload className="h-4 w-4" />
            <span>Selecionar arquivo de áudio</span>
            <input
              ref={fileInputRef}
              type="file"
              accept="audio/*,.webm,.ogg,.mp4,.m4a,.mp3,.wav,.aac"
              disabled={!consentConfirmed || processing || recorderState === "recording" || recorderState === "paused"}
              onChange={handleFileUploadChange}
              className="sr-only"
            />
          </label>
          <p className="text-[11px] text-[var(--muted)]">
            Formatos: WebM, OGG, MP4, M4A, MP3, WAV ou AAC · Máximo {MAX_AUDIO_MB} MB (~30 min).
          </p>
        </div>
      </div>

      {/* Ready Audio Preview & Process CTA */}
      {audioFile && recorderState === "ready" && (
        <div className="space-y-3 rounded-2xl border border-[color-mix(in_oklab,var(--brand)_25%,transparent)] bg-white p-4">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
            <span className="inline-flex items-center gap-1.5 font-semibold text-[var(--ink)]">
              <FileAudio className="h-4 w-4 text-[var(--brand)]" />
              {audioFile.name} · {formatBytes(audioFile.size)}
            </span>
            <button
              type="button"
              disabled={processing || !consentConfirmed}
              onClick={handleTranscribe}
              className="btn btn-primary btn-sm disabled:opacity-50"
            >
              {processing ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  Transcrevendo e estruturando…
                </>
              ) : (
                <>
                  <Sparkles className="h-4 w-4" />
                  Transcrever e resumir com IA
                </>
              )}
            </button>
          </div>
          {previewUrl && <audio controls src={previewUrl} className="h-9 w-full" />}
        </div>
      )}

      {/* Editable Structured Clinical Draft */}
      {draft && (
        <div className="space-y-4 border-t border-[color-mix(in_oklab,var(--ink)_10%,transparent)] pt-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="font-heading text-lg">Rascunho Estruturado para Revisão</h3>
              <p className="text-[11px] text-[var(--muted)]">
                Gerado por {draft.provider} ({draft.model}). Edite livremente antes de gravar no prontuário.
              </p>
            </div>
            {appointments.length > 0 && (
              <div className="flex items-center gap-2">
                <label htmlFor="audio-note-appointment" className="text-xs font-medium text-[var(--muted)]">
                  Vincular consulta:
                </label>
                <select
                  id="audio-note-appointment"
                  className="input !h-9 !py-1 text-xs"
                  value={selectedAppointmentId}
                  onChange={(e) => setSelectedAppointmentId(e.target.value)}
                >
                  <option value="">Sem vínculo de consulta</option>
                  {appointments.map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.when} · {a.typeName}
                    </option>
                  ))}
                </select>
              </div>
            )}
          </div>

          {/* Alerts / Allergies / Restrictions Suggestion Panel */}
          {hasAlertsOrSuggestions && (
            <div className="space-y-2.5 rounded-2xl border border-amber-300 bg-amber-50/80 p-4 text-xs text-amber-950">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="flex items-center gap-1.5 font-bold">
                  <AlertTriangle className="h-4 w-4 text-amber-700" />
                  Alertas, Alergias e Restrições Detectadas no Áudio
                </p>
                {(draft.suggestedAllergies.length > 0 || draft.suggestedRestrictions.length > 0) && (
                  <button
                    type="button"
                    disabled={applyingProfile || profileApplied}
                    onClick={handleApplyProfileSuggestions}
                    className="btn btn-sm border border-amber-400 bg-white text-amber-950 hover:bg-amber-100 disabled:opacity-60"
                  >
                    {applyingProfile ? (
                      <>
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        Aplicando…
                      </>
                    ) : profileApplied ? (
                      <>
                        <CheckCircle2 className="h-3.5 w-3.5 text-emerald-700" />
                        Aplicado ao perfil
                      </>
                    ) : (
                      "Aplicar sugestões ao perfil do paciente"
                    )}
                  </button>
                )}
              </div>

              {draft.alerts.length > 0 && (
                <ul className="list-disc space-y-0.5 pl-5">
                  {draft.alerts.map((alert) => (
                    <li key={alert}>{alert}</li>
                  ))}
                </ul>
              )}

              <div className="grid gap-2 pt-1 sm:grid-cols-2">
                {draft.suggestedAllergies.length > 0 && (
                  <div className="rounded-xl bg-white/80 p-2.5">
                    <p className="font-semibold text-amber-900">Alergias sugeridas:</p>
                    <p className="mt-0.5">{draft.suggestedAllergies.join(", ")}</p>
                    {existingAllergies && (
                      <p className="mt-1 text-[11px] text-[var(--muted)]">
                        Atual no perfil: {existingAllergies}
                      </p>
                    )}
                  </div>
                )}
                {draft.suggestedRestrictions.length > 0 && (
                  <div className="rounded-xl bg-white/80 p-2.5">
                    <p className="font-semibold text-amber-900">Restrições sugeridas:</p>
                    <p className="mt-0.5">{draft.suggestedRestrictions.join(", ")}</p>
                    {existingRestrictions && (
                      <p className="mt-1 text-[11px] text-[var(--muted)]">
                        Atual no perfil: {existingRestrictions}
                      </p>
                    )}
                  </div>
                )}
              </div>
            </div>
          )}

          {/* Structured Editable Sections */}
          <div className="grid gap-3 md:grid-cols-2">
            <label className="space-y-1 text-xs md:col-span-2">
              <span className="font-semibold text-[var(--ink)]">Resumo Executivo</span>
              <textarea
                className="input min-h-20"
                value={draft.summary}
                onChange={(e) => setDraft((prev) => (prev ? { ...prev, summary: e.target.value } : prev))}
              />
            </label>

            <label className="space-y-1 text-xs">
              <span className="font-semibold text-[var(--ink)]">Queixa Principal e Objetivos</span>
              <textarea
                className="input min-h-24"
                value={draft.objectives}
                onChange={(e) => setDraft((prev) => (prev ? { ...prev, objectives: e.target.value } : prev))}
              />
            </label>

            <label className="space-y-1 text-xs">
              <span className="font-semibold text-[var(--ink)]">Rotina Alimentar / Recordatório</span>
              <textarea
                className="input min-h-24"
                value={draft.dietaryRoutine}
                onChange={(e) => setDraft((prev) => (prev ? { ...prev, dietaryRoutine: e.target.value } : prev))}
              />
            </label>

            <label className="space-y-1 text-xs">
              <span className="font-semibold text-[var(--ink)]">Sintomas e Histórico Clínico</span>
              <textarea
                className="input min-h-24"
                value={draft.symptomsAndHistory}
                onChange={(e) =>
                  setDraft((prev) => (prev ? { ...prev, symptomsAndHistory: e.target.value } : prev))
                }
              />
            </label>

            <label className="space-y-1 text-xs">
              <span className="font-semibold text-[var(--ink)]">
                Hábitos de Vida (Sono, Exercício, Hidratação, Intestino, Estresse)
              </span>
              <textarea
                className="input min-h-24"
                value={draft.lifestyleHabits}
                onChange={(e) => setDraft((prev) => (prev ? { ...prev, lifestyleHabits: e.target.value } : prev))}
              />
            </label>

            <label className="space-y-1 text-xs md:col-span-2">
              <span className="font-semibold text-[var(--ink)]">Conduta Acordada e Próximos Passos</span>
              <textarea
                className="input min-h-24"
                value={draft.agreedConduct}
                onChange={(e) => setDraft((prev) => (prev ? { ...prev, agreedConduct: e.target.value } : prev))}
              />
            </label>
          </div>

          {/* Raw Transcript Toggle */}
          {draft.rawTranscript && (
            <div className="rounded-xl border border-[color-mix(in_oklab,var(--ink)_10%,transparent)] bg-[var(--paper)]/40 p-3">
              <button
                type="button"
                onClick={() => setShowRawTranscript((v) => !v)}
                className="flex w-full items-center justify-between text-xs font-semibold text-[var(--ink)]"
              >
                <span>Transcrição bruta da consulta</span>
                {showRawTranscript ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
              </button>
              {showRawTranscript && (
                <div className="mt-2.5 space-y-2">
                  <textarea
                    className="input min-h-28 text-xs"
                    value={draft.rawTranscript}
                    onChange={(e) => setDraft((prev) => (prev ? { ...prev, rawTranscript: e.target.value } : prev))}
                  />
                  <label className="flex cursor-pointer items-center gap-2 text-xs text-[var(--muted)]">
                    <input
                      type="checkbox"
                      checked={includeRawInNote}
                      onChange={(e) => setIncludeRawInNote(e.target.checked)}
                      className="h-3.5 w-3.5 rounded accent-[var(--brand)]"
                    />
                    <span>Incluir transcrição bruta ao final da nota clínica salva</span>
                  </label>
                </div>
              )}
            </div>
          )}

          <div className="flex flex-wrap items-center justify-end gap-2 pt-1">
            <button
              type="button"
              disabled={savingNote}
              onClick={() => setDraft(null)}
              className="btn btn-ghost btn-sm"
            >
              Descartar rascunho
            </button>
            <button
              type="button"
              disabled={savingNote}
              onClick={handleSaveClinicalNote}
              className="btn btn-primary btn-sm"
            >
              {savingNote ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  Salvando no prontuário…
                </>
              ) : (
                <>
                  <Save className="h-4 w-4" />
                  Salvar no Prontuário (ClinicalNote)
                </>
              )}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
