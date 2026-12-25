"use client";

import { useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import {
  AlertTriangle,
  Archive,
  ArchiveRestore,
  Bookmark,
  Camera,
  Clock,
  ExternalLink,
  Eye,
  EyeOff,
  Flower2,
  Loader2,
  Package,
  Pencil,
  Pill,
  Plus,
  Search,
  ShoppingBag,
  Sparkles,
  Star,
  Stethoscope,
  Tag,
  Ticket,
  Trash2,
  Upload,
  Utensils,
  X,
} from "lucide-react";
import { EmptyState, InlineNotice, PageHeader, StatCard, StatusBadge } from "@/components/admin/ui";
import { FormField } from "@/components/admin/form-controls";
import { ResponsiveDialog } from "@/components/ui/responsive-dialog";
import { OptimizedImage } from "@/components/optimized-image";
import {
  RECOMMENDATION_CATEGORIES,
  RECOMMENDATION_CATEGORY_MAP,
  VITRINE_TAG_PRESETS,
  VITRINE_TIMING_PRESETS,
  filterVitrineItems,
  sortVitrineItems,
  type RecommendationCategoryKey,
} from "@/lib/vitrine";

export interface AdminSerializedRecommendationItem {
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
  published: boolean;
  archived: boolean;
  sortOrder: number;
  authorName: string | null;
  bookmarksCount: number;
  createdAt: string;
  createdAtLabel: string;
}

const CATEGORY_ICONS: Record<RecommendationCategoryKey, typeof Pill> = {
  SUPPLEMENT: Pill,
  MEDICATION: Stethoscope,
  PHYTOTHERAPIC: Flower2,
  FOOD_PRODUCT: Utensils,
  ACCESSORY: Package,
  OTHER: Sparkles,
};

type StatusFilter = "ACTIVE" | "DRAFT" | "ARCHIVED" | "ALL";

interface FormDraft {
  id?: string;
  title: string;
  brand: string;
  category: RecommendationCategoryKey;
  subtitle: string;
  description: string;
  dosageNote: string;
  timingLabel: string;
  cautionNote: string;
  coverPath: string | null;
  externalUrl: string;
  externalLabel: string;
  couponCode: string;
  priceHint: string;
  tags: string[];
  featured: boolean;
  published: boolean;
  archived: boolean;
  sortOrder: number;
}

function emptyDraft(): FormDraft {
  return {
    title: "",
    brand: "",
    category: "SUPPLEMENT",
    subtitle: "",
    description: "",
    dosageNote: "",
    timingLabel: "",
    cautionNote: "",
    coverPath: null,
    externalUrl: "",
    externalLabel: "",
    couponCode: "",
    priceHint: "",
    tags: [],
    featured: false,
    published: true,
    archived: false,
    sortOrder: 0,
  };
}

function itemToDraft(item: AdminSerializedRecommendationItem): FormDraft {
  return {
    id: item.id,
    title: item.title,
    brand: item.brand || "",
    category: item.category,
    subtitle: item.subtitle || "",
    description: item.description,
    dosageNote: item.dosageNote || "",
    timingLabel: item.timingLabel || "",
    cautionNote: item.cautionNote || "",
    coverPath: item.coverPath,
    externalUrl: item.externalUrl || "",
    externalLabel: item.externalLabel || "",
    couponCode: item.couponCode || "",
    priceHint: item.priceHint || "",
    tags: [...item.tags],
    featured: item.featured,
    published: item.published,
    archived: item.archived,
    sortOrder: item.sortOrder,
  };
}

function normalizeServerItem(raw: Record<string, unknown>): AdminSerializedRecommendationItem {
  const countObj = (raw._count as { bookmarks?: number } | undefined) || {};
  const authorObj = (raw.author as { name?: string | null } | undefined) || {};
  const createdAtStr =
    typeof raw.createdAt === "string"
      ? raw.createdAt
      : raw.createdAt instanceof Date
        ? raw.createdAt.toISOString()
        : new Date().toISOString();

  return {
    id: String(raw.id),
    title: String(raw.title || ""),
    brand: (raw.brand as string | null) ?? null,
    category: (raw.category as RecommendationCategoryKey) || "SUPPLEMENT",
    subtitle: (raw.subtitle as string | null) ?? null,
    description: String(raw.description || ""),
    dosageNote: (raw.dosageNote as string | null) ?? null,
    timingLabel: (raw.timingLabel as string | null) ?? null,
    cautionNote: (raw.cautionNote as string | null) ?? null,
    coverPath: (raw.coverPath as string | null) ?? null,
    externalUrl: (raw.externalUrl as string | null) ?? null,
    externalLabel: (raw.externalLabel as string | null) ?? null,
    couponCode: (raw.couponCode as string | null) ?? null,
    priceHint: (raw.priceHint as string | null) ?? null,
    tags: Array.isArray(raw.tags) ? raw.tags.map(String) : [],
    featured: Boolean(raw.featured),
    published: Boolean(raw.published),
    archived: Boolean(raw.archived),
    sortOrder: Number(raw.sortOrder) || 0,
    authorName: authorObj.name ?? null,
    bookmarksCount: Number(countObj.bookmarks) || 0,
    createdAt: createdAtStr,
    createdAtLabel: new Date(createdAtStr).toLocaleDateString("pt-BR"),
  };
}

export function AdminVitrineStudio({
  initialItems,
}: {
  initialItems: AdminSerializedRecommendationItem[];
}) {
  const router = useRouter();
  const [items, setItems] = useState<AdminSerializedRecommendationItem[]>(initialItems);
  const [statusFilter, setStatusFilter] = useState<StatusFilter>("ACTIVE");
  const [categoryFilter, setCategoryFilter] = useState<RecommendationCategoryKey | "ALL">("ALL");
  const [query, setQuery] = useState("");
  const [dialogOpen, setDialogOpen] = useState(false);
  const [draft, setDraft] = useState<FormDraft>(emptyDraft);
  const [customTag, setCustomTag] = useState("");
  const [uploadingPhoto, setUploadingPhoto] = useState(false);
  const [saving, setSaving] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const stats = useMemo(() => {
    const active = items.filter((i) => i.published && !i.archived);
    const featured = active.filter((i) => i.featured);
    const drafts = items.filter((i) => !i.published && !i.archived);
    const archived = items.filter((i) => i.archived);
    const totalBookmarks = items.reduce((sum, i) => sum + i.bookmarksCount, 0);
    const withPhoto = active.filter((i) => Boolean(i.coverPath)).length;
    return {
      activeCount: active.length,
      featuredCount: featured.length,
      draftsCount: drafts.length,
      archivedCount: archived.length,
      totalBookmarks,
      withPhoto,
    };
  }, [items]);

  const statusScoped = useMemo(() => {
    return items.filter((item) => {
      if (statusFilter === "ACTIVE") return item.published && !item.archived;
      if (statusFilter === "DRAFT") return !item.published && !item.archived;
      if (statusFilter === "ARCHIVED") return item.archived;
      return true;
    });
  }, [items, statusFilter]);

  const filteredItems = useMemo(() => {
    const matched = filterVitrineItems(statusScoped, {
      category: categoryFilter,
      query,
    });
    return sortVitrineItems(matched);
  }, [statusScoped, categoryFilter, query]);

  const categoryCounts = useMemo(() => {
    const counts: Record<string, number> = { ALL: statusScoped.length };
    for (const cat of RECOMMENDATION_CATEGORIES) counts[cat.id] = 0;
    for (const item of statusScoped) {
      counts[item.category] = (counts[item.category] || 0) + 1;
    }
    return counts;
  }, [statusScoped]);

  function openCreate(presetCategory?: RecommendationCategoryKey) {
    setErrorMsg(null);
    setDraft({
      ...emptyDraft(),
      ...(presetCategory ? { category: presetCategory } : {}),
    });
    setCustomTag("");
    setDialogOpen(true);
  }

  function openEdit(item: AdminSerializedRecommendationItem) {
    setErrorMsg(null);
    setDraft(itemToDraft(item));
    setCustomTag("");
    setDialogOpen(true);
  }

  async function handlePhotoUpload(file: File) {
    setUploadingPhoto(true);
    setErrorMsg(null);
    try {
      const formData = new FormData();
      formData.append("file", file);
      const res = await fetch("/api/admin/vitrine/upload", {
        method: "POST",
        body: formData,
      });
      const data = await res.json();
      if (!res.ok) {
        setErrorMsg(data.error || "Não foi possível enviar a foto.");
        return;
      }
      setDraft((prev) => ({ ...prev, coverPath: data.coverPath }));
    } catch {
      setErrorMsg("Erro de rede ao enviar a foto.");
    } finally {
      setUploadingPhoto(false);
      if (fileInputRef.current) fileInputRef.current.value = "";
    }
  }

  function toggleTag(tag: string) {
    setDraft((prev) => {
      const exists = prev.tags.includes(tag);
      if (exists) return { ...prev, tags: prev.tags.filter((t) => t !== tag) };
      if (prev.tags.length >= 12) return prev;
      return { ...prev, tags: [...prev.tags, tag] };
    });
  }

  function addCustomTag() {
    const cleaned = customTag.trim().slice(0, 40);
    if (!cleaned) return;
    setDraft((prev) => {
      if (prev.tags.includes(cleaned) || prev.tags.length >= 12) return prev;
      return { ...prev, tags: [...prev.tags, cleaned] };
    });
    setCustomTag("");
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setErrorMsg(null);

    const payload = {
      title: draft.title,
      brand: draft.brand || null,
      category: draft.category,
      subtitle: draft.subtitle || null,
      description: draft.description,
      dosageNote: draft.dosageNote || null,
      timingLabel: draft.timingLabel || null,
      cautionNote: draft.cautionNote || null,
      coverPath: draft.coverPath || null,
      externalUrl: draft.externalUrl || null,
      externalLabel: draft.externalLabel || null,
      couponCode: draft.couponCode || null,
      priceHint: draft.priceHint || null,
      tags: draft.tags,
      featured: draft.featured,
      published: draft.published,
      archived: draft.archived,
      sortOrder: draft.sortOrder,
    };

    try {
      const isEdit = Boolean(draft.id);
      const url = isEdit ? `/api/admin/vitrine/${draft.id}` : "/api/admin/vitrine";
      const res = await fetch(url, {
        method: isEdit ? "PUT" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok) {
        setErrorMsg(data.error || "Não foi possível salvar a indicação.");
        return;
      }

      const savedItem = normalizeServerItem(data.item);
      setItems((prev) =>
        isEdit ? prev.map((it) => (it.id === savedItem.id ? savedItem : it)) : [savedItem, ...prev],
      );
      setDialogOpen(false);
      setFeedback(isEdit ? "Indicação atualizada na vitrine." : "Nova indicação publicada na vitrine.");
      router.refresh();
    } catch {
      setErrorMsg("Erro de rede ao salvar a indicação.");
    } finally {
      setSaving(false);
    }
  }

  async function quickPatch(
    item: AdminSerializedRecommendationItem,
    patch: { featured?: boolean; published?: boolean; archived?: boolean },
    successMessage: string,
  ) {
    setBusyId(item.id);
    setFeedback(null);
    try {
      const res = await fetch(`/api/admin/vitrine/${item.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(patch),
      });
      const data = await res.json();
      if (!res.ok) {
        setFeedback(data.error || "Erro ao atualizar item.");
        return;
      }
      const updated = normalizeServerItem(data.item);
      setItems((prev) => prev.map((it) => (it.id === updated.id ? updated : it)));
      setFeedback(successMessage);
      router.refresh();
    } finally {
      setBusyId(null);
    }
  }

  async function handleDelete(id: string) {
    setBusyId(id);
    setFeedback(null);
    try {
      const res = await fetch(`/api/admin/vitrine/${id}`, { method: "DELETE" });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        setFeedback(data.error || "Erro ao excluir indicação.");
        return;
      }
      setItems((prev) => prev.filter((it) => it.id !== id));
      setConfirmDeleteId(null);
      setFeedback("Indicação removida da vitrine.");
      router.refresh();
    } finally {
      setBusyId(null);
    }
  }

  const activeCategoryMeta = RECOMMENDATION_CATEGORY_MAP[draft.category];

  return (
    <div className="space-y-6">
      <PageHeader
        title="Vitrine de Suplementos & Indicações"
        description="Disponibilize suplementos, medicamentos, fitoterápicos e produtos recomendados com fotos de alto apelo visual, modo de uso, cupom e link direto para seus pacientes."
        breadcrumbs={[{ label: "Painel", href: "/admin" }, { label: "Vitrine & Indicações" }]}
        actions={
          <button type="button" onClick={() => openCreate()} className="btn btn-primary btn-sm">
            <Plus className="h-4 w-4" />
            Nova indicação
          </button>
        }
      />

      {feedback && (
        <InlineNotice tone="success" title="Vitrine atualizada">
          {feedback}
        </InlineNotice>
      )}

      {/* KPI Cards */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatCard
          label="Ativas na vitrine"
          value={stats.activeCount}
          hint={`${stats.withPhoto} com foto cadastrada`}
          icon={<ShoppingBag className="h-4 w-4" />}
          tone="brand"
        />
        <StatCard
          label="Em destaque"
          value={stats.featuredCount}
          hint="Aparecem no carrossel do topo"
          icon={<Star className="h-4 w-4" />}
        />
        <StatCard
          label="Salvos pelos pacientes"
          value={stats.totalBookmarks}
          hint="Interesse registrado no app"
          icon={<Bookmark className="h-4 w-4" />}
        />
        <StatCard
          label="Rascunhos / Arquivadas"
          value={`${stats.draftsCount} / ${stats.archivedCount}`}
          hint="Ocultos da vitrine do paciente"
          icon={<Archive className="h-4 w-4" />}
        />
      </div>

      {/* Filters & Search */}
      <div className="card space-y-3.5 p-4">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex flex-wrap gap-1.5">
            {(
              [
                { id: "ACTIVE", label: `Ativas (${stats.activeCount})` },
                { id: "DRAFT", label: `Rascunhos (${stats.draftsCount})` },
                { id: "ARCHIVED", label: `Arquivadas (${stats.archivedCount})` },
                { id: "ALL", label: `Todas (${items.length})` },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setStatusFilter(tab.id)}
                className={`rounded-full px-3 py-1.5 text-xs font-semibold transition ${
                  statusFilter === tab.id
                    ? "bg-[var(--brand)] text-white shadow-xs"
                    : "bg-[var(--paper)] text-[var(--ink)]/80 hover:bg-[color-mix(in_oklab,var(--brand)_10%,var(--paper))]"
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <div className="relative flex min-w-0 items-center sm:w-64">
            <Search className="pointer-events-none absolute left-3 h-4 w-4 text-[var(--muted)]" />
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Buscar produto, marca, tag…"
              className="input !pl-9 !py-2 text-xs"
            />
          </div>
        </div>

        <div className="no-scrollbar flex gap-1.5 overflow-x-auto pb-0.5">
          <button
            type="button"
            onClick={() => setCategoryFilter("ALL")}
            className={`shrink-0 rounded-full border px-3 py-1 text-xs font-medium transition ${
              categoryFilter === "ALL"
                ? "border-[var(--brand)] bg-[color-mix(in_oklab,var(--brand)_12%,transparent)] text-[var(--brand)] font-semibold"
                : "border-[color-mix(in_oklab,var(--ink)_10%,transparent)] bg-white text-[var(--muted)] hover:text-[var(--ink)]"
            }`}
          >
            Todas categorias ({categoryCounts.ALL || 0})
          </button>
          {RECOMMENDATION_CATEGORIES.map((cat) => {
            const Icon = CATEGORY_ICONS[cat.id];
            const count = categoryCounts[cat.id] || 0;
            const active = categoryFilter === cat.id;
            return (
              <button
                key={cat.id}
                type="button"
                onClick={() => setCategoryFilter(cat.id)}
                className={`inline-flex shrink-0 items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-medium transition ${
                  active
                    ? "border-[var(--brand)] bg-[color-mix(in_oklab,var(--brand)_12%,transparent)] text-[var(--brand)] font-semibold"
                    : "border-[color-mix(in_oklab,var(--ink)_10%,transparent)] bg-white text-[var(--muted)] hover:text-[var(--ink)]"
                }`}
              >
                <Icon className="h-3.5 w-3.5" />
                <span>{cat.pluralLabel}</span>
                <span className="opacity-70">({count})</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Visual Showcase Grid */}
      {filteredItems.length === 0 ? (
        <EmptyState
          icon={<ShoppingBag className="h-6 w-6" />}
          title={items.length === 0 ? "Sua vitrine ainda está vazia" : "Nenhuma indicação neste filtro"}
          description={
            items.length === 0
              ? "Cadastre suplementos, medicamentos, fitoterápicos ou utensílios com fotos reais para criar uma vitrine visual de confiança para os seus pacientes."
              : "Tente limpar a busca ou trocar a categoria/status selecionado."
          }
          action={
            <button type="button" onClick={() => openCreate()} className="btn btn-primary btn-sm">
              <Plus className="h-4 w-4" />
              Cadastrar indicação
            </button>
          }
        />
      ) : (
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {filteredItems.map((item) => {
            const catMeta = RECOMMENDATION_CATEGORY_MAP[item.category];
            const CatIcon = CATEGORY_ICONS[item.category];
            const isBusy = busyId === item.id;

            return (
              <article
                key={item.id}
                className={`card flex flex-col overflow-hidden transition ${item.archived ? "opacity-75" : ""}`}
              >
                <div className="relative aspect-[4/3] w-full bg-[var(--paper)]">
                  {item.coverPath ? (
                    <OptimizedImage
                      src={item.coverPath}
                      alt={item.title}
                      width={400}
                      fit="cover"
                      zoomable
                      caption={item.brand ? `${item.title} · ${item.brand}` : item.title}
                      className="h-full w-full"
                    />
                  ) : (
                    <div
                      className={`flex h-full w-full flex-col items-center justify-center gap-2 bg-gradient-to-br ${catMeta.gradientClass} p-4 text-center`}
                    >
                      <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-white/80 text-[var(--brand)] shadow-xs">
                        <CatIcon className="h-6 w-6" />
                      </div>
                      <span className="text-[11px] font-semibold text-[var(--ink)]/70">Sem foto ainda</span>
                    </div>
                  )}

                  <div className="pointer-events-none absolute left-2.5 top-2.5 flex flex-wrap gap-1.5">
                    <span className="glass-badge inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-semibold">
                      <CatIcon className="h-3 w-3" />
                      {catMeta.shortLabel}
                    </span>
                    {item.featured && (
                      <span className="inline-flex items-center gap-1 rounded-full bg-amber-400/95 px-2.5 py-0.5 text-[11px] font-bold text-amber-950 shadow-xs">
                        <Star className="h-3 w-3 fill-current" />
                        Destaque
                      </span>
                    )}
                  </div>

                  <div className="pointer-events-none absolute right-2.5 top-2.5 flex gap-1">
                    {item.archived ? (
                      <StatusBadge tone="neutral">Arquivado</StatusBadge>
                    ) : !item.published ? (
                      <StatusBadge tone="warning">Rascunho</StatusBadge>
                    ) : null}
                  </div>

                  {item.couponCode && (
                    <span className="glass-badge pointer-events-none absolute bottom-2.5 left-2.5 inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-bold tracking-wide">
                      <Ticket className="h-3 w-3 text-amber-300" />
                      {item.couponCode}
                    </span>
                  )}
                </div>

                <div className="flex flex-1 flex-col justify-between gap-3 p-4">
                  <div className="space-y-2">
                    <div className="min-w-0">
                      {item.brand && (
                        <p className="truncate text-[11px] font-bold uppercase tracking-wider text-[var(--brand)]">
                          {item.brand}
                        </p>
                      )}
                      <h3 className="font-heading break-words [overflow-wrap:anywhere] text-xl leading-snug text-[var(--ink)]">
                        {item.title}
                      </h3>
                      {item.subtitle && (
                        <p className="mt-0.5 line-clamp-2 break-words [overflow-wrap:anywhere] text-xs font-medium text-[var(--muted)]">
                          {item.subtitle}
                        </p>
                      )}
                    </div>

                    <p className="line-clamp-3 whitespace-pre-wrap break-words [overflow-wrap:anywhere] text-xs leading-relaxed text-[var(--ink)]/85">
                      {item.description}
                    </p>

                    <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-[var(--muted)]">
                      {item.timingLabel && (
                        <span className="inline-flex items-center gap-1 rounded-full bg-[var(--paper)] px-2.5 py-0.5 font-medium text-[var(--ink)]">
                          <Clock className="h-3 w-3 text-[var(--brand)]" />
                          {item.timingLabel}
                        </span>
                      )}
                      {item.priceHint && (
                        <span className="rounded-full bg-[var(--paper)] px-2.5 py-0.5 font-semibold text-[var(--ink)]">
                          {item.priceHint}
                        </span>
                      )}
                      <span className="inline-flex items-center gap-1 rounded-full bg-[var(--paper)] px-2 py-0.5">
                        <Bookmark className="h-3 w-3" />
                        {item.bookmarksCount}
                      </span>
                      {item.externalUrl && (
                        <a
                          href={item.externalUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2 py-0.5 font-medium text-emerald-800 hover:underline"
                        >
                          <ExternalLink className="h-3 w-3" />
                          Link
                        </a>
                      )}
                    </div>

                    {item.tags.length > 0 && (
                      <div className="flex flex-wrap gap-1 pt-0.5">
                        {item.tags.slice(0, 4).map((t) => (
                          <span
                            key={t}
                            className="rounded-full border border-[color-mix(in_oklab,var(--ink)_10%,transparent)] px-2 py-0.5 text-[10px] font-medium text-[var(--muted)]"
                          >
                            {t}
                          </span>
                        ))}
                        {item.tags.length > 4 && (
                          <span className="text-[10px] font-medium text-[var(--muted)]">
                            +{item.tags.length - 4}
                          </span>
                        )}
                      </div>
                    )}
                  </div>

                  {/* Quick Actions */}
                  <div className="space-y-2 border-t border-[color-mix(in_oklab,var(--ink)_7%,transparent)] pt-3">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => openEdit(item)}
                        className="btn btn-ghost btn-sm flex-1"
                      >
                        <Pencil className="h-3.5 w-3.5" />
                        Editar
                      </button>

                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() =>
                          void quickPatch(
                            item,
                            { featured: !item.featured },
                            item.featured ? "Removido dos destaques." : "Marcado como destaque na vitrine.",
                          )
                        }
                        title={item.featured ? "Remover destaque" : "Destacar na vitrine"}
                        aria-label={item.featured ? "Remover destaque" : "Destacar na vitrine"}
                        className={`btn btn-sm ${
                          item.featured
                            ? "border border-amber-300 bg-amber-50 text-amber-900"
                            : "btn-outline"
                        }`}
                      >
                        <Star className={`h-3.5 w-3.5 ${item.featured ? "fill-current" : ""}`} />
                      </button>

                      {!item.archived && (
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() =>
                            void quickPatch(
                              item,
                              { published: !item.published },
                              item.published ? "Movido para rascunho." : "Publicado na vitrine do paciente.",
                            )
                          }
                          title={item.published ? "Ocultar (rascunho)" : "Publicar na vitrine"}
                          aria-label={item.published ? "Ocultar" : "Publicar"}
                          className="btn btn-outline btn-sm"
                        >
                          {item.published ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
                        </button>
                      )}

                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() =>
                          void quickPatch(
                            item,
                            { archived: !item.archived },
                            item.archived ? "Indicação reativada do acervo." : "Indicação arquivada no acervo.",
                          )
                        }
                        title={item.archived ? "Reativar do acervo" : "Arquivar"}
                        aria-label={item.archived ? "Reativar" : "Arquivar"}
                        className="btn btn-outline btn-sm"
                      >
                        {item.archived ? <ArchiveRestore className="h-3.5 w-3.5" /> : <Archive className="h-3.5 w-3.5" />}
                      </button>

                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => setConfirmDeleteId(confirmDeleteId === item.id ? null : item.id)}
                        title="Excluir indicação"
                        aria-label="Excluir indicação"
                        className="btn btn-outline btn-sm text-rose-700 hover:bg-rose-50"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>

                    {confirmDeleteId === item.id && (
                      <div className="flex items-center justify-between gap-2 rounded-xl border border-rose-200 bg-rose-50/90 px-3 py-2 text-xs text-rose-900">
                        <span className="font-medium">Excluir permanentemente?</span>
                        <div className="flex gap-1.5">
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteId(null)}
                            className="rounded-lg px-2 py-1 font-semibold hover:bg-rose-100"
                          >
                            Não
                          </button>
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => void handleDelete(item.id)}
                            className="rounded-lg bg-rose-600 px-2.5 py-1 font-semibold text-white hover:bg-rose-700"
                          >
                            {isBusy ? "Excluindo…" : "Sim, excluir"}
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}

      {/* Create / Edit Modal */}
      <ResponsiveDialog
        open={dialogOpen}
        onClose={() => !saving && setDialogOpen(false)}
        size="lg"
        title={draft.id ? "Editar indicação da vitrine" : "Nova indicação na vitrine"}
        description="Capriche na foto e nas orientações práticas para estimular a adesão do paciente."
      >
        <form onSubmit={handleSubmit} className="space-y-5">
          {errorMsg && (
            <InlineNotice tone="danger" title="Verifique os campos">
              {errorMsg}
            </InlineNotice>
          )}

          {/* Photo Upload Block */}
          <div className="space-y-2">
            <label className="text-xs font-semibold text-[var(--ink)]">Foto do produto / embalagem (estímulo visual)</label>
            <div className="grid gap-3 sm:grid-cols-[180px_1fr] sm:items-center">
              <div className="relative aspect-[4/3] w-full overflow-hidden rounded-2xl border border-[color-mix(in_oklab,var(--ink)_10%,transparent)] bg-[var(--paper)]">
                {draft.coverPath ? (
                  <>
                    <OptimizedImage
                      src={draft.coverPath}
                      alt={draft.title || "Prévia da indicação"}
                      width={400}
                      fit="cover"
                      className="h-full w-full"
                    />
                    <button
                      type="button"
                      onClick={() => setDraft((prev) => ({ ...prev, coverPath: null }))}
                      className="absolute right-2 top-2 inline-flex h-7 w-7 items-center justify-center rounded-full bg-black/65 text-white hover:bg-black/80"
                      aria-label="Remover foto"
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  </>
                ) : (
                  <div
                    className={`flex h-full w-full flex-col items-center justify-center gap-1.5 bg-gradient-to-br ${activeCategoryMeta.gradientClass} text-[var(--brand)]`}
                  >
                    <Camera className="h-6 w-6 opacity-75" />
                    <span className="text-[11px] font-semibold">Prévia da foto</span>
                  </div>
                )}
              </div>

              <div className="space-y-2">
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  className="hidden"
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    if (file) void handlePhotoUpload(file);
                  }}
                />
                <button
                  type="button"
                  disabled={uploadingPhoto}
                  onClick={() => fileInputRef.current?.click()}
                  className="btn btn-ghost btn-sm"
                >
                  {uploadingPhoto ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <Upload className="h-4 w-4" />
                  )}
                  <span>{uploadingPhoto ? "Otimizando foto…" : draft.coverPath ? "Trocar foto" : "Enviar foto"}</span>
                </button>
                <p className="text-xs leading-relaxed text-[var(--muted)]">
                  PNG, JPG ou WebP até 8 MB. A imagem é convertida automaticamente para WebP otimizado sem metadados EXIF.
                </p>
              </div>
            </div>
          </div>

          {/* Category Visual Selector */}
          <div className="space-y-1.5">
            <span className="text-xs font-semibold text-[var(--ink)]">Categoria *</span>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
              {RECOMMENDATION_CATEGORIES.map((cat) => {
                const Icon = CATEGORY_ICONS[cat.id];
                const selected = draft.category === cat.id;
                return (
                  <button
                    key={cat.id}
                    type="button"
                    onClick={() => setDraft((prev) => ({ ...prev, category: cat.id }))}
                    className={`flex items-center gap-2 rounded-xl border px-3 py-2 text-left text-xs font-semibold transition ${
                      selected
                        ? "border-[var(--brand)] bg-[color-mix(in_oklab,var(--brand)_12%,transparent)] text-[var(--brand)]"
                        : "border-[color-mix(in_oklab,var(--ink)_10%,transparent)] bg-white text-[var(--ink)]/85 hover:bg-[var(--paper)]"
                    }`}
                  >
                    <Icon className="h-4 w-4 shrink-0" />
                    <span className="truncate">{cat.label}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Core Identity */}
          <div className="grid gap-3 sm:grid-cols-2">
            <FormField label="Nome do suplemento / indicação" required>
              <input
                className="input"
                value={draft.title}
                onChange={(e) => setDraft((prev) => ({ ...prev, title: e.target.value }))}
                placeholder="Ex.: Creatina Monohidratada Creapure"
                maxLength={140}
                required
              />
            </FormField>

            <FormField label="Marca / Laboratório / Farmácia">
              <input
                className="input"
                value={draft.brand}
                onChange={(e) => setDraft((prev) => ({ ...prev, brand: e.target.value }))}
                placeholder="Ex.: Essential Nutrition, Vitafor, Manipulado…"
                maxLength={80}
              />
            </FormField>
          </div>

          <FormField label="Chamada visual curta (subtítulo)">
            <input
              className="input"
              value={draft.subtitle}
              onChange={(e) => setDraft((prev) => ({ ...prev, subtitle: e.target.value }))}
              placeholder="Ex.: Força muscular, recuperação e energia celular no dia a dia"
              maxLength={160}
            />
          </FormField>

          <FormField label="Descrição e motivo da indicação" required>
            <textarea
              className="input min-h-28"
              value={draft.description}
              onChange={(e) => setDraft((prev) => ({ ...prev, description: e.target.value }))}
              placeholder="Explique benefícios, diferenciais de qualidade (selo de pureza, forma biodisponível) e para quem costuma ser indicado…"
              maxLength={4000}
              required
            />
          </FormField>

          {/* Usage & Clinical Caution */}
          <div className="grid gap-3 sm:grid-cols-2">
            <FormField label="Modo de uso / Posologia orientativa">
              <textarea
                className="input min-h-20"
                value={draft.dosageNote}
                onChange={(e) => setDraft((prev) => ({ ...prev, dosageNote: e.target.value }))}
                placeholder="Ex.: 3g diluídos em 200 ml de água ou vitamina, diariamente."
                maxLength={500}
              />
            </FormField>

            <div className="space-y-2">
              <FormField label="Melhor horário / momento">
                <input
                  className="input"
                  value={draft.timingLabel}
                  onChange={(e) => setDraft((prev) => ({ ...prev, timingLabel: e.target.value }))}
                  placeholder="Ex.: Pós-treino ou com o almoço"
                  maxLength={80}
                />
              </FormField>
              <div className="flex flex-wrap gap-1">
                {VITRINE_TIMING_PRESETS.map((preset) => (
                  <button
                    key={preset}
                    type="button"
                    onClick={() => setDraft((prev) => ({ ...prev, timingLabel: preset }))}
                    className="rounded-full bg-[var(--paper)] px-2 py-0.5 text-[10px] font-medium text-[var(--muted)] hover:bg-[color-mix(in_oklab,var(--brand)_12%,transparent)] hover:text-[var(--brand)]"
                  >
                    {preset}
                  </button>
                ))}
              </div>
            </div>
          </div>

          <FormField
            label="Observação / Alerta clínico (opcional)"
            hint={
              activeCategoryMeta.requiresClinicalCaution
                ? "Esta categoria já exibe um aviso padrão de uso individualizado; preencha aqui se quiser personalizar."
                : "Ex.: Contraindicações, necessidade de exames ou uso sob prescrição."
            }
          >
            <textarea
              className="input min-h-18"
              value={draft.cautionNote}
              onChange={(e) => setDraft((prev) => ({ ...prev, cautionNote: e.target.value }))}
              placeholder={
                activeCategoryMeta.defaultCautionText ||
                "Ex.: Gestantes e lactantes devem validar dose individual em consulta."
              }
              maxLength={800}
            />
          </FormField>

          {activeCategoryMeta.requiresClinicalCaution && (
            <div className="flex items-start gap-2.5 rounded-2xl border border-amber-200 bg-amber-50/80 p-3 text-xs text-amber-950">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" />
              <p>
                Para <strong>{activeCategoryMeta.label}</strong>, o aplicativo destaca automaticamente um aviso de uso
                responsável e acompanhamento profissional no card do paciente.
              </p>
            </div>
          )}

          {/* Purchase Link, Coupon & Price */}
          <div className="grid gap-3 sm:grid-cols-2">
            <FormField label="Link externo (HTTPS, opcional)" hint="Loja parceira, farmácia de manipulação ou página do produto.">
              <input
                type="url"
                className="input"
                value={draft.externalUrl}
                onChange={(e) => setDraft((prev) => ({ ...prev, externalUrl: e.target.value }))}
                placeholder="https://..."
                maxLength={500}
              />
            </FormField>

            <FormField label="Texto do botão do link">
              <input
                className="input"
                value={draft.externalLabel}
                onChange={(e) => setDraft((prev) => ({ ...prev, externalLabel: e.target.value }))}
                placeholder="Ex.: Ver na loja, Pedir na farmácia…"
                maxLength={60}
              />
            </FormField>
          </div>

          <div className="grid gap-3 sm:grid-cols-3">
            <FormField label="Cupom de desconto">
              <input
                className="input uppercase"
                value={draft.couponCode}
                onChange={(e) => setDraft((prev) => ({ ...prev, couponCode: e.target.value.toUpperCase() }))}
                placeholder="Ex.: APNUTRI10"
                maxLength={40}
              />
            </FormField>

            <FormField label="Faixa de preço (opcional)">
              <input
                className="input"
                value={draft.priceHint}
                onChange={(e) => setDraft((prev) => ({ ...prev, priceHint: e.target.value }))}
                placeholder="Ex.: R$ 89 – R$ 119"
                maxLength={60}
              />
            </FormField>

            <FormField label="Ordem manual">
              <input
                type="number"
                className="input"
                value={draft.sortOrder}
                onChange={(e) => setDraft((prev) => ({ ...prev, sortOrder: Number(e.target.value) || 0 }))}
                min={-999}
                max={9999}
              />
            </FormField>
          </div>

          {/* Tags */}
          <div className="space-y-2">
            <div className="flex items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--ink)]">
                <Tag className="h-3.5 w-3.5 text-[var(--brand)]" />
                Tags visuais ({draft.tags.length}/12)
              </span>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {VITRINE_TAG_PRESETS.map((tag) => {
                const selected = draft.tags.includes(tag);
                return (
                  <button
                    key={tag}
                    type="button"
                    onClick={() => toggleTag(tag)}
                    className={`rounded-full border px-2.5 py-1 text-[11px] font-medium transition ${
                      selected
                        ? "border-[var(--brand)] bg-[var(--brand)] text-white"
                        : "border-[color-mix(in_oklab,var(--ink)_12%,transparent)] bg-white text-[var(--muted)] hover:text-[var(--ink)]"
                    }`}
                  >
                    {tag}
                  </button>
                );
              })}
            </div>
            {draft.tags.filter((t) => !(VITRINE_TAG_PRESETS as readonly string[]).includes(t)).length > 0 && (
              <div className="flex flex-wrap gap-1.5 pt-1">
                {draft.tags
                  .filter((t) => !(VITRINE_TAG_PRESETS as readonly string[]).includes(t))
                  .map((tag) => (
                    <span
                      key={tag}
                      className="inline-flex items-center gap-1 rounded-full bg-[color-mix(in_oklab,var(--brand)_14%,transparent)] px-2.5 py-1 text-[11px] font-semibold text-[var(--brand)]"
                    >
                      {tag}
                      <button type="button" onClick={() => toggleTag(tag)} aria-label={`Remover tag ${tag}`}>
                        <X className="h-3 w-3" />
                      </button>
                    </span>
                  ))}
              </div>
            )}
            <div className="flex gap-2">
              <input
                className="input flex-1 text-xs"
                value={customTag}
                onChange={(e) => setCustomTag(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    e.preventDefault();
                    addCustomTag();
                  }
                }}
                placeholder="Adicionar tag personalizada…"
                maxLength={40}
              />
              <button type="button" onClick={addCustomTag} className="btn btn-outline btn-sm shrink-0">
                Adicionar
              </button>
            </div>
          </div>

          {/* Visibility Toggles */}
          <div className="grid gap-2.5 rounded-2xl bg-[var(--paper)]/75 p-3.5 sm:grid-cols-3">
            <label className="flex cursor-pointer items-center gap-2.5 text-xs font-semibold text-[var(--ink)]">
              <input
                type="checkbox"
                checked={draft.featured}
                onChange={(e) => setDraft((prev) => ({ ...prev, featured: e.target.checked }))}
                className="h-4 w-4 accent-[var(--brand)]"
              />
              <span>Destacar no topo</span>
            </label>
            <label className="flex cursor-pointer items-center gap-2.5 text-xs font-semibold text-[var(--ink)]">
              <input
                type="checkbox"
                checked={draft.published}
                onChange={(e) => setDraft((prev) => ({ ...prev, published: e.target.checked }))}
                className="h-4 w-4 accent-[var(--brand)]"
              />
              <span>Publicado na vitrine</span>
            </label>
            <label className="flex cursor-pointer items-center gap-2.5 text-xs font-semibold text-[var(--ink)]">
              <input
                type="checkbox"
                checked={draft.archived}
                onChange={(e) => setDraft((prev) => ({ ...prev, archived: e.target.checked }))}
                className="h-4 w-4 accent-[var(--brand)]"
              />
              <span>Arquivado no acervo</span>
            </label>
          </div>

          <div className="flex items-center justify-end gap-2 pt-2">
            <button
              type="button"
              disabled={saving}
              onClick={() => setDialogOpen(false)}
              className="btn btn-ghost btn-sm"
            >
              Cancelar
            </button>
            <button type="submit" disabled={saving || uploadingPhoto} className="btn btn-primary btn-sm">
              {saving && <Loader2 className="h-4 w-4 animate-spin" />}
              <span>{saving ? "Salvando…" : draft.id ? "Salvar alterações" : "Publicar na vitrine"}</span>
            </button>
          </div>
        </form>
      </ResponsiveDialog>
    </div>
  );
}
