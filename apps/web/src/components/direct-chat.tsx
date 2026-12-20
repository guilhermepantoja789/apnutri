"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Camera, Mic, Square, SendHorizontal, Check, CheckCheck, MessageCircle, Volume2 } from "lucide-react";
import { compressImageFile, vibrateLight } from "@/lib/device";
import { pickSupportedAudioMimeType, prepareUploadableAudioFile } from "@/lib/audio";

interface DirectMsg {
  id: string;
  senderRole: string;
  type: "TEXT" | "IMAGE" | "AUDIO" | "MEAL_PHOTO";
  text?: string | null;
  mediaPath?: string | null;
  mediaDurationSec?: number | null;
  readAt?: string | null;
  createdAt: string;
}

function ChatAudioPlayer({ src, durationSec }: { src: string; durationSec?: number | null }) {
  const [failed, setFailed] = useState(false);

  if (failed) {
    return (
      <div className="mb-1.5 flex items-center gap-2 rounded-xl border border-[color-mix(in_oklab,var(--ink)_10%,transparent)] bg-[var(--paper)]/70 px-3 py-2 text-xs text-[var(--muted)]">
        <Volume2 className="h-4 w-4 shrink-0 text-[var(--brand)]" />
        <div className="min-w-0 flex-1">
          <p className="font-medium text-[var(--ink)]">Áudio não reproduzível neste navegador</p>
          <a href={src} target="_blank" rel="noreferrer" className="text-[11px] font-semibold text-[var(--brand)] underline">
            Abrir ou baixar áudio{durationSec ? ` (${durationSec}s)` : ""}
          </a>
        </div>
      </div>
    );
  }

  return (
    <audio
      controls
      playsInline
      preload="metadata"
      src={src}
      onError={() => setFailed(true)}
      className="mb-1.5 h-10 w-56 max-w-full"
    />
  );
}

