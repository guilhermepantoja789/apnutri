"use client";

import { useMemo, useState } from "react";
import {
  Bell,
  Bookmark,
  ChefHat,
  Heart,
  MessageSquare,
  Newspaper,
  Pin,
  PlayCircle,
  SendHorizontal,
  Sparkles,
} from "lucide-react";
import { addFeedComment, toggleFeedBookmark, toggleFeedReaction } from "@/app/conta/actions";
import { OptimizedImage } from "@/components/optimized-image";
import { vibrateLight } from "@/lib/device";

export interface SerializedFeedPost {
  id: string;
  title: string;
  bodyMd: string;
  kind: string;
  coverPath: string | null;
  videoUrl: string | null;
  pinned: boolean;
  createdAtLabel: string;
  authorName: string | null;
  liked: boolean;
  saved: boolean;
  reactionsCount: number;
  comments: Array<{ id: string; authorLabel: string; body: string }>;
}

const KIND_CONFIG: Record<
  string,
  {
    label: string;
    stripClass: string;
    pillClass: string;
    Icon: typeof Sparkles;
  }
> = {
  RECIPE: {
    label: "Receita",
    stripClass: "from-emerald-500/12 via-teal-500/8 to-transparent",
    pillClass: "bg-emerald-50 text-emerald-800 border-emerald-200/80",
    Icon: ChefHat,
  },
  TIP: {
    label: "Dica",
    stripClass: "from-amber-500/12 via-orange-400/8 to-transparent",
    pillClass: "bg-amber-50 text-amber-800 border-amber-200/80",
    Icon: Sparkles,
  },
  VIDEO: {
    label: "Vídeo",
    stripClass: "from-sky-500/12 via-cyan-400/8 to-transparent",
    pillClass: "bg-sky-50 text-sky-800 border-sky-200/80",
    Icon: PlayCircle,
  },
  NOTICE: {
    label: "Aviso",
    stripClass: "from-rose-500/12 via-pink-400/8 to-transparent",
    pillClass: "bg-rose-50 text-rose-800 border-rose-200/80",
    Icon: Bell,
  },
};

const FILTERS = [
  { id: "ALL", label: "Todos" },
  { id: "RECIPE", label: "Receitas" },
  { id: "TIP", label: "Dicas" },
  { id: "VIDEO", label: "Vídeos" },
  { id: "NOTICE", label: "Avisos" },
  { id: "SAVED", label: "Salvos" },
] as const;

type FeedFilter = (typeof FILTERS)[number]["id"];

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
        <span>{comments.length > 0 ? `Comentários (${comments.length})` : "Comentar"}</span>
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

