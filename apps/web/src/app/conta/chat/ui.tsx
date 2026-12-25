"use client";

import { useState } from "react";
import { Bot, MessageCircle } from "lucide-react";
import { DirectChat } from "@/components/direct-chat";
import { ChatPanel } from "@/components/chat-panel";
import { vibrateLight } from "@/lib/device";

export function PatientChatTabs() {
  const [tab, setTab] = useState<"nutri" | "bot">("nutri");

  return (
    <div className="flex min-h-0 min-w-0 flex-1 flex-col gap-2.5">
      <div className="segmented shrink-0" role="tablist" aria-label="Tipo de conversa">
        <button
          type="button"
          role="tab"
          aria-selected={tab === "nutri"}
          data-active={tab === "nutri"}
          className="segmented-item"
          onClick={() => {
            vibrateLight(8);
            setTab("nutri");
          }}
        >
          <MessageCircle className="h-4 w-4 shrink-0" />
          <span className="truncate">Nutricionista</span>
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={tab === "bot"}
          data-active={tab === "bot"}
          className="segmented-item"
          onClick={() => {
            vibrateLight(8);
            setTab("bot");
          }}
        >
          <Bot className="h-4 w-4 shrink-0" />
          <span className="truncate">Assistente</span>
        </button>
      </div>

      <div className="flex min-h-0 min-w-0 flex-1 flex-col">
        {tab === "nutri" ? <DirectChat viewerRole="PATIENT" fillHeight /> : <ChatPanel fillHeight />}
      </div>
    </div>
  );
}
