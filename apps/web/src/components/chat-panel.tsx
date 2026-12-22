"use client";

import { useEffect, useRef, useState } from "react";
import { Bot, SendHorizontal } from "lucide-react";
import { vibrateLight } from "@/lib/device";

type Msg = {
  id: string;
  direction: string;
  text: string | null;
  payload?: { options?: { id: string; title: string }[] } | null;
};

export function ChatPanel({ fillHeight = false }: { fillHeight?: boolean }) {
  const [messages, setMessages] = useState<Msg[]>([]);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const scroller = useRef<HTMLDivElement>(null);

  async function load() {
    const res = await fetch("/api/chat");
    if (!res.ok) return;
    const data = await res.json();
    setMessages(data.messages || []);
  }

  useEffect(() => {
    load();
  }, []);

  useEffect(() => {
    scroller.current?.scrollTo({ top: scroller.current.scrollHeight, behavior: "smooth" });
  }, [messages]);

  async function send(input: string, optionId?: string) {
    if (!input.trim() && !optionId) return;
    vibrateLight(10);
    setBusy(true);
    setText("");
    try {
      const res = await fetch("/api/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ text: input, optionId }),
      });
      if (res.ok) {
        const data = await res.json();
        setMessages(data.messages || []);
      }
    } finally {
      setBusy(false);
    }
  }

  const last = [...messages].reverse().find((m) => m.direction === "OUT" && m.payload?.options?.length);

  return (
    <div
      className={`card flex min-w-0 flex-col overflow-hidden ${
        fillHeight ? "min-h-0 flex-1" : "h-[min(68dvh,620px)] min-h-[380px]"
      }`}
    >
      <div className="flex shrink-0 items-center gap-2.5 border-b border-[color-mix(in_oklab,var(--ink)_7%,transparent)] bg-[var(--paper)]/45 px-3.5 py-2.5 sm:px-4 sm:py-3">
        <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-[color-mix(in_oklab,var(--brand)_12%,transparent)] text-[var(--brand)]">
          <Bot className="h-4 w-4" />
        </div>
        <div className="min-w-0 flex-1">
          <p className="font-heading truncate text-base leading-tight text-[var(--ink)]">Assistente automático</p>
          <p className="text-[11px] leading-snug text-[var(--muted)]">Agendamentos, dúvidas rápidas e lembretes</p>
        </div>
      </div>

      <div
        ref={scroller}
        className="pwa-scroll flex flex-col gap-2.5 bg-[color-mix(in_oklab,var(--paper)_55%,transparent)] px-3 py-3.5 sm:px-4 sm:py-4"
      >
        {messages.length === 0 && (
          <p className="py-10 text-center text-sm text-[var(--muted)]">
            Envie um “Oi” para iniciar o atendimento automático.
          </p>
        )}
        {messages.map((m) => (
          <div
            key={m.id}
            className={`flex min-w-0 flex-col ${m.direction === "OUT" ? "items-start" : "items-end"}`}
          >
            <div
              className={`min-w-0 max-w-[88%] px-3.5 py-2.5 text-sm leading-relaxed whitespace-pre-wrap break-words [overflow-wrap:anywhere] sm:max-w-[82%] ${
                m.direction === "OUT" ? "chat-bubble-in" : "chat-bubble-out"
              }`}
            >
              {m.text}
            </div>
          </div>
        ))}
      </div>

      {last?.payload?.options && (
        <div className="flex max-h-36 shrink-0 flex-wrap gap-1.5 overflow-y-auto border-t border-[color-mix(in_oklab,var(--ink)_7%,transparent)] bg-[var(--paper)]/40 px-3 py-2.5">
          {last.payload.options.map((o) => (
            <button
              key={o.id}
              type="button"
              className="btn btn-ghost btn-sm text-left leading-snug"
              disabled={busy}
              onClick={() => send(o.title, o.id)}
            >
              {o.title}
            </button>
          ))}
        </div>
      )}

      <form
        className="flex shrink-0 items-center gap-2 border-t border-[color-mix(in_oklab,var(--ink)_8%,transparent)] bg-[var(--surface)] px-2.5 py-2 sm:px-3"
        onSubmit={(e) => {
          e.preventDefault();
          send(text);
        }}
      >
        <input
          className="input !min-h-[42px] min-w-0 flex-1 !rounded-full !bg-[var(--paper)]/70 !px-3.5 !py-2 sm:!px-4"
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder="Escreva ou toque em uma opção…"
        />
        <button
          type="submit"
          disabled={busy || !text.trim()}
          className="btn-icon !h-10 !w-10 shrink-0 bg-[var(--brand)] text-white shadow-sm disabled:opacity-40 sm:!h-11 sm:!w-11"
          aria-label="Enviar"
        >
          <SendHorizontal className="h-4 w-4" />
        </button>
      </form>
    </div>
  );
}