export function PatientFeedList({ posts }: { posts: SerializedFeedPost[] }) {
  const [filter, setFilter] = useState<FeedFilter>("ALL");

  const counts = useMemo(() => {
    const map: Record<FeedFilter, number> = {
      ALL: posts.length,
      RECIPE: 0,
      TIP: 0,
      VIDEO: 0,
      NOTICE: 0,
      SAVED: 0,
    };
    for (const p of posts) {
      if (p.kind === "RECIPE") map.RECIPE += 1;
      if (p.kind === "TIP") map.TIP += 1;
      if (p.kind === "VIDEO") map.VIDEO += 1;
      if (p.kind === "NOTICE") map.NOTICE += 1;
      if (p.saved) map.SAVED += 1;
    }
    return map;
  }, [posts]);

  const visiblePosts = useMemo(() => {
    if (filter === "ALL") return posts;
    if (filter === "SAVED") return posts.filter((p) => p.saved);
    return posts.filter((p) => p.kind === filter);
  }, [posts, filter]);

  if (posts.length === 0) {
    return (
      <div className="card flex flex-col items-center justify-center px-6 py-12 text-center">
        <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-2xl bg-[color-mix(in_oklab,var(--brand)_12%,transparent)] text-[var(--brand)]">
          <Newspaper className="h-6 w-6" />
        </div>
        <h2 className="font-heading text-2xl">Ainda sem publicações</h2>
        <p className="mt-1.5 max-w-sm text-sm text-[var(--muted)]">
          Dicas, receitas e novidades da nutricionista aparecerão aqui.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {/* Category Filter Pills */}
      <div className="no-scrollbar flex items-center gap-2 overflow-x-auto pb-0.5" role="tablist" aria-label="Filtrar publicações">
        {FILTERS.filter((f) => f.id === "ALL" || f.id === "SAVED" || counts[f.id] > 0).map((f) => {
          const active = filter === f.id;
          return (
            <button
              key={f.id}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => {
                vibrateLight(8);
                setFilter(f.id);
              }}
              className={`inline-flex shrink-0 items-center gap-1.5 rounded-full px-3.5 py-2 text-xs font-semibold transition active:scale-95 ${
                active
                  ? "bg-[var(--brand)] text-white shadow-xs"
                  : "border border-[color-mix(in_oklab,var(--ink)_10%,transparent)] bg-[var(--surface)] text-[var(--ink)] hover:bg-[var(--paper)]"
              }`}
            >
              <span>{f.label}</span>
              <span
                className={`rounded-full px-1.5 py-0.5 text-[10px] leading-none tabular-nums ${
                  active ? "bg-white/20 text-white" : "bg-[var(--paper)] text-[var(--muted)]"
                }`}
              >
                {counts[f.id]}
              </span>
            </button>
          );
        })}
      </div>

      {visiblePosts.length === 0 ? (
        <div className="card p-8 text-center space-y-2">
          <p className="text-sm font-medium text-[var(--ink)]">Nenhuma publicação neste filtro.</p>
          <button type="button" onClick={() => setFilter("ALL")} className="btn btn-ghost btn-sm">
            Ver todas as publicações
          </button>
        </div>
      ) : (
        <div className="space-y-4">
          {visiblePosts.map((p, idx) => {
            const cfg = KIND_CONFIG[p.kind] || KIND_CONFIG.TIP;
            const KindIcon = cfg.Icon;
            return (
              <article key={p.id} className="card overflow-hidden">
                {p.coverPath ? (
                  <div className="relative aspect-[16/9] max-h-80 w-full bg-[var(--paper)]">
                    <OptimizedImage
                      src={p.coverPath}
                      alt={p.title}
                      width={800}
                      fit="cover"
                      priority={idx === 0}
                      zoomable
                      caption={p.title}
                      className="h-full w-full"
                    />
                    <div className="pointer-events-none absolute inset-x-0 top-0 flex items-center justify-between gap-2 p-3.5">
                      <span className="glass-badge inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-[11px] font-semibold uppercase tracking-wide">
                        {p.pinned && <Pin className="h-3 w-3" />}
                        <KindIcon className="h-3 w-3" />
                        {cfg.label}
                      </span>
                      <span className="glass-badge rounded-full px-2.5 py-1 text-[11px] font-medium">
                        {p.createdAtLabel}
                      </span>
                    </div>
                  </div>
                ) : (
                  <div className={`bg-gradient-to-r ${cfg.stripClass} border-b border-[color-mix(in_oklab,var(--ink)_6%,transparent)] px-4 py-3 sm:px-6`}>
                    <div className="flex items-center justify-between gap-2 text-xs">
                      <span
                        className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 font-semibold uppercase tracking-wide ${cfg.pillClass}`}
                      >
                        {p.pinned && <Pin className="h-3 w-3" />}
                        <KindIcon className="h-3 w-3" />
                        {cfg.label}
                      </span>
                      <span className="text-[var(--muted)]">{p.createdAtLabel}</span>
                    </div>
                  </div>
                )}

                <div className="p-4 sm:p-6 space-y-3.5">
                  <div>
                    <h2 className="font-heading text-2xl leading-snug text-[var(--ink)]">{p.title}</h2>
                    {p.authorName && (
                      <p className="mt-0.5 text-xs text-[var(--muted)]">Por {p.authorName}</p>
                    )}
                  </div>

                  <p className="whitespace-pre-wrap text-sm leading-relaxed text-[var(--ink)]/90">{p.bodyMd}</p>

                  {p.videoUrl && /^https:\/\//i.test(p.videoUrl) && (
                    <a
                      href={p.videoUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="btn btn-ghost btn-sm"
                    >
                      <PlayCircle className="h-4 w-4" />
                      Assistir vídeo
                    </a>
                  )}

                  <div className="flex items-center gap-2 border-t border-[color-mix(in_oklab,var(--ink)_7%,transparent)] pt-3">
                    <form action={toggleFeedReaction}>
                      <input type="hidden" name="postId" value={p.id} />
                      <button type="submit" className={`btn btn-sm ${p.liked ? "btn-primary" : "btn-ghost"}`}>
                        <Heart className={`h-3.5 w-3.5 ${p.liked ? "fill-current" : ""}`} />
                        <span>{p.reactionsCount}</span>
                      </button>
                    </form>
                    <form action={toggleFeedBookmark}>
                      <input type="hidden" name="postId" value={p.id} />
                      <button type="submit" className={`btn btn-sm ${p.saved ? "btn-primary" : "btn-outline"}`}>
                        <Bookmark className={`h-3.5 w-3.5 ${p.saved ? "fill-current" : ""}`} />
                        <span>{p.saved ? "Salvo" : "Salvar"}</span>
                      </button>
                    </form>
                  </div>

                  <FeedCommentsToggle postId={p.id} comments={p.comments} />
                </div>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}
