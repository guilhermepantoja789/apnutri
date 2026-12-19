"use client";

import { useState } from "react";
import { DirectChat } from "@/components/direct-chat";
import { ChatPanel } from "@/components/chat-panel";

export function PatientChatTabs() {
  const [tab, setTab] = useState<"nutri" | "bot">("nutri");

  return (
    <div className="space-y-4">
      <div className="flex gap-2">
        <button
          type="button"
          className={`btn text-sm ${tab === "nutri" ? "btn-primary" : "btn-ghost"}`}
          onClick={() => setTab("nutri")}
        >
          Nutricionista (1:1)
        </button>
        <button
          type="button"
          className={`btn text-sm ${tab === "bot" ? "btn-primary" : "btn-ghost"}`}
          onClick={() => setTab("bot")}
        >
          Assistente automático
        </button>
      </div>

      {tab === "nutri" ? <DirectChat viewerRole="PATIENT" /> : <ChatPanel />}
    </div>
  );
}
