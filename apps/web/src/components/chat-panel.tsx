"use client";

import { useEffect, useRef, useState } from "react";

type Msg = { id: string; direction: string; text: string | null; payload?: { options?: { id: string; title: string }[] } | null };

export function ChatPanel() {
  const [messages, setMessages] = useState<Msg[]>([]);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const scroller = useRef<HTMLDivElement>(null);

  async function load() {
    const res = await fetch("/api/chat");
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
    if (!input && !optionId) return;
    setBusy(true);
    setText("");
    const res = await fetch("/api/chat", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ text: input, optionId }),
    });
    const data = await res.json();
    setMessages(data.messages || []);
    setBusy(false);
  }

  const last = [...messages].reverse().find((m) => m.direction === "OUT" && m.payload?.options?.length);

  return (
    <div className="card flex h-[70dvh] flex-col">
      <div ref={scroller} className="flex-1 space-y-3 overflow-y-auto p-4">
        {messages.map((m) => (
          <div key={m.id} className={`max-w-[85%] px-4 py-3 text-sm ${m.direction === "OUT" ? "chat-bubble-out" : "chat-bubble-in ml-auto"}`}>
            {m.text}
          </div>
        ))}
      </div>
      {last?.payload?.options && (
        <div className="flex flex-wrap gap-2 border-t px-4 py-3">
          {last.payload.options.map((o) => (
            <button key={o.id} className="btn btn-ghost text-sm" disabled={busy} onClick={() => send(o.title, o.id)}>
              {o.title}
            </button>
          ))}
        </div>
      )}
      <form
        className="flex gap-2 border-t p-3"
        onSubmit={(e) => {
          e.preventDefault();
          send(text);
        }}
      >
        <input className="input" value={text} onChange={(e) => setText(e.target.value)} placeholder="Escreva ou toque em uma opção" />
        <button className="btn btn-primary" disabled={busy}>
          Enviar
        </button>
      </form>
    </div>
  );
}
