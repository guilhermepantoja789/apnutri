"use client";

import Link from "next/link";
import { useActionState, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Plus, ShieldCheck } from "lucide-react";
import {
  optInCommunity,
  submitCommunityPost,
  type PatientActionState,
} from "@/app/conta/actions";
import { ActionFeedback, SubmitButton } from "@/components/admin/form-controls";
import { ResponsiveDialog } from "@/components/ui/responsive-dialog";

export function CommunityOptInForm({ defaultAlias = "" }: { defaultAlias?: string }) {
  const router = useRouter();
  const [state, action] = useActionState<PatientActionState, FormData>(optInCommunity, null);
  const [alias, setAlias] = useState(defaultAlias);
  const [accepted, setAccepted] = useState(false);

  useEffect(() => {
    if (state?.ok) {
      router.refresh();
    }
  }, [state, router]);

  return (
    <div className="space-y-3 rounded-2xl bg-[var(--paper)]/75 p-4 text-sm">
      <div className="flex items-start gap-3">
        <ShieldCheck className="mt-0.5 h-5 w-5 shrink-0 text-[var(--brand)]" />
        <div>
          <p className="font-semibold text-[var(--ink)]">Sua privacidade em primeiro lugar (LGPD)</p>
          <p className="mt-1 text-xs leading-relaxed text-[var(--muted)]">
            Escolha como deseja aparecer no mural da comunidade e confirme seu consentimento. Você pode alterar ou
            desativar a qualquer momento em{" "}
            <Link href="/conta/dados" className="font-semibold text-[var(--brand)] underline">
              Meus dados
            </Link>
            .
          </p>
        </div>
      </div>

      <form action={action} className="space-y-3 pt-1">
        <label className="block space-y-1.5 text-xs font-semibold text-[var(--ink)]">
          <span>Apelido na Comunidade (protege seu nome real)</span>
          <input
            className="input"
            name="communityAlias"
            maxLength={32}
            placeholder="Ex.: Ana S. ou Apelido"
            value={alias}
            onChange={(e) => setAlias(e.target.value)}
          />
        </label>

        <label className="flex min-h-[44px] cursor-pointer items-center gap-3 rounded-2xl border border-[color-mix(in_oklab,var(--ink)_8%,transparent)] bg-[var(--surface)] px-3.5 py-2.5 text-xs leading-relaxed text-[var(--ink)]">
          <input
            type="checkbox"
            name="communityOptIn"
            checked={accepted}
            onChange={(e) => setAccepted(e.target.checked)}
            className="h-4 w-4 shrink-0 accent-[var(--brand)]"
          />
          <span>Confirmo que quero participar do mural da Comunidade (LGPD opt-in)</span>
        </label>

        <ActionFeedback state={state} />

        <SubmitButton pendingLabel="Confirmando…" size="sm" className="w-full sm:w-auto">
          Confirmar participação
        </SubmitButton>
      </form>
    </div>
  );
}

export function ShareAchievementButton({ alias }: { alias: string }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [body, setBody] = useState("");
  const [lastSuccess, setLastSuccess] = useState<string | null>(null);
  const [state, action] = useActionState<PatientActionState, FormData>(submitCommunityPost, null);
  const [handledTs, setHandledTs] = useState<number | undefined>(undefined);

  useEffect(() => {
    if (!state?.ok || !state.ts || state.ts === handledTs) return;
    setHandledTs(state.ts);
    setBody("");
    setOpen(false);
    setLastSuccess(state.message);
    router.refresh();
  }, [state, handledTs, router]);

  useEffect(() => {
    if (!lastSuccess) return;
    const timer = window.setTimeout(() => setLastSuccess(null), 5000);
    return () => window.clearTimeout(timer);
  }, [lastSuccess]);

  return (
    <>
      <button
        type="button"
        onClick={() => {
          setLastSuccess(null);
          setOpen(true);
        }}
        className="btn btn-primary btn-sm shrink-0"
      >
        <Plus className="h-4 w-4" />
        Compartilhar
      </button>

      {lastSuccess && (
        <div className="w-full">
          <ActionFeedback state={{ ok: true, message: lastSuccess }} />
        </div>
      )}

      <ResponsiveDialog
        open={open}
        onClose={() => setOpen(false)}
        size="md"
        title="Compartilhar conquista"
        description={`Publicando no mural como ${alias}.`}
      >
        <form action={action} className="space-y-4">
          <textarea
            className="input min-h-32"
            name="body"
            placeholder="Compartilhe uma receita que deu certo, uma conquista da semana ou mensagem de incentivo…"
            required
            value={body}
            onChange={(e) => setBody(e.target.value)}
          />
          {state && !state.ok && state.ts !== handledTs && <ActionFeedback state={state} />}
          <div className="flex items-center justify-end gap-2">
            <button type="button" className="btn btn-ghost btn-sm" onClick={() => setOpen(false)}>
              Cancelar
            </button>
            <SubmitButton pendingLabel="Publicando…" size="sm">
              Publicar no mural
            </SubmitButton>
          </div>
        </form>
      </ResponsiveDialog>
    </>
  );
}
