"use client";

import Link from "next/link";
import { useEffect, useMemo, useState, useTransition } from "react";
import {
  AlertTriangle,
  Bookmark,
  Check,
  Clock,
  Copy,
  ExternalLink,
  Flower2,
  MessageCircle,
  Package,
  Pill,
  Search,
  ShieldCheck,
  ShoppingBag,
  Sparkles,
  Star,
  Stethoscope,
  Ticket,
  Utensils,
} from "lucide-react";
import { toggleRecommendationBookmark } from "@/app/conta/actions";
import { OptimizedImage } from "@/components/optimized-image";
import { ResponsiveDialog } from "@/components/ui/responsive-dialog";
import { vibrateLight } from "@/lib/device";
import {
  RECOMMENDATION_CATEGORIES,
  RECOMMENDATION_CATEGORY_MAP,
  filterVitrineItems,
  getEffectiveCautionNote,
  sortVitrineItems,
  type RecommendationCategoryKey,
} from "@/lib/vitrine";

export interface SerializedVitrineItem {
  id: string;
  title: string;
  brand: string | null;
  category: RecommendationCategoryKey;
  subtitle: string | null;
  description: string;
  dosageNote: string | null;
  timingLabel: string | null;
  cautionNote: string | null;
  coverPath: string | null;
  externalUrl: string | null;
  externalLabel: string | null;
  couponCode: string | null;
  priceHint: string | null;
  tags: string[];
  featured: boolean;
  sortOrder: number;
  createdAt: string;
  createdAtLabel: string;
  authorName: string | null;
  saved: boolean;
}

const CATEGORY_ICONS: Record<RecommendationCategoryKey, typeof Pill> = {
  SUPPLEMENT: Pill,
  MEDICATION: Stethoscope,
  PHYTOTHERAPIC: Flower2,
  FOOD_PRODUCT: Utensils,
  ACCESSORY: Package,
  OTHER: Sparkles,
};

type VitrineFilter = RecommendationCategoryKey | "ALL" | "SAVED";

