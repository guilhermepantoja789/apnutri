"use client";

import { useState } from "react";
import { Plus } from "lucide-react";
import { createCommunityPost } from "@/app/conta/actions";
import { ResponsiveDialog } from "@/components/ui/responsive-dialog";

export function ShareAchievementButton({ alias }: { alias: string }) {
  const [open, setOpen] = useState(false);

  return (
    <>
      <button type="button" onClick={() => setOpen(true)} className="btn btn-primary btn-sm shrink-0">
        <Plus className="h-4 w-4" />
        Compartilhar
      </button>

      <ResponsiveDialog
        open={open}
        onClose={() => setOpen(false)}
        size="md"
        title="Compartilhar conquista"
        description={`Publicando no mural como ${alias}.`}
      >
        <form action={createCommunityPost} onSubmit={() => setOpen(false)} className="space-y-4">
          <textarea
            className="input min-h-32"
            name="body"
            placeholder="Compartilhe uma receita que deu certo, uma conquista da semana ou mensagem de incentivo…"
            required
            autoFocus
          />
          <div className="flex items-center justify-end gap-2">
            <button type="button" className="btn btn-ghost btn-sm" onClick={() => setOpen(false)}>
              Cancelar
            </button>
            <button type="submit" className="btn btn-primary btn-sm">
              Publicar no mural
            </button>
          </div>
        </form>
      </ResponsiveDialog>
    </>
  );
}
