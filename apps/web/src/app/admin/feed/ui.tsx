"use client";

import { useState } from "react";
import { Plus } from "lucide-react";
import { saveFeedPost } from "@/app/admin/actions";
import { ResponsiveDialog } from "@/components/ui/responsive-dialog";
import { FormField } from "@/components/admin/form-controls";

export function NewFeedPostButton() {
  const [open, setOpen] = useState(false);

  return (
    <>
      <button type="button" onClick={() => setOpen(true)} className="btn btn-primary btn-sm">
        <Plus className="h-4 w-4" />
        Nova publicação
      </button>

      <ResponsiveDialog
        open={open}
        onClose={() => setOpen(false)}
        variant="drawer"
        size="lg"
        title="Nova publicação no Feed"
        description="Fica imediatamente visível na área de todos os pacientes."
      >
        <form action={saveFeedPost} onSubmit={() => setOpen(false)} className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-3">
            <div className="sm:col-span-2">
              <FormField label="Título da publicação" required>
                <input className="input" name="title" placeholder="Ex.: Como montar um prato equilibrado" required />
              </FormField>
            </div>
            <FormField label="Tipo">
              <select className="input" name="kind" defaultValue="TIP">
                <option value="TIP">Dica nutricional</option>
                <option value="RECIPE">Receita prática</option>
                <option value="VIDEO">Vídeo curto / Link</option>
                <option value="NOTICE">Aviso da clínica</option>
              </select>
            </FormField>
          </div>

          <FormField label="Link de vídeo (opcional)" hint="YouTube ou Reels (HTTPS)">
            <input className="input" name="videoUrl" type="url" placeholder="https://..." />
          </FormField>

          <FormField label="Conteúdo" required>
            <textarea
              className="input min-h-40"
              name="bodyMd"
              placeholder="Escreva o conteúdo da publicação…"
              required
            />
          </FormField>

          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" name="pinned" className="h-4 w-4 accent-[var(--brand)]" />
            Fixar no topo do feed
          </label>

          <div className="flex items-center justify-end gap-2 border-t border-[color-mix(in_oklab,var(--ink)_8%,transparent)] pt-4">
            <button type="button" className="btn btn-ghost btn-sm" onClick={() => setOpen(false)}>
              Cancelar
            </button>
            <button type="submit" className="btn btn-primary btn-sm">
              Publicar no Feed
            </button>
          </div>
        </form>
      </ResponsiveDialog>
    </>
  );
}
