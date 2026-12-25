"use client";

import Link from "next/link";
import { useActionState, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { HeartHandshake, Loader2, Plus, ShieldCheck } from "lucide-react";
import {
  optInCommunity,
  submitCommunityPost,
  toggleCommunityReaction,
  type PatientActionState,
} from "@/app/conta/actions";
import { ActionFeedback, SubmitButton } from "@/components/admin/form-controls";
import { ResponsiveDialog } from "@/components/ui/responsive-dialog";
import { OptimizedImage } from "@/components/optimized-image";
import { getInitials } from "@/lib/admin-labels";

export interface SerializedCommunityPost {
  id: string;
  body: string;
  photoPath: string | null;
  createdAtLabel: string;
  alias: string;
  reacted: boolean;
  reactionsCount: number;
}

export function CommunityWall({
  initialPosts,
  initialNextCursor,
}: {
  initialPosts: SerializedCommunityPost[];
  initialNextCursor: string | null;
}) {
  const [posts, setPosts] = useState<SerializedCommunityPost[]>(initialPosts);
  const [nextCursor, setNextCursor] = useState<string | null>(initialNextCursor);
  const [loadingMore, setLoadingMore] = useState(false);

  useEffect(() => {
    setPosts(initialPosts);
    setNextCursor(initialNextCursor);
  }, [initialPosts, initialNextCursor]);

  async function loadMore() {
    if (!nextCursor || loadingMore) return;
    setLoadingMore(true);
    try {
      const res = await fetch(`/api/community/posts?cursor=${encodeURIComponent(nextCursor)}&limit=20`);
      if (!res.ok) return;
      const data = await res.json();
      const incoming: SerializedCommunityPost[] = data.posts || [];
      setPosts((prev) => {
        const seen = new Set(prev.map((item) => item.id));
        return [...prev, ...incoming.filter((item) => !seen.has(item.id))];
      });
      setNextCursor(data.nextCursor ?? null);
    } finally {
      setLoadingMore(false);
    }
  }

  return (
    <div className="space-y-3 pt-1">
      {posts.map((p) => (
        <div
          key={p.id}
          className="rounded-2xl border border-[color-mix(in_oklab,var(--ink)_8%,transparent)] bg-white p-4 space-y-2.5"
        >
          <div className="flex items-center justify-between gap-2">
            <div className="flex min-w-0 items-center gap-2">
              <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-[color-mix(in_oklab,var(--brand)_12%,transparent)] text-[11px] font-bold text-[var(--brand)]">
                {getInitials(p.alias)}
              </span>
              <strong className="truncate text-xs text-[var(--ink)]">{p.alias}</strong>
            </div>
            <span className="shrink-0 text-[11px] text-[var(--muted)]">{p.createdAtLabel}</span>
          </div>
          {p.photoPath && (
            <OptimizedImage
              src={p.photoPath}
              alt={`Conquista de ${p.alias}`}
              width={800}
              fit="cover"
              zoomable
              className="aspect-[16/10] max-h-72 w-full rounded-xl bg-[var(--paper)]"
            />
          )}
          <p className="whitespace-pre-wrap break-words [overflow-wrap:anywhere] text-sm leading-relaxed text-[var(--ink)]">
            {p.body}
          </p>
          <form action={toggleCommunityReaction}>
            <input type="hidden" name="postId" value={p.id} />
            <button type="submit" className={`btn btn-sm ${p.reacted ? "btn-primary" : "btn-ghost"}`}>
              <HeartHandshake className="h-3.5 w-3.5" />
              <span>Apoiar ({p.reactionsCount})</span>
            </button>
          </form>
        </div>
      ))}
      {posts.length === 0 && (
        <p className="py-4 text-center text-sm text-[var(--muted)]">Seja o primeiro a compartilhar uma conquista!</p>
      )}
      {nextCursor && (
        <div className="flex justify-center pt-2">
          <button
            type="button"
            onClick={() => void loadMore()}
            disabled={loadingMore}
            className="btn btn-ghost btn-sm"
          >
            {loadingMore && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
            <span>{loadingMore ? "Carregando…" : "Carregar mais conquistas"}</span>
          </button>
        </div>
      )}
    </div>
  );
}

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
        <div className="min-w-0 flex-1">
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
