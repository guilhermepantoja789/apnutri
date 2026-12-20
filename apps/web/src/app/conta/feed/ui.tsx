"use client";

import { useState } from "react";
import { MessageSquare, SendHorizontal } from "lucide-react";
import { addFeedComment } from "@/app/conta/actions";

export function FeedCommentsToggle({
  postId,
  comments,
}: {
  postId: string;
  comments: Array<{ id: string; authorLabel: string; body: string }>;
}) {
  const [open, setOpen] = useState(false);

  return (
    <div className="space-y-2 pt-1">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--muted)] hover:text-[var(--ink)]"
      >
        <MessageSquare className="h-3.5 w-3.5" />
        <span>
          {comments.length > 0 ? `Comentários (${comments.length})` : "Comentar"}
        </span>
      </button>

      {open && (
        <div className="space-y-2 pt-1">
          {comments.map((c) => (
            <div key={c.id} className="rounded-2xl bg-[var(--paper)]/75 px-3.5 py-2.5 text-xs leading-relaxed">
              <strong className="text-[var(--ink)]">{c.authorLabel}</strong>{" "}
              <span className="text-[var(--ink)]/85">{c.body}</span>
            </div>
          ))}
          <form action={addFeedComment} className="flex items-center gap-2 pt-1">
            <input type="hidden" name="postId" value={postId} />
            <input
              className="input !min-h-[42px] !rounded-full !bg-[var(--paper)]/70 !px-4"
              name="body"
              placeholder="Escreva um comentário ou dúvida…"
              required
              autoFocus
            />
            <button
              type="submit"
              className="btn-icon shrink-0 bg-[var(--brand)] text-white"
              aria-label="Enviar comentário"
            >
              <SendHorizontal className="h-4 w-4" />
            </button>
          </form>
        </div>
      )}
    </div>
  );
}