export function DirectChat({
  patientId,
  viewerRole,
  fillHeight = false,
}: {
  patientId?: string;
  viewerRole: "ADMIN" | "PATIENT";
  fillHeight?: boolean;
}) {
  const [messages, setMessages] = useState<DirectMsg[]>([]);
  const [mode, setMode] = useState<"BOT" | "HUMAN">("HUMAN");
  const [text, setText] = useState("");
  const [sending, setSending] = useState(false);
  const [recording, setRecording] = useState(false);
  const [error, setError] = useState("");

  const recorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const recStartRef = useRef<number>(0);
  const scrollerRef = useRef<HTMLDivElement>(null);

  const load = useCallback(async () => {
    const q = patientId ? `?patientId=${encodeURIComponent(patientId)}` : "";
    const res = await fetch(`/api/messages${q}`);
    if (!res.ok) return;
    const data = await res.json();
    setMessages(data.messages || []);
    if (data.thread?.mode) setMode(data.thread.mode);
  }, [patientId]);

  useEffect(() => {
    load();
    const timer = setInterval(load, 6000);
    return () => clearInterval(timer);
  }, [load]);

  useEffect(() => {
    const el = scrollerRef.current;
    if (!el) return;
    el.scrollTo({ top: el.scrollHeight, behavior: "smooth" });
  }, [messages.length]);

  async function sendText(e: React.FormEvent) {
    e.preventDefault();
    if (!text.trim() || sending) return;
    setSending(true);
    setError("");
    try {
      const res = await fetch("/api/messages", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ patientId, text }),
      });
      if (!res.ok) setError("Não foi possível enviar.");
      else {
        setText("");
        vibrateLight(12);
        await load();
      }
    } finally {
      setSending(false);
    }
  }

  async function sendPhoto(e: React.ChangeEvent<HTMLInputElement>) {
    const raw = e.target.files?.[0];
    if (!raw) return;
    setSending(true);
    setError("");
    try {
      const compressed = await compressImageFile(raw);
      const fd = new FormData();
      if (patientId) fd.append("patientId", patientId);
      fd.append("type", viewerRole === "PATIENT" ? "MEAL_PHOTO" : "IMAGE");
      fd.append("file", compressed);
      if (text.trim()) fd.append("text", text.trim());
      const res = await fetch("/api/messages", { method: "POST", body: fd });
      if (res.ok) {
        setText("");
        vibrateLight(12);
        await load();
      } else {
        setError("Erro ao enviar imagem.");
      }
    } finally {
      setSending(false);
      e.target.value = "";
    }
  }

  async function toggleAudio() {
    if (recording) {
      recorderRef.current?.stop();
      setRecording(false);
      return;
    }
    if (typeof MediaRecorder === "undefined" || !navigator.mediaDevices?.getUserMedia) {
      setError("Gravação de áudio não suportada neste navegador.");
      return;
    }
    setError("");
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const preferredMime = pickSupportedAudioMimeType();
      let rec: MediaRecorder;
      try {
        rec = preferredMime ? new MediaRecorder(stream, { mimeType: preferredMime }) : new MediaRecorder(stream);
      } catch {
        rec = new MediaRecorder(stream);
      }
      chunksRef.current = [];
      recStartRef.current = Date.now();
      rec.ondataavailable = (ev) => {
        if (ev.data.size > 0) chunksRef.current.push(ev.data);
      };
      rec.onstop = async () => {
        stream.getTracks().forEach((t) => t.stop());
        if (chunksRef.current.length === 0) return;
        setSending(true);
        try {
          const durationSec = Math.max(1, Math.round((Date.now() - recStartRef.current) / 1000));
          const file = await prepareUploadableAudioFile(chunksRef.current, rec.mimeType, preferredMime);
          if (file.size === 0) {
            setError("Áudio muito curto. Tente gravar novamente.");
            return;
          }
          const fd = new FormData();
          if (patientId) fd.append("patientId", patientId);
          fd.append("type", "AUDIO");
          fd.append("durationSec", String(durationSec));
          fd.append("file", file);
          const res = await fetch("/api/messages", { method: "POST", body: fd });
          if (!res.ok) {
            const payload = await res.json().catch(() => null);
            setError(payload?.error || "Não foi possível enviar o áudio.");
          } else {
            vibrateLight(12);
            await load();
          }
        } catch {
          setError("Erro ao processar ou enviar o áudio.");
        } finally {
          setSending(false);
        }
      };
      recorderRef.current = rec;
      rec.start();
      setRecording(true);
      vibrateLight(22);
    } catch {
      setError("Permita o acesso ao microfone para enviar áudio.");
    }
  }

  async function switchMode(nextMode: "BOT" | "HUMAN") {
    await fetch("/api/messages", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ patientId, mode: nextMode }),
    });
    setMode(nextMode);
  }

  return (
    <div
      className={`card flex flex-col overflow-hidden ${
        fillHeight ? "min-h-0 flex-1" : "h-[min(68dvh,620px)] min-h-[380px]"
      }`}
    >
      {/* Header */}
      <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-b border-[color-mix(in_oklab,var(--ink)_7%,transparent)] bg-[var(--paper)]/45 px-4 py-3">
        <div className="min-w-0">
          <p className="font-heading truncate text-base leading-tight text-[var(--ink)] sm:text-lg">
            {viewerRole === "ADMIN" ? "Conversa direta 1:1" : "Chat com a nutricionista"}
          </p>
          <p className="text-[11px] text-[var(--muted)]">Texto, fotos de refeições e áudios curtos</p>
        </div>
        {viewerRole === "ADMIN" && (
          <div className="flex gap-1">
            <button
              type="button"
              className={`btn btn-sm ${mode === "HUMAN" ? "btn-primary" : "btn-ghost"}`}
              onClick={() => switchMode("HUMAN")}
            >
              Humano
            </button>
            <button
              type="button"
              className={`btn btn-sm ${mode === "BOT" ? "btn-primary" : "btn-ghost"}`}
              onClick={() => switchMode("BOT")}
            >
              Bot
            </button>
          </div>
        )}
      </div>

      {/* Messages scroller */}
      <div
        ref={scrollerRef}
        className="pwa-scroll flex flex-col gap-2.5 bg-[color-mix(in_oklab,var(--paper)_55%,transparent)] px-3.5 py-4 sm:px-4"
      >
        {messages.length === 0 && (
          <div className="my-auto flex flex-col items-center justify-center py-8 text-center">
            <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-2xl bg-[color-mix(in_oklab,var(--brand)_12%,transparent)] text-[var(--brand)]">
              <MessageCircle className="h-6 w-6" />
            </div>
            <p className="text-sm font-semibold text-[var(--ink)]">Nenhuma mensagem ainda</p>
            <p className="mt-1 max-w-xs text-xs text-[var(--muted)]">
              Envie uma dúvida, a foto do seu prato ou um áudio curto para começar.
            </p>
          </div>
        )}
        {messages.map((m) => {
          const mine = m.senderRole === viewerRole;
          return (
            <div key={m.id} className={`flex flex-col ${mine ? "items-end" : "items-start"}`}>
              <div className={`max-w-[84%] px-3.5 py-2.5 text-sm leading-relaxed ${mine ? "chat-bubble-out" : "chat-bubble-in"}`}>
                {m.mediaPath && (m.type === "IMAGE" || m.type === "MEAL_PHOTO") && (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={m.mediaPath} alt="Foto enviada" className="mb-2 max-h-60 w-full rounded-xl object-cover" />
                )}
                {m.mediaPath && m.type === "AUDIO" && (
                  <ChatAudioPlayer src={m.mediaPath} durationSec={m.mediaDurationSec} />
                )}
                {m.text && <p className="whitespace-pre-wrap break-words">{m.text}</p>}
                <div className="mt-1 flex items-center justify-end gap-1 text-[10px] text-[var(--muted)]">
                  <span>{new Date(m.createdAt).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" })}</span>
                  {mine &&
                    (m.readAt ? (
                      <CheckCheck className="h-3 w-3 text-[var(--brand)]" />
                    ) : (
                      <Check className="h-3 w-3 opacity-60" />
                    ))}
                </div>
              </div>
            </div>
          );
        })}
      </div>

      {error && (
        <div className="shrink-0 border-t border-rose-200 bg-rose-50 px-4 py-1.5 text-xs font-medium text-rose-800">
          {error}
        </div>
      )}

      {/* Docked Native Composer Bar */}
      <form
        onSubmit={sendText}
        className="flex shrink-0 items-center gap-1.5 border-t border-[color-mix(in_oklab,var(--ink)_8%,transparent)] bg-[var(--surface)] px-2.5 py-2 sm:px-3"
      >
        <label
          className="btn-icon shrink-0 cursor-pointer text-[var(--muted)] hover:bg-[var(--paper)] hover:text-[var(--brand)]"
          title="Enviar foto"
          aria-label="Enviar foto"
        >
          <Camera className="h-5 w-5" />
          <input type="file" accept="image/*" capture="environment" className="hidden" onChange={sendPhoto} />
        </label>

        <button
          type="button"
          className={`btn-icon shrink-0 ${
            recording
              ? "animate-pulse bg-rose-600 text-white"
              : "text-[var(--muted)] hover:bg-[var(--paper)] hover:text-[var(--brand)]"
          }`}
          onClick={toggleAudio}
          title={recording ? "Parar gravação" : "Gravar áudio"}
          aria-label={recording ? "Parar gravação de áudio" : "Gravar áudio"}
        >
          {recording ? <Square className="h-4 w-4 fill-current" /> : <Mic className="h-5 w-5" />}
        </button>

        <input
          className="input !min-h-[42px] flex-1 !rounded-full !bg-[var(--paper)]/70 !px-4 !py-2"
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder={recording ? "Gravando áudio…" : "Escreva sua mensagem…"}
          disabled={recording}
        />

        <button
          type="submit"
          disabled={sending || !text.trim()}
          className="btn-icon shrink-0 bg-[var(--brand)] text-white shadow-sm disabled:opacity-40"
          aria-label="Enviar mensagem"
        >
          <SendHorizontal className="h-4 w-4" />
        </button>
      </form>
    </div>
  );
}