export function PatientVitrineHub({
  initialItems,
  initialCategory = "ALL",
  initialItemId,
}: {
  initialItems: SerializedVitrineItem[];
  initialCategory?: VitrineFilter;
  initialItemId?: string;
}) {
  const [items, setItems] = useState<SerializedVitrineItem[]>(initialItems);
  const [category, setCategory] = useState<VitrineFilter>(initialCategory);
  const [query, setQuery] = useState("");
  const [selectedId, setSelectedId] = useState<string | null>(() => {
    if (!initialItemId) return null;
    return initialItems.some((item) => item.id === initialItemId) ? initialItemId : null;
  });
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [, startTransition] = useTransition();

  useEffect(() => {
    setItems(initialItems);
  }, [initialItems]);

  const savedCount = useMemo(() => items.filter((item) => item.saved).length, [items]);

  const categoryCounts = useMemo(() => {
    const counts: Record<string, number> = { ALL: items.length, SAVED: savedCount };
    for (const cat of RECOMMENDATION_CATEGORIES) counts[cat.id] = 0;
    for (const item of items) {
      counts[item.category] = (counts[item.category] || 0) + 1;
    }
    return counts;
  }, [items, savedCount]);

  const featuredItems = useMemo(
    () => sortVitrineItems(items.filter((item) => item.featured)),
    [items],
  );

  const visibleItems = useMemo(() => {
    const matched = filterVitrineItems(items, { category, query });
    return sortVitrineItems(matched);
  }, [items, category, query]);

  const selectedItem = useMemo(
    () => (selectedId ? items.find((item) => item.id === selectedId) ?? null : null),
    [items, selectedId],
  );

  const showFeaturedCarousel = category === "ALL" && !query.trim() && featuredItems.length > 0;

  function handleBookmarkToggle(itemId: string) {
    vibrateLight(10);
    setItems((prev) =>
      prev.map((item) => (item.id === itemId ? { ...item, saved: !item.saved } : item)),
    );
    const fd = new FormData();
    fd.set("itemId", itemId);
    startTransition(() => {
      void toggleRecommendationBookmark(fd).then((res) => {
        if (!res) return;
        setItems((prev) =>
          prev.map((item) => (item.id === itemId ? { ...item, saved: res.saved } : item)),
        );
      });
    });
  }

  async function copyCoupon(code: string, key: string) {
    vibrateLight(8);
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(code);
      }
      setCopiedKey(key);
      window.setTimeout(() => {
        setCopiedKey((current) => (current === key ? null : current));
      }, 2200);
    } catch {
      // Clipboard may be blocked in insecure contexts
    }
  }

  if (items.length === 0) {
    return (
      <div className="space-y-4">
        <div className="card flex flex-col items-center justify-center px-6 py-12 text-center">
          <div className="mb-3 flex h-14 w-14 items-center justify-center rounded-2xl bg-[color-mix(in_oklab,var(--brand)_12%,transparent)] text-[var(--brand)]">
            <ShoppingBag className="h-7 w-7" />
          </div>
          <h2 className="font-heading text-2xl text-[var(--ink)]">Vitrine em preparação</h2>
          <p className="mt-1.5 max-w-md text-sm text-[var(--muted)]">
            Em breve sua nutricionista vai publicar aqui suplementos, manipulados e produtos recomendados com fotos e
            orientações de uso.
          </p>
          <div className="mt-5 flex flex-wrap justify-center gap-2">
            <Link href="/conta/comunidade" className="btn btn-ghost btn-sm">
              Voltar para Comunidade
            </Link>
            <Link href="/conta/chat" className="btn btn-primary btn-sm">
              <MessageCircle className="h-4 w-4" />
              Falar com a nutri
            </Link>
          </div>
        </div>
      </div>
    );
  }

  const selectedMeta = selectedItem ? RECOMMENDATION_CATEGORY_MAP[selectedItem.category] : null;
  const SelectedIcon = selectedItem ? CATEGORY_ICONS[selectedItem.category] : Pill;
  const selectedCaution = selectedItem ? getEffectiveCautionNote(selectedItem) : null;

  return (
    <div className="space-y-5">
      {/* Visual Hero Featured Strip */}
      {showFeaturedCarousel && (
        <section className="space-y-2.5">
          <div className="flex items-center justify-between gap-2 px-0.5">
            <div className="flex min-w-0 items-center gap-1.5">
              <Star className="h-4 w-4 shrink-0 fill-amber-400 text-amber-500" />
              <h2 className="font-heading truncate text-xl text-[var(--ink)]">Destaques da nutri</h2>
            </div>
            <span className="shrink-0 text-xs font-medium text-[var(--muted)]">
              {featuredItems.length} {featuredItems.length === 1 ? "seleção" : "seleções"}
            </span>
          </div>

          <div className="no-scrollbar flex gap-3.5 overflow-x-auto pb-1.5">
            {featuredItems.map((item, idx) => {
              const meta = RECOMMENDATION_CATEGORY_MAP[item.category];
              const Icon = CATEGORY_ICONS[item.category];
              return (
                <article
                  key={item.id}
                  onClick={() => {
                    vibrateLight(8);
                    setSelectedId(item.id);
                  }}
                  role="button"
                  tabIndex={0}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" || e.key === " ") {
                      e.preventDefault();
                      setSelectedId(item.id);
                    }
                  }}
                  className="card card-interactive group w-68 shrink-0 cursor-pointer overflow-hidden sm:w-76"
                >
                  <div className="relative aspect-[16/11] w-full bg-[var(--paper)]">
                    {item.coverPath ? (
                      <OptimizedImage
                        src={item.coverPath}
                        alt={item.title}
                        width={400}
                        fit="cover"
                        priority={idx < 2}
                        className="h-full w-full"
                      />
                    ) : (
                      <div
                        className={`flex h-full w-full items-center justify-center bg-gradient-to-br ${meta.gradientClass}`}
                      >
                        <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-white/85 text-[var(--brand)] shadow-xs">
                          <Icon className="h-6 w-6" />
                        </div>
                      </div>
                    )}

                    <div className="pointer-events-none absolute left-2.5 top-2.5 flex flex-wrap gap-1.5">
                      <span className="inline-flex items-center gap-1 rounded-full bg-amber-400/95 px-2.5 py-0.5 text-[10px] font-bold text-amber-950 shadow-xs">
                        <Star className="h-3 w-3 fill-current" />
                        Destaque
                      </span>
                      <span className="glass-badge inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[10px] font-semibold">
                        <Icon className="h-3 w-3" />
                        {meta.shortLabel}
                      </span>
                    </div>

                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        handleBookmarkToggle(item.id);
                      }}
                      aria-label={item.saved ? "Remover dos salvos" : "Salvar indicação"}
                      className={`absolute right-2.5 top-2.5 inline-flex h-8 w-8 items-center justify-center rounded-full shadow-xs transition active:scale-95 ${
                        item.saved
                          ? "bg-[var(--brand)] text-white"
                          : "bg-white/90 text-[var(--ink)] hover:bg-white"
                      }`}
                    >
                      <Bookmark className={`h-4 w-4 ${item.saved ? "fill-current" : ""}`} />
                    </button>

                    {item.couponCode && (
                      <span className="glass-badge pointer-events-none absolute bottom-2.5 left-2.5 inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[10px] font-bold tracking-wide">
                        <Ticket className="h-3 w-3 text-amber-300" />
                        Cupom {item.couponCode}
                      </span>
                    )}
                  </div>

                  <div className="space-y-1 p-3.5">
                    {item.brand && (
                      <p className="truncate text-[10px] font-bold uppercase tracking-wider text-[var(--brand)]">
                        {item.brand}
                      </p>
                    )}
                    <h3 className="font-heading line-clamp-1 break-words [overflow-wrap:anywhere] text-lg leading-snug text-[var(--ink)]">
                      {item.title}
                    </h3>
                    <p className="line-clamp-2 break-words [overflow-wrap:anywhere] text-xs leading-snug text-[var(--muted)]">
                      {item.subtitle || item.description}
                    </p>
                  </div>
                </article>
              );
            })}
          </div>
        </section>
      )}

      {/* Search & Category Filter Bar */}
      <div className="card space-y-3 p-3.5 sm:p-4">
        <div className="relative flex min-w-0 items-center">
          <Search className="pointer-events-none absolute left-3.5 h-4 w-4 text-[var(--muted)]" />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Buscar suplemento, medicamento, marca ou objetivo…"
            className="input min-w-0 flex-1 !pl-10 !py-2.5 text-sm"
          />
        </div>

        <div className="no-scrollbar flex gap-1.5 overflow-x-auto pb-0.5">
          <button
            type="button"
            onClick={() => {
              vibrateLight(6);
              setCategory("ALL");
            }}
            className={`shrink-0 rounded-full px-3.5 py-1.5 text-xs font-semibold transition ${
              category === "ALL"
                ? "bg-[var(--brand)] text-white shadow-xs"
                : "bg-[var(--paper)] text-[var(--ink)]/80 hover:bg-[color-mix(in_oklab,var(--brand)_10%,var(--paper))]"
            }`}
          >
            Todos ({categoryCounts.ALL || 0})
          </button>

          {RECOMMENDATION_CATEGORIES.filter((cat) => (categoryCounts[cat.id] || 0) > 0).map((cat) => {
            const Icon = CATEGORY_ICONS[cat.id];
            const active = category === cat.id;
            return (
              <button
                key={cat.id}
                type="button"
                onClick={() => {
                  vibrateLight(6);
                  setCategory(cat.id);
                }}
                className={`inline-flex shrink-0 items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-semibold transition ${
                  active
                    ? "bg-[var(--brand)] text-white shadow-xs"
                    : "bg-[var(--paper)] text-[var(--ink)]/80 hover:bg-[color-mix(in_oklab,var(--brand)_10%,var(--paper))]"
                }`}
              >
                <Icon className="h-3.5 w-3.5" />
                <span>{cat.pluralLabel}</span>
                <span className="opacity-75">({categoryCounts[cat.id] || 0})</span>
              </button>
            );
          })}

          <button
            type="button"
            onClick={() => {
              vibrateLight(6);
              setCategory("SAVED");
            }}
            className={`inline-flex shrink-0 items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-semibold transition ${
              category === "SAVED"
                ? "bg-[var(--brand)] text-white shadow-xs"
                : "bg-[var(--paper)] text-[var(--ink)]/80 hover:bg-[color-mix(in_oklab,var(--brand)_10%,var(--paper))]"
            }`}
          >
            <Bookmark className="h-3.5 w-3.5" />
            <span>Salvos ({savedCount})</span>
          </button>
        </div>
      </div>

      {/* Main Visual Product Grid */}
      {visibleItems.length === 0 ? (
        <div className="card flex flex-col items-center justify-center px-6 py-10 text-center">
          <ShoppingBag className="mb-2.5 h-8 w-8 text-[var(--muted)]/60" />
          <p className="font-heading text-xl text-[var(--ink)]">
            {category === "SAVED"
              ? "Você ainda não salvou nenhuma indicação"
              : "Nenhuma indicação encontrada"}
          </p>
          <p className="mt-1 max-w-sm text-xs text-[var(--muted)]">
            {category === "SAVED"
              ? "Toque no ícone de salvar nos produtos que deseja lembrar para montar sua lista pessoal."
              : "Experimente limpar a busca ou explorar outra categoria."}
          </p>
          <button
            type="button"
            onClick={() => {
              setCategory("ALL");
              setQuery("");
            }}
            className="btn btn-ghost btn-sm mt-4"
          >
            Ver todas as indicações
          </button>
        </div>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {visibleItems.map((item) => {
            const meta = RECOMMENDATION_CATEGORY_MAP[item.category];
            const Icon = CATEGORY_ICONS[item.category];
            const couponKey = `card-${item.id}`;
            const isCopied = copiedKey === couponKey;

            return (
              <article
                key={item.id}
                className="card flex flex-col overflow-hidden transition hover:-translate-y-0.5"
              >
                {/* Visual Photo Area */}
                <div
                  onClick={() => {
                    vibrateLight(8);
                    setSelectedId(item.id);
                  }}
                  role="button"
                  tabIndex={0}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" || e.key === " ") {
                      e.preventDefault();
                      setSelectedId(item.id);
                    }
                  }}
                  className="relative aspect-[4/3] w-full cursor-pointer bg-[var(--paper)]"
                >
                  {item.coverPath ? (
                    <OptimizedImage
                      src={item.coverPath}
                      alt={item.title}
                      width={400}
                      fit="cover"
                      className="h-full w-full"
                    />
                  ) : (
                    <div
                      className={`flex h-full w-full flex-col items-center justify-center gap-2 bg-gradient-to-br ${meta.gradientClass} p-4`}
                    >
                      <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-white/85 text-[var(--brand)] shadow-xs">
                        <Icon className="h-6 w-6" />
                      </div>
                      <span className="text-[11px] font-semibold text-[var(--ink)]/75">{meta.label}</span>
                    </div>
                  )}

                  <div className="pointer-events-none absolute left-2.5 top-2.5 flex flex-wrap gap-1.5">
                    <span className="glass-badge inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-semibold">
                      <Icon className="h-3 w-3" />
                      {meta.shortLabel}
                    </span>
                    {item.featured && (
                      <span className="inline-flex items-center gap-1 rounded-full bg-amber-400/95 px-2 py-0.5 text-[10px] font-bold text-amber-950 shadow-xs">
                        <Star className="h-3 w-3 fill-current" />
                      </span>
                    )}
                  </div>

                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      handleBookmarkToggle(item.id);
                    }}
                    aria-label={item.saved ? "Remover dos salvos" : "Salvar indicação"}
                    className={`absolute right-2.5 top-2.5 inline-flex h-8 w-8 items-center justify-center rounded-full shadow-xs transition active:scale-95 ${
                      item.saved
                        ? "bg-[var(--brand)] text-white"
                        : "bg-white/90 text-[var(--ink)] hover:bg-white"
                    }`}
                  >
                    <Bookmark className={`h-4 w-4 ${item.saved ? "fill-current" : ""}`} />
                  </button>

                  {item.priceHint && (
                    <span className="glass-badge pointer-events-none absolute bottom-2.5 right-2.5 rounded-full px-2.5 py-0.5 text-[11px] font-semibold">
                      {item.priceHint}
                    </span>
                  )}
                </div>

                {/* Card Body */}
                <div className="flex flex-1 flex-col justify-between gap-3 p-4">
                  <div className="space-y-2">
                    <div
                      onClick={() => setSelectedId(item.id)}
                      className="min-w-0 cursor-pointer"
                    >
                      {item.brand && (
                        <p className="truncate text-[11px] font-bold uppercase tracking-wider text-[var(--brand)]">
                          {item.brand}
                        </p>
                      )}
                      <h3 className="font-heading break-words [overflow-wrap:anywhere] text-xl leading-snug text-[var(--ink)]">
                        {item.title}
                      </h3>
                      <p className="mt-1 line-clamp-2 whitespace-pre-wrap break-words [overflow-wrap:anywhere] text-xs leading-relaxed text-[var(--muted)]">
                        {item.subtitle || item.description}
                      </p>
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5">
                      {item.timingLabel && (
                        <span className="inline-flex items-center gap-1 rounded-full bg-[var(--paper)] px-2.5 py-1 text-[11px] font-medium text-[var(--ink)]">
                          <Clock className="h-3 w-3 text-[var(--brand)]" />
                          {item.timingLabel}
                        </span>
                      )}
                      {item.couponCode && (
                        <button
                          type="button"
                          onClick={() => void copyCoupon(item.couponCode!, couponKey)}
                          className="inline-flex items-center gap-1 rounded-full border border-amber-200 bg-amber-50 px-2.5 py-1 text-[11px] font-bold text-amber-950 transition active:scale-95"
                          title="Toque para copiar o cupom"
                        >
                          {isCopied ? (
                            <Check className="h-3 w-3 text-emerald-700" />
                          ) : (
                            <Ticket className="h-3 w-3 text-amber-700" />
                          )}
                          <span>{isCopied ? "Copiado!" : item.couponCode}</span>
                        </button>
                      )}
                    </div>

                    {item.tags.length > 0 && (
                      <div className="flex flex-wrap gap-1">
                        {item.tags.slice(0, 3).map((tag) => (
                          <span
                            key={tag}
                            className="rounded-full border border-[color-mix(in_oklab,var(--ink)_9%,transparent)] px-2 py-0.5 text-[10px] font-medium text-[var(--muted)]"
                          >
                            {tag}
                          </span>
                        ))}
                      </div>
                    )}
                  </div>

                  {/* Card Footer */}
                  <div className="flex items-center gap-2 border-t border-[color-mix(in_oklab,var(--ink)_7%,transparent)] pt-3">
                    <button
                      type="button"
                      onClick={() => {
                        vibrateLight(8);
                        setSelectedId(item.id);
                      }}
                      className="btn btn-primary btn-sm flex-1"
                    >
                      Ver detalhes
                    </button>
                    {item.externalUrl && (
                      <a
                        href={item.externalUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="btn btn-outline btn-sm shrink-0"
                        title={item.externalLabel || "Abrir link"}
                        aria-label={item.externalLabel || `Abrir link de ${item.title}`}
                      >
                        <ExternalLink className="h-4 w-4" />
                      </a>
                    )}
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}

      {/* Responsible Clinical Disclaimer */}
      <div className="flex items-start gap-3 rounded-2xl border border-[color-mix(in_oklab,var(--brand)_18%,transparent)] bg-[color-mix(in_oklab,var(--brand)_5%,var(--surface))] p-4 text-xs text-[var(--muted)]">
        <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-[var(--brand)]" />
        <p className="break-words [overflow-wrap:anywhere] leading-relaxed">
          <strong className="text-[var(--ink)]">Orientação da clínica:</strong> Esta vitrine reúne referências de
          qualidade e sugestões gerais selecionadas pela equipe nutricional. Doses individuais, suplementações
          específicas e medicamentos devem sempre seguir a prescrição do seu atendimento.
        </p>
      </div>

      {/* Product Detail Dialog */}
      <ResponsiveDialog
        open={Boolean(selectedItem)}
        onClose={() => setSelectedId(null)}
        size="lg"
        title={selectedItem?.title || "Detalhes da indicação"}
        description={selectedItem?.brand || selectedMeta?.label}
      >
        {selectedItem && selectedMeta && (
          <div className="space-y-4">
            {/* Large Zoomable Photo */}
            <div className="relative overflow-hidden rounded-2xl bg-[var(--paper)]">
              {selectedItem.coverPath ? (
                <OptimizedImage
                  src={selectedItem.coverPath}
                  alt={selectedItem.title}
                  width={800}
                  fit="inside"
                  zoomable
                  caption={selectedItem.brand ? `${selectedItem.title} · ${selectedItem.brand}` : selectedItem.title}
                  className="aspect-[16/10] max-h-80 w-full bg-[var(--paper)]"
                  imgClassName="h-full w-full object-contain"
                />
              ) : (
                <div
                  className={`flex aspect-[16/9] max-h-56 w-full flex-col items-center justify-center gap-2 bg-gradient-to-br ${selectedMeta.gradientClass}`}
                >
                  <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-white/85 text-[var(--brand)] shadow-xs">
                    <SelectedIcon className="h-7 w-7" />
                  </div>
                  <span className="text-xs font-semibold text-[var(--ink)]/75">{selectedMeta.label}</span>
                </div>
              )}
            </div>

            {/* Metadata Pills */}
            <div className="flex flex-wrap items-center gap-2">
              <span
                className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-semibold ${selectedMeta.pillClass}`}
              >
                <SelectedIcon className="h-3.5 w-3.5" />
                {selectedMeta.label}
              </span>
              {selectedItem.featured && (
                <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-2.5 py-1 text-xs font-bold text-amber-950">
                  <Star className="h-3.5 w-3.5 fill-amber-500 text-amber-600" />
                  Destaque da nutri
                </span>
              )}
              {selectedItem.priceHint && (
                <span className="rounded-full bg-[var(--paper)] px-3 py-1 text-xs font-semibold text-[var(--ink)]">
                  {selectedItem.priceHint}
                </span>
              )}
              {selectedItem.timingLabel && (
                <span className="inline-flex items-center gap-1 rounded-full bg-[var(--paper)] px-3 py-1 text-xs font-medium text-[var(--ink)]">
                  <Clock className="h-3.5 w-3.5 text-[var(--brand)]" />
                  {selectedItem.timingLabel}
                </span>
              )}
            </div>

            {selectedItem.subtitle && (
              <p className="font-heading break-words [overflow-wrap:anywhere] text-lg leading-snug text-[var(--ink)]">
                {selectedItem.subtitle}
              </p>
            )}

            {/* Description */}
            <div className="space-y-1.5">
              <p className="text-[11px] font-bold uppercase tracking-wider text-[var(--muted)]">
                Por que a nutri indica
              </p>
              <p className="whitespace-pre-wrap break-words [overflow-wrap:anywhere] text-sm leading-relaxed text-[var(--ink)]">
                {selectedItem.description}
              </p>
            </div>

            {/* Dosage / Usage */}
            {selectedItem.dosageNote && (
              <div className="rounded-2xl border border-[color-mix(in_oklab,var(--brand)_22%,transparent)] bg-[color-mix(in_oklab,var(--brand)_6%,var(--surface))] p-4 space-y-1">
                <p className="text-[11px] font-bold uppercase tracking-wider text-[var(--brand)]">
                  Modo de uso orientativo
                </p>
                <p className="whitespace-pre-wrap break-words [overflow-wrap:anywhere] text-sm leading-relaxed text-[var(--ink)]">
                  {selectedItem.dosageNote}
                </p>
              </div>
            )}

            {/* Clinical Caution Callout */}
            {selectedCaution && (
              <div className="flex items-start gap-3 rounded-2xl border border-amber-200 bg-amber-50/90 p-4 text-amber-950">
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" />
                <div className="min-w-0 flex-1 space-y-0.5">
                  <p className="text-xs font-bold uppercase tracking-wider text-amber-900">Atenção clínica</p>
                  <p className="whitespace-pre-wrap break-words [overflow-wrap:anywhere] text-xs leading-relaxed">
                    {selectedCaution}
                  </p>
                </div>
              </div>
            )}

            {/* Coupon Copy Box */}
            {selectedItem.couponCode && (
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-dashed border-amber-300 bg-amber-50/60 px-4 py-3">
                <div className="flex min-w-0 items-center gap-2.5">
                  <Ticket className="h-5 w-5 shrink-0 text-amber-700" />
                  <div className="min-w-0">
                    <p className="text-[11px] font-semibold uppercase tracking-wider text-amber-900/80">
                      Cupom disponível
                    </p>
                    <p className="font-mono text-base font-bold tracking-wider text-amber-950">
                      {selectedItem.couponCode}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => void copyCoupon(selectedItem.couponCode!, `modal-${selectedItem.id}`)}
                  className="btn btn-sm border border-amber-300 bg-white text-amber-950 hover:bg-amber-100/70"
                >
                  {copiedKey === `modal-${selectedItem.id}` ? (
                    <>
                      <Check className="h-3.5 w-3.5 text-emerald-700" />
                      Copiado!
                    </>
                  ) : (
                    <>
                      <Copy className="h-3.5 w-3.5" />
                      Copiar cupom
                    </>
                  )}
                </button>
              </div>
            )}

            {/* Tags */}
            {selectedItem.tags.length > 0 && (
              <div className="flex flex-wrap gap-1.5">
                {selectedItem.tags.map((tag) => (
                  <span
                    key={tag}
                    className="rounded-full bg-[var(--paper)] px-2.5 py-1 text-[11px] font-medium text-[var(--muted)]"
                  >
                    #{tag}
                  </span>
                ))}
              </div>
            )}

            {/* Action Bar */}
            <div className="flex flex-wrap items-center gap-2 border-t border-[color-mix(in_oklab,var(--ink)_8%,transparent)] pt-4">
              {selectedItem.externalUrl && (
                <a
                  href={selectedItem.externalUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="btn btn-primary btn-sm flex-1"
                >
                  <span>{selectedItem.externalLabel || "Acessar indicação"}</span>
                  <ExternalLink className="h-4 w-4" />
                </a>
              )}

              <button
                type="button"
                onClick={() => handleBookmarkToggle(selectedItem.id)}
                className={`btn btn-sm ${selectedItem.saved ? "btn-primary" : "btn-ghost"} ${
                  selectedItem.externalUrl ? "" : "flex-1"
                }`}
              >
                <Bookmark className={`h-4 w-4 ${selectedItem.saved ? "fill-current" : ""}`} />
                <span>{selectedItem.saved ? "Salvo" : "Salvar"}</span>
              </button>

              <Link
                href="/conta/chat"
                onClick={() => setSelectedId(null)}
                className="btn btn-outline btn-sm"
              >
                <MessageCircle className="h-4 w-4" />
                <span>Tirar dúvida</span>
              </Link>
            </div>
          </div>
        )}
      </ResponsiveDialog>
    </div>
  );
}
