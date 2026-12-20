"use client";

import { useState } from "react";
import { ClipboardCheck } from "lucide-react";
import { saveFollowUp } from "@/app/conta/actions";
import { ResponsiveDialog } from "@/components/ui/responsive-dialog";

export function AnswerFollowUpButton({
  followUpId,
  title,
  questions,
}: {
  followUpId: string;
  title: string;
  questions: Array<{ id: string; label: string }>;
}) {
  const [open, setOpen] = useState(false);

  return (
    <>
      <button type="button" onClick={() => setOpen(true)} className="btn btn-primary btn-sm">
        <ClipboardCheck className="h-4 w-4" />
        Responder check-in
      </button>

      <ResponsiveDialog
        open={open}
        onClose={() => setOpen(false)}
        size="md"
        title={title}
        description="Responda rapidamente para ajudar sua nutricionista a ajustar seu acompanhamento."
      >
        <form action={saveFollowUp} onSubmit={() => setOpen(false)} className="space-y-4">
          <input type="hidden" name="id" value={followUpId} />
          {questions.map((q) => (
            <label key={q.id} className="block space-y-1.5 text-sm">
              <span className="font-semibold text-[var(--ink)]">{q.label}</span>
              <textarea className="input min-h-24" name={q.id} placeholder="Escreva sua resposta…" required />
            </label>
          ))}
          <div className="flex items-center justify-end gap-2 pt-2">
            <button type="button" className="btn btn-ghost btn-sm" onClick={() => setOpen(false)}>
              Cancelar
            </button>
            <button type="submit" className="btn btn-primary btn-sm">
              Enviar respostas
            </button>
          </div>
        </form>
      </ResponsiveDialog>
    </>
  );
}
