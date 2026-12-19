"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { compressImageFile, vibrateLight } from "@/lib/device";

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

export function DirectChat({
  patientId,
  viewerRole,
}: {
  patientId?: string;
  viewerRole: "ADMIN" | "PATIENT";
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
  const bottomRef = useRef<HTMLDivElement>(null);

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
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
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
        vibrateLight();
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
        vibrateLight();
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
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const rec = new MediaRecorder(stream);
      chunksRef.current = [];
      recStartRef.current = Date.now();
      rec.ondataavailable = (ev) => {
        if (ev.data.size > 0) chunksRef.current.push(ev.data);
      };
      rec.onstop = async () => {
        stream.getTracks().forEach((t) => t.stop());
        const blob = new Blob(chunksRef.current, { type: rec.mimeType || "audio/webm" });
        const durationSec = Math.max(1, Math.round((Date.now() - recStartRef.current) / 1000));
        const file = new File([blob], "audio.webm", { type: blob.type });
        const fd = new FormData();
        if (patientId) fd.append("patientId", patientId);
        fd.append("type", "AUDIO");
        fd.append("durationSec", String(durationSec));
        fd.append("file", file);
        setSending(true);
        await fetch("/api/messages", { method: "POST", body: fd });
        setSending(false);
        await load();
      };
      recorderRef.current = rec;
      rec.start();
      setRecording(true);
      vibrateLight(25);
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
    <div className="card flex flex-col p-4 md:p-5">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b pb-3">
        <div>
          <p className="font-heading text-lg">
            {viewerRole === "ADMIN" ? "Conversa direta 1:1" : "Falar diretamente com a nutricionista"}
          </p>
          <p className="text-xs text-[var(--muted)]">Texto, fotos de refeições e áudios curtos</p>
        </div>
        {viewerRole === "ADMIN" && (
          <div className="flex gap-1">
            <button
              type="button"
              className={`btn !px-3 !py-1 text-xs ${mode === "HUMAN" ? "btn-primary" : "btn-ghost"}`}
              onClick={() => switchMode("HUMAN")}
            >
              Atendimento humano
            </button>
            <button
              type="button"
              className={`btn !px-3 !py-1 text-xs ${mode === "BOT" ? "btn-primary" : "btn-ghost"}`}
              onClick={() => switchMode("BOT")}
            >
              Modo bot
            </button>
          </div>
        )}
      </div>

      <div className="my-4 flex max-h-[52vh] min-h-[260px] flex-col gap-3 overflow-y-auto pr-1">
        {messages.length === 0 && (
          <p className="text-center text-sm text-[var(--muted)] py-8">
            Nenhuma mensagem ainda. Envie uma dúvida, foto do prato ou áudio curto!
          </p>
        )}
        {messages.map((m) => {
          const mine = m.senderRole === viewerRole;
          return (
            <div key={m.id} className={`flex flex-col ${mine ? "items-end" : "items-start"}`}>
              <div className={`max-w-[82%] p-3 text-sm ${mine ? "chat-bubble-out" : "chat-bubble-in border"}`}>
                {m.mediaPath && (m.type === "IMAGE" || m.type === "MEAL_PHOTO") && (
                  <img src={m.mediaPath} alt="Foto enviada" className="mb-2 max-h-56 rounded-lg object-cover" />
                )}
                {m.mediaPath && m.type === "AUDIO" && (
                  <audio controls src={m.mediaPath} className="mb-1 max-w-full" />
                )}
                {m.text && <p className="whitespace-pre-wrap">{m.text}</p>}
                <p className="mt-1 text-[10px] text-[var(--muted)] text-right">
                  {new Date(m.createdAt).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" })}
                  {mine && m.readAt ? " · lido" : ""}
                </p>
              </div>
            </div>
          );
        })}
        <div ref={bottomRef} />
      </div>

      {error && <p className="mb-2 text-xs text-red-700">{error}</p>}

      <form onSubmit={sendText} className="flex flex-wrap items-center gap-2">
        <label className="btn btn-ghost cursor-pointer !px-3 !py-2 text-xs" title="Enviar foto">
          Foto
          <input type="file" accept="image/*" capture="environment" className="hidden" onChange={sendPhoto} />
        </label>
        <button
          type="button"
          className={`btn !px-3 !py-2 text-xs ${recording ? "bg-red-600 text-white" : "btn-ghost"}`}
          onClick={toggleAudio}
        >
          {recording ? "Parar áudio" : "Áudio"}
        </button>
        <input
          className="input flex-1 !py-2 text-sm"
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder="Escreva sua mensagem…"
        />
        <button className="btn btn-primary !px-4 !py-2 text-sm" disabled={sending}>
          Enviar
        </button>
      </form>
    </div>
  );
}
