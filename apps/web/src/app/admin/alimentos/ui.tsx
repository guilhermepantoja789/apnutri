"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import {
  AlertCircle,
  Apple,
  ArrowLeftRight,
  Barcode,
  Camera,
  CheckCircle2,
  ChevronRight,
  Download,
  LayoutGrid,
  List,
  Pencil,
  Plus,
  Search,
  Trash2,
  X,
} from "lucide-react";
import { FoodThumbnail } from "@/components/food-thumbnail";
import { ResponsiveDialog } from "@/components/ui/responsive-dialog";
import { FormField } from "@/components/admin/form-controls";
import { nutrientsForGrams, type Micronutrients } from "@apnutri/nutrition";

interface FoodMeasure {
  id?: string;
  label: string;
  grams: number;
  isDefault?: boolean;
}

interface FoodRow {
  id: string;
  name: string;
  brand?: string | null;
  barcode?: string | null;
  source: string;
  category: string;
  energyKcal: number;
  proteinG: number;
  carbsG: number;
  fatG: number;
  fiberG: number;
  sodiumMg?: number | null;
  saturatedFatG?: number | null;
  sugarG?: number | null;
  imagePath?: string | null;
  imageSource?: string | null;
  verified?: boolean;
  aiUsageCount?: number;
  micronutrients?: Micronutrients | null;
  substitutionGroupId?: string | null;
  substitutionGroup?: { id: string; name: string; slug: string } | null;
  measures: Array<{ id: string; label: string; grams: number; isDefault?: boolean }>;
  aliases?: Array<{ id: string; term: string }>;
}

interface RemoteResult {
  source: "OFF" | "USDA";
  barcode?: string;
  externalId?: string;
  name: string;
  brand?: string | null;
  category?: string;
  imageUrl?: string | null;
  servingGrams?: number | null;
  servingLabel?: string | null;
  energyKcal: number;
  proteinG: number;
  carbsG: number;
  fatG: number;
  fiberG: number;
  sodiumMg?: number | null;
}

interface SubstitutionSuggestion {
  foodId: string;
  foodName: string;
  grams: number;
  deltaPct: number;
  measure?: { id: string; label: string; quantity: number; gramsPerUnit: number };
}

const SOURCE_LABELS: Record<string, string> = {
  "": "Todas",
  TACO: "TACO",
  IBGE: "IBGE",
  CUSTOM: "Próprios",
  OFF: "Open Food Facts",
  USDA: "USDA",
  AI_ESTIMATED: "IA (Evolutiva)",
};

const MICRO_LABELS: Array<{ key: keyof Micronutrients; label: string; unit: string }> = [
  { key: "calciumMg", label: "Cálcio", unit: "mg" },
  { key: "ironMg", label: "Ferro", unit: "mg" },
  { key: "magnesiumMg", label: "Magnésio", unit: "mg" },
  { key: "potassiumMg", label: "Potássio", unit: "mg" },
  { key: "zincMg", label: "Zinco", unit: "mg" },
  { key: "vitaminCMg", label: "Vitamina C", unit: "mg" },
  { key: "vitaminAUg", label: "Vitamina A", unit: "mcg" },
  { key: "thiamineMg", label: "Tiamina (B1)", unit: "mg" },
  { key: "riboflavinMg", label: "Riboflavina (B2)", unit: "mg" },
  { key: "niacinMg", label: "Niacina (B3)", unit: "mg" },
  { key: "vitaminB6Mg", label: "Vitamina B6", unit: "mg" },
  { key: "cholesterolMg", label: "Colesterol", unit: "mg" },
];

const PAGE_SIZE = 24;

export function FoodCatalogClient({
  groups,
  categories,
  stats,
}: {
  groups: Array<{ id: string; name: string; slug: string }>;
  categories: string[];
  stats: {
    total: number;
    withImage: number;
    TACO: number;
    IBGE: number;
    OFF: number;
    USDA: number;
    CUSTOM: number;
    AI_ESTIMATED?: number;
    aiPending?: number;
  };
}) {
  const [q, setQ] = useState("");
  const [source, setSource] = useState("");
  const [category, setCategory] = useState("");
  const [view, setView] = useState<"grid" | "list">("grid");
  const [items, setItems] = useState<FoodRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [hasMore, setHasMore] = useState(false);
  const [status, setStatus] = useState<{ ok: boolean; text: string } | null>(null);

  const [createOpen, setCreateOpen] = useState(false);
  const [editingFood, setEditingFood] = useState<FoodRow | null>(null);
  const [importOpen, setImportOpen] = useState(false);
  const [selectedFood, setSelectedFood] = useState<FoodRow | null>(null);

  const load = useCallback(async (query: string, src: string, cat: string, offset = 0, append = false) => {
    if (append) setLoadingMore(true);
    else setLoading(true);
    try {
      const params = new URLSearchParams({
        q: query,
        limit: String(PAGE_SIZE),
        offset: String(offset),
      });
      if (src) params.set("source", src);
      if (cat) params.set("category", cat);
      const res = await fetch(`/api/foods/search?${params.toString()}`);
      if (res.ok) {
        const data = await res.json();
        const rows: FoodRow[] = data.items || [];
        setItems((prev) => (append ? [...prev, ...rows] : rows));
        setHasMore(rows.length === PAGE_SIZE);
      }
    } finally {
      setLoading(false);
      setLoadingMore(false);
    }
  }, []);

  useEffect(() => {
    const t = setTimeout(() => load(q, source, category, 0, false), 180);
    return () => clearTimeout(t);
  }, [q, source, category, load]);

  useEffect(() => {
    if (!status) return;
    const t = setTimeout(() => setStatus(null), 5000);
    return () => clearTimeout(t);
  }, [status]);

  function openEdit(food: FoodRow) {
    setSelectedFood(null);
    setEditingFood(food);
    setCreateOpen(true);
  }

  function handleFoodSaved(saved: FoodRow, message: string) {
    setStatus({ ok: true, text: message });
    setCreateOpen(false);
    setEditingFood(null);
    load(q, source, category, 0, false);
    if (selectedFood?.id === saved.id) setSelectedFood(saved);
  }

  function handleFoodDeleted(id: string, softDeleted: boolean) {
    setStatus({
      ok: true,
      text: softDeleted
        ? "Alimento desativado (estava em uso em planos ou diário alimentar)."
        : "Alimento removido da base nutricional.",
    });
    setSelectedFood(null);
    setItems((prev) => prev.filter((item) => item.id !== id));
  }

  const sourcePills: Array<{ key: string; count: number }> = [
    { key: "", count: stats.total },
    { key: "TACO", count: stats.TACO },
    { key: "IBGE", count: stats.IBGE },
    { key: "CUSTOM", count: stats.CUSTOM },
    { key: "OFF", count: stats.OFF },
    { key: "USDA", count: stats.USDA },
    { key: "AI_ESTIMATED", count: stats.AI_ESTIMATED || 0 },
  ];

  return (
    <div className="space-y-5">
      {/* Compact Header with Primary Actions (no inline always-open forms!) */}
      <div className="flex flex-col gap-3 border-b border-[color-mix(in_oklab,var(--ink)_8%,transparent)] pb-5 sm:flex-row sm:items-end sm:justify-between">
        <div className="min-w-0 space-y-1">
          <nav className="mb-1 flex items-center gap-1 text-xs text-[var(--muted)]" aria-label="Breadcrumb">
            <Link href="/admin" className="hover:text-[var(--ink)] hover:underline">
              Painel
            </Link>
            <ChevronRight className="h-3 w-3 opacity-60" />
            <span className="font-medium text-[var(--ink)]">Alimentos</span>
          </nav>
          <h1 className="font-heading text-3xl tracking-tight sm:text-4xl">Base Nutricional</h1>
          <p className="text-sm text-[var(--muted)]">
            {stats.total} alimentos ativos · {stats.withImage} com foto
            {stats.aiPending ? ` · ${stats.aiPending} estimativa(s) IA pendente(s) de revisão` : ""} · busca rápida por nome, marca ou sinônimo.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            className="btn btn-outline btn-sm"
            onClick={() => setImportOpen(true)}
          >
            <Barcode className="h-4 w-4" />
            <span>Importar EAN / Remoto</span>
          </button>
          <button
            type="button"
            className="btn btn-primary btn-sm"
            onClick={() => {
              setEditingFood(null);
              setCreateOpen(true);
            }}
          >
            <Plus className="h-4 w-4" />
            <span>Novo alimento</span>
          </button>
        </div>
      </div>

      {status && (
        <div
          role="status"
          className={`flex items-center justify-between gap-2 rounded-2xl border px-4 py-3 text-xs font-medium ${
            status.ok
              ? "border-emerald-200 bg-emerald-50 text-emerald-900"
              : "border-rose-200 bg-rose-50 text-rose-900"
          }`}
        >
          <span className="flex items-center gap-2">
            {status.ok ? (
              <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" />
            ) : (
              <AlertCircle className="h-4 w-4 shrink-0 text-rose-600" />
            )}
            {status.text}
          </span>
          <button type="button" onClick={() => setStatus(null)} aria-label="Fechar aviso">
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      {/* Search & Filter Toolbar */}
      <div className="card space-y-3 p-4 sm:p-5">
        <div className="flex flex-wrap items-center gap-2.5">
          <div className="relative flex-1 min-w-[220px]">
            <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--muted)]" />
            <input
              className="input !pl-10 !pr-9"
              placeholder="Pesquisar alimento (ex.: aipim, tapioca, frango, banana, whey…)"
              value={q}
              onChange={(e) => setQ(e.target.value)}
            />
            {q && (
              <button
                type="button"
                onClick={() => setQ("")}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded-full p-1 text-[var(--muted)] hover:bg-[var(--paper)]"
                aria-label="Limpar busca"
              >
                <X className="h-4 w-4" />
              </button>
            )}
          </div>

          <select
            className="input !w-full sm:!w-52"
            value={category}
            onChange={(e) => setCategory(e.target.value)}
            aria-label="Filtrar por categoria"
          >
            <option value="">Todas as categorias</option>
            {categories.map((cat) => (
              <option key={cat} value={cat}>
                {cat}
              </option>
            ))}
          </select>

          <div
            className="inline-flex shrink-0 items-center rounded-xl border border-[color-mix(in_oklab,var(--ink)_10%,transparent)] bg-[var(--paper)] p-1"
            role="group"
            aria-label="Modo de visualização"
          >
            <button
              type="button"
              onClick={() => setView("grid")}
              className={`inline-flex h-8 w-8 items-center justify-center rounded-lg transition ${
                view === "grid" ? "bg-white text-[var(--ink)] shadow-xs" : "text-[var(--muted)] hover:text-[var(--ink)]"
              }`}
              title="Visualização em grade com fotos"
              aria-label="Grade"
            >
              <LayoutGrid className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={() => setView("list")}
              className={`inline-flex h-8 w-8 items-center justify-center rounded-lg transition ${
                view === "list" ? "bg-white text-[var(--ink)] shadow-xs" : "text-[var(--muted)] hover:text-[var(--ink)]"
              }`}
              title="Visualização em tabela compacta"
              aria-label="Lista"
            >
              <List className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Clickable Source Filter Pills */}
        <div className="no-scrollbar flex items-center gap-1.5 overflow-x-auto pb-0.5">
          {sourcePills.map((pill) => {
            const active = source === pill.key;
            return (
              <button
                key={pill.key || "all"}
                type="button"
                onClick={() => setSource(pill.key)}
                className={`inline-flex shrink-0 items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-semibold transition ${
                  active
                    ? "border-[var(--brand)] bg-[var(--brand)] text-white"
                    : "border-[color-mix(in_oklab,var(--ink)_10%,transparent)] bg-white text-[var(--ink)] hover:bg-[var(--paper)]"
                }`}
              >
                <span>{SOURCE_LABELS[pill.key]}</span>
                <span
                  className={`rounded-full px-1.5 py-0 text-[10px] ${
                    active ? "bg-white/20 text-white" : "bg-[var(--paper)] text-[var(--muted)]"
                  }`}
                >
                  {pill.count}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Results Area */}
      {loading ? (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
          {Array.from({ length: 8 }).map((_, i) => (
            <div key={i} className="card h-56 animate-pulse bg-[var(--surface)]/70 p-4" />
          ))}
        </div>
      ) : items.length === 0 ? (
        <div className="card flex flex-col items-center justify-center border-dashed px-6 py-12 text-center">
          <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-2xl bg-[color-mix(in_oklab,var(--brand)_12%,transparent)] text-[var(--brand)]">
            <Apple className="h-6 w-6" />
          </div>
          <p className="font-heading text-xl">Nenhum alimento encontrado</p>
          <p className="mt-1 max-w-md text-xs text-[var(--muted)]">
            {q || source || category
              ? "Ajuste a busca/filtros ou busque diretamente no Open Food Facts e USDA."
              : "A base nutricional ainda está vazia. Rode `npm run db:import-foods` ou cadastre um alimento próprio."}
          </p>
          <div className="mt-4 flex flex-wrap justify-center gap-2">
            <button type="button" className="btn btn-outline btn-sm" onClick={() => setImportOpen(true)}>
              <Barcode className="h-4 w-4" />
              Buscar no OFF / USDA
            </button>
            <button
              type="button"
              className="btn btn-primary btn-sm"
              onClick={() => {
                setEditingFood(null);
                setCreateOpen(true);
              }}
            >
              <Plus className="h-4 w-4" />
              Cadastrar próprio
            </button>
          </div>
        </div>
      ) : view === "grid" ? (
        <div className="grid gap-3.5 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
          {items.map((f) => {
            const defaultMeasure = f.measures[0];
            return (
              <button
                key={f.id}
                type="button"
                onClick={() => setSelectedFood(f)}
                className="card card-interactive group flex flex-col overflow-hidden text-left hover:border-[color-mix(in_oklab,var(--brand)_35%,transparent)]"
              >
                <div className="relative">
                  <FoodThumbnail
                    src={f.imagePath}
                    alt={f.name}
                    category={f.category}
                    groupSlug={f.substitutionGroup?.slug}
                    size="hero"
                    className="!rounded-none !border-x-0 !border-t-0"
                  />
                  <span className="absolute left-2.5 top-2.5 rounded-full border border-white/60 bg-white/90 px-2 py-0.5 text-[10px] font-bold text-[var(--ink)] backdrop-blur-xs">
                    {f.source === "AI_ESTIMATED" ? (f.verified ? "IA ✓" : "IA · Pendente") : f.source}
                  </span>
                  <span className="absolute right-2.5 top-2.5 rounded-full bg-black/65 px-2 py-0.5 text-[10px] font-semibold text-white backdrop-blur-xs">
                    {Math.round(f.energyKcal)} kcal
                  </span>
                </div>

                <div className="flex flex-1 flex-col justify-between gap-2.5 p-3.5">
                  <div>
                    <p className="line-clamp-2 text-sm font-semibold leading-snug text-[var(--ink)] group-hover:text-[var(--brand)]">
                      {f.name}
                    </p>
                    <p className="mt-0.5 truncate text-[11px] text-[var(--muted)]">
                      {f.substitutionGroup?.name || f.category}
                    </p>
                  </div>

                  <div className="space-y-1.5">
                    <div className="grid grid-cols-4 gap-1 rounded-xl bg-[var(--paper)]/75 px-2 py-1.5 text-center text-[10px]">
                      <div>
                        <span className="block text-[var(--muted)]">P</span>
                        <strong className="font-semibold text-[var(--ink)]">{f.proteinG.toFixed(1)}g</strong>
                      </div>
                      <div>
                        <span className="block text-[var(--muted)]">C</span>
                        <strong className="font-semibold text-[var(--ink)]">{f.carbsG.toFixed(1)}g</strong>
                      </div>
                      <div>
                        <span className="block text-[var(--muted)]">G</span>
                        <strong className="font-semibold text-[var(--ink)]">{f.fatG.toFixed(1)}g</strong>
                      </div>
                      <div>
                        <span className="block text-[var(--muted)]">F</span>
                        <strong className="font-semibold text-[var(--ink)]">{f.fiberG.toFixed(1)}g</strong>
                      </div>
                    </div>
                    {defaultMeasure && (
                      <p className="truncate text-[11px] text-[var(--muted)]">
                        {defaultMeasure.label} ({defaultMeasure.grams}g)
                      </p>
                    )}
                  </div>
                </div>
              </button>
            );
          })}
        </div>
      ) : (
        <div className="card overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full min-w-[680px] text-left text-sm">
              <thead className="border-b border-[color-mix(in_oklab,var(--ink)_8%,transparent)] bg-[var(--paper)]/60 text-[11px] font-bold uppercase tracking-wider text-[var(--muted)]">
                <tr>
                  <th className="px-4 py-3">Alimento</th>
                  <th className="px-3 py-3">Fonte</th>
                  <th className="px-3 py-3">Medida padrão</th>
                  <th className="px-3 py-3 text-right">Kcal</th>
                  <th className="px-3 py-3 text-right">Prot.</th>
                  <th className="px-3 py-3 text-right">Carbo</th>
                  <th className="px-3 py-3 text-right">Gord.</th>
                  <th className="px-3 py-3 text-right">Fibra</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[color-mix(in_oklab,var(--ink)_6%,transparent)]">
                {items.map((f) => (
                  <tr
                    key={f.id}
                    onClick={() => setSelectedFood(f)}
                    className="cursor-pointer transition hover:bg-[var(--paper)]/55"
                  >
                    <td className="px-4 py-2.5">
                      <div className="flex items-center gap-3 min-w-0">
                        <FoodThumbnail
                          src={f.imagePath}
                          alt={f.name}
                          category={f.category}
                          groupSlug={f.substitutionGroup?.slug}
                          size="sm"
                        />
                        <div className="min-w-0">
                          <p className="truncate font-medium text-[var(--ink)]">{f.name}</p>
                          <p className="truncate text-xs text-[var(--muted)]">{f.category}</p>
                        </div>
                      </div>
                    </td>
                    <td className="px-3 py-2.5">
                      <span className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                        f.source === "AI_ESTIMATED" && !f.verified
                          ? "bg-amber-100 text-amber-900"
                          : "bg-[var(--paper)]"
                      }`}>
                        {f.source === "AI_ESTIMATED" ? (f.verified ? "IA ✓" : "IA · Pendente") : f.source}
                      </span>
                    </td>
                    <td className="px-3 py-2.5 text-xs text-[var(--muted)]">
                      {f.measures[0] ? `${f.measures[0].label} (${f.measures[0].grams}g)` : "100g"}
                    </td>
                    <td className="px-3 py-2.5 text-right font-semibold tabular-nums">{Math.round(f.energyKcal)}</td>
                    <td className="px-3 py-2.5 text-right text-xs tabular-nums text-[var(--muted)]">{f.proteinG.toFixed(1)}g</td>
                    <td className="px-3 py-2.5 text-right text-xs tabular-nums text-[var(--muted)]">{f.carbsG.toFixed(1)}g</td>
                    <td className="px-3 py-2.5 text-right text-xs tabular-nums text-[var(--muted)]">{f.fatG.toFixed(1)}g</td>
                    <td className="px-3 py-2.5 text-right text-xs tabular-nums text-[var(--muted)]">{f.fiberG.toFixed(1)}g</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="border-t border-[color-mix(in_oklab,var(--ink)_6%,transparent)] bg-[var(--paper)]/35 px-4 py-2 text-[11px] text-[var(--muted)]">
            Valores nutricionais por 100g. Clique em qualquer alimento para ver detalhes, micronutrientes, foto e medidas caseiras.
          </p>
        </div>
      )}

      {!loading && hasMore && (
        <div className="flex justify-center pt-1">
          <button
            type="button"
            className="btn btn-outline btn-sm"
            disabled={loadingMore}
            onClick={() => load(q, source, category, items.length, true)}
          >
            {loadingMore ? "Carregando…" : "Carregar mais alimentos"}
          </button>
        </div>
      )}

      {/* Modal: Create or Edit Custom Food */}
      <CreateOrEditFoodDialog
        open={createOpen}
        onClose={() => {
          setCreateOpen(false);
          setEditingFood(null);
        }}
        groups={groups}
        categories={categories}
        food={editingFood}
        onSaved={handleFoodSaved}
      />

      {/* Modal: Import Barcode EAN or Remote Search */}
      <ImportFoodDialog
        open={importOpen}
        onClose={() => setImportOpen(false)}
        onImported={(food, text) => {
          setStatus({ ok: true, text });
          load(q, source, category, 0, false);
          if (food) setSelectedFood(food);
        }}
      />

      {/* Drawer: Food Details (Photo Upload, Macros per Measure, Micros, Substitutions) */}
      <FoodDetailDrawer
        food={selectedFood}
        onClose={() => setSelectedFood(null)}
        onEdit={openEdit}
        onImageChanged={(updated) => {
          setSelectedFood(updated);
          setItems((prev) => prev.map((it) => (it.id === updated.id ? { ...it, ...updated } : it)));
        }}
        onApproved={(updated) => {
          setSelectedFood(updated);
          setItems((prev) => prev.map((it) => (it.id === updated.id ? { ...it, ...updated } : it)));
          setStatus({ ok: true, text: `"${updated.name}" aprovado e promovido para a base verificada!` });
        }}
        onDeleted={handleFoodDeleted}
      />
    </div>
  );
}

function CreateOrEditFoodDialog({
  open,
  onClose,
  groups,
  categories,
  food,
  onSaved,
}: {
  open: boolean;
  onClose: () => void;
  groups: Array<{ id: string; name: string; slug: string }>;
  categories: string[];
  food: FoodRow | null;
  onSaved: (food: FoodRow, message: string) => void;
}) {
  const isEdit = Boolean(food);
  const [name, setName] = useState("");
  const [brand, setBrand] = useState("");
  const [category, setCategory] = useState("Receitas e alimentos da clínica");
  const [groupId, setGroupId] = useState(groups[0]?.id || "");
  const [kcal, setKcal] = useState("0");
  const [prot, setProt] = useState("0");
  const [carb, setCarb] = useState("0");
  const [fat, setFat] = useState("0");
  const [fiber, setFiber] = useState("0");
  const [sodium, setSodium] = useState("");
  const [aliasesText, setAliasesText] = useState("");
  const [measures, setMeasures] = useState<FoodMeasure[]>([{ label: "Porção média", grams: 100, isDefault: true }]);
  const [photoFile, setPhotoFile] = useState<File | null>(null);
  const [photoPreview, setPhotoPreview] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    if (!open) return;
    setError("");
    setPhotoFile(null);
    if (food) {
      setName(food.name);
      setBrand(food.brand || "");
      setCategory(food.category);
      setGroupId(food.substitutionGroupId || "");
      setKcal(String(food.energyKcal));
      setProt(String(food.proteinG));
      setCarb(String(food.carbsG));
      setFat(String(food.fatG));
      setFiber(String(food.fiberG));
      setSodium(food.sodiumMg != null ? String(food.sodiumMg) : "");
      setAliasesText((food.aliases || []).map((a) => a.term).join(", "));
      setMeasures(
        food.measures.length > 0
          ? food.measures.map((m, idx) => ({ id: m.id, label: m.label, grams: m.grams, isDefault: m.isDefault ?? idx === 0 }))
          : [{ label: "Porção padrão (100g)", grams: 100, isDefault: true }],
      );
      setPhotoPreview(food.imagePath || null);
    } else {
      setName("");
      setBrand("");
      setCategory("Receitas e alimentos da clínica");
      setGroupId(groups[0]?.id || "");
      setKcal("150");
      setProt("10");
      setCarb("20");
      setFat("4");
      setFiber("2");
      setSodium("");
      setAliasesText("");
      setMeasures([{ label: "Unidade / Porção", grams: 100, isDefault: true }]);
      setPhotoPreview(null);
    }
  }, [open, food, groups]);

  function autoCalcKcal() {
    const calc = Math.round(Number(prot || 0) * 4 + Number(carb || 0) * 4 + Number(fat || 0) * 9);
    setKcal(String(calc));
  }

  function handlePhotoPick(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setPhotoFile(file);
    const reader = new FileReader();
    reader.onload = () => setPhotoPreview(typeof reader.result === "string" ? reader.result : null);
    reader.readAsDataURL(file);
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setError("");
    try {
      const payload = {
        name: name.trim(),
        brand: brand.trim() || null,
        category: category.trim() || "Receitas e alimentos da clínica",
        substitutionGroupId: groupId || null,
        energyKcal: Number(kcal) || 0,
        proteinG: Number(prot) || 0,
        carbsG: Number(carb) || 0,
        fatG: Number(fat) || 0,
        fiberG: Number(fiber) || 0,
        sodiumMg: sodium.trim() ? Number(sodium) : null,
        aliases: aliasesText
          .split(",")
          .map((s) => s.trim())
          .filter(Boolean),
        measures: measures
          .filter((m) => m.label.trim() && Number(m.grams) > 0)
          .map((m, idx) => ({ ...m, label: m.label.trim(), grams: Number(m.grams), isDefault: idx === 0 })),
      };

      const res = await fetch(isEdit ? `/api/foods/${food!.id}` : "/api/foods", {
        method: isEdit ? "PATCH" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Erro ao salvar alimento.");
        return;
      }

      let savedFood: FoodRow = data.food;
      if (photoFile) {
        const fd = new FormData();
        fd.append("file", photoFile);
        const imgRes = await fetch(`/api/foods/${savedFood.id}/image`, { method: "POST", body: fd });
        if (imgRes.ok) {
          const imgData = await imgRes.json();
          savedFood = imgData.food || savedFood;
        }
      }

      onSaved(savedFood, isEdit ? "Alimento atualizado com sucesso!" : "Alimento próprio cadastrado com sucesso!");
    } finally {
      setSaving(false);
    }
  }

  return (
    <ResponsiveDialog
      open={open}
      onClose={onClose}
      variant="drawer"
      size="lg"
      title={isEdit ? "Editar alimento" : "Cadastrar alimento próprio"}
      description="Informe os valores nutricionais referentes a 100g do alimento ou receita."
      footer={
        <>
          <button type="button" className="btn btn-ghost btn-sm" onClick={onClose}>
            Cancelar
          </button>
          <button type="submit" form="food-upsert-form" className="btn btn-primary btn-sm" disabled={saving}>
            {saving ? "Salvando…" : isEdit ? "Salvar alterações" : "Cadastrar alimento"}
          </button>
        </>
      }
    >
      <form id="food-upsert-form" onSubmit={submit} className="space-y-4">
        {error && (
          <div className="rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs font-medium text-rose-900">
            {error}
          </div>
        )}

        {/* Photo Upload */}
        <div className="flex items-center gap-4 rounded-2xl border border-[color-mix(in_oklab,var(--ink)_8%,transparent)] bg-[var(--paper)]/55 p-3.5">
          <FoodThumbnail src={photoPreview} alt={name || "Alimento"} category={category} size="lg" />
          <div className="space-y-1.5 min-w-0">
            <p className="text-xs font-semibold text-[var(--ink)]">Foto do alimento (opcional)</p>
            <p className="text-[11px] text-[var(--muted)]">Convertida automaticamente para WebP 400×400.</p>
            <label className="btn btn-outline btn-sm cursor-pointer">
              <Camera className="h-3.5 w-3.5" />
              <span>{photoPreview ? "Trocar foto" : "Enviar foto"}</span>
              <input type="file" accept="image/png,image/jpeg,image/webp" className="hidden" onChange={handlePhotoPick} />
            </label>
          </div>
        </div>

        <FormField label="Nome do alimento ou receita" required>
          <input className="input" required value={name} onChange={(e) => setName(e.target.value)} placeholder="Ex.: Bolo de banana com aveia da clínica" />
        </FormField>

        <div className="grid gap-3 sm:grid-cols-2">
          <FormField label="Categoria">
            <input
              list="food-categories-list"
              className="input"
              value={category}
              onChange={(e) => setCategory(e.target.value)}
            />
            <datalist id="food-categories-list">
              {categories.map((c) => (
                <option key={c} value={c} />
              ))}
            </datalist>
          </FormField>
          <FormField label="Grupo de substituição">
            <select className="input" value={groupId} onChange={(e) => setGroupId(e.target.value)}>
              <option value="">Sem grupo</option>
              {groups.map((g) => (
                <option key={g.id} value={g.id}>
                  {g.name}
                </option>
              ))}
            </select>
          </FormField>
        </div>

        <div className="grid gap-3 sm:grid-cols-2">
          <FormField label="Marca / Fabricante" hint="Opcional">
            <input className="input" value={brand} onChange={(e) => setBrand(e.target.value)} />
          </FormField>
          <FormField label="Sinônimos / Aliases" hint="Separados por vírgula">
            <input className="input" value={aliasesText} onChange={(e) => setAliasesText(e.target.value)} placeholder="Ex.: panqueca fit, bolo funcional" />
          </FormField>
        </div>

        {/* Nutritional values per 100g */}
        <div className="space-y-2.5 rounded-2xl border border-[color-mix(in_oklab,var(--ink)_8%,transparent)] p-4">
          <div className="flex items-center justify-between gap-2">
            <p className="text-xs font-bold uppercase tracking-wider text-[var(--muted)]">Composição por 100g</p>
            <button type="button" onClick={autoCalcKcal} className="text-xs font-semibold text-[var(--brand)] hover:underline">
              Calcular kcal pelos macros
            </button>
          </div>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
            <FormField label="Energia (kcal)" required>
              <input className="input" type="number" step="0.1" min="0" required value={kcal} onChange={(e) => setKcal(e.target.value)} />
            </FormField>
            <FormField label="Proteína (g)" required>
              <input className="input" type="number" step="0.1" min="0" required value={prot} onChange={(e) => setProt(e.target.value)} />
            </FormField>
            <FormField label="Carboidrato (g)" required>
              <input className="input" type="number" step="0.1" min="0" required value={carb} onChange={(e) => setCarb(e.target.value)} />
            </FormField>
            <FormField label="Gordura (g)" required>
              <input className="input" type="number" step="0.1" min="0" required value={fat} onChange={(e) => setFat(e.target.value)} />
            </FormField>
            <FormField label="Fibras (g)">
              <input className="input" type="number" step="0.1" min="0" value={fiber} onChange={(e) => setFiber(e.target.value)} />
            </FormField>
            <FormField label="Sódio (mg)">
              <input className="input" type="number" step="0.1" min="0" value={sodium} onChange={(e) => setSodium(e.target.value)} placeholder="Opcional" />
            </FormField>
          </div>
        </div>

        {/* Household Measures */}
        <div className="space-y-2.5 rounded-2xl border border-[color-mix(in_oklab,var(--ink)_8%,transparent)] p-4">
          <div className="flex items-center justify-between gap-2">
            <p className="text-xs font-bold uppercase tracking-wider text-[var(--muted)]">Medidas caseiras</p>
            <button
              type="button"
              onClick={() => setMeasures((prev) => [...prev, { label: "", grams: 50 }])}
              className="text-xs font-semibold text-[var(--brand)] hover:underline"
            >
              + Adicionar medida
            </button>
          </div>
          <div className="space-y-2">
            {measures.map((m, idx) => (
              <div key={idx} className="flex items-center gap-2">
                <input
                  className="input flex-1 !py-1.5 text-sm"
                  placeholder="Ex.: Fatia média, Colher de sopa"
                  value={m.label}
                  onChange={(e) =>
                    setMeasures((prev) => prev.map((x, i) => (i === idx ? { ...x, label: e.target.value } : x)))
                  }
                />
                <input
                  className="input !w-24 !py-1.5 text-sm"
                  type="number"
                  step="0.5"
                  min="1"
                  placeholder="g"
                  value={m.grams}
                  onChange={(e) =>
                    setMeasures((prev) =>
                      prev.map((x, i) => (i === idx ? { ...x, grams: Number(e.target.value) || 0 } : x)),
                    )
                  }
                />
                {measures.length > 1 && (
                  <button
                    type="button"
                    onClick={() => setMeasures((prev) => prev.filter((_, i) => i !== idx))}
                    className="btn-icon h-9 w-9 text-[var(--muted)] hover:bg-rose-50 hover:text-rose-700"
                    aria-label="Remover medida"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                )}
              </div>
            ))}
          </div>
        </div>
      </form>
    </ResponsiveDialog>
  );
}

function ImportFoodDialog({
  open,
  onClose,
  onImported,
}: {
  open: boolean;
  onClose: () => void;
  onImported: (food: FoodRow | null, message: string) => void;
}) {
  const [tab, setTab] = useState<"ean" | "remote">("ean");
  const [ean, setEan] = useState("");
  const [query, setQuery] = useState("");
  const [remoteItems, setRemoteItems] = useState<RemoteResult[]>([]);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);

  useEffect(() => {
    if (!open) {
      setMsg(null);
      setRemoteItems([]);
    }
  }, [open]);

  async function lookupEan(e: React.FormEvent) {
    e.preventDefault();
    if (!ean.trim()) return;
    setBusy(true);
    setMsg(null);
    try {
      const res = await fetch(`/api/foods/barcode/${encodeURIComponent(ean.trim())}`);
      const data = await res.json();
      if (!res.ok) setMsg({ ok: false, text: data.error || "Código de barras não encontrado." });
      else {
        setEan("");
        onClose();
        onImported(data.food, `Importado do Open Food Facts: ${data.food.name}`);
      }
    } finally {
      setBusy(false);
    }
  }

  async function searchRemote(e: React.FormEvent) {
    e.preventDefault();
    if (query.trim().length < 3) {
      setMsg({ ok: false, text: "Digite ao menos 3 caracteres para pesquisar externamente." });
      return;
    }
    setBusy(true);
    setMsg(null);
    try {
      const res = await fetch(`/api/foods/search?q=${encodeURIComponent(query.trim())}&limit=5&remote=1&usda=1`);
      const data = await res.json();
      const rows: RemoteResult[] = data.remote || [];
      setRemoteItems(rows);
      if (rows.length === 0) setMsg({ ok: false, text: "Nenhum resultado encontrado nas bases remotas." });
    } finally {
      setBusy(false);
    }
  }

  async function importRemote(item: RemoteResult) {
    setBusy(true);
    setMsg(null);
    try {
      const res = await fetch("/api/foods/import-remote", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(item),
      });
      const data = await res.json();
      if (!res.ok) setMsg({ ok: false, text: data.error || "Falha ao importar alimento." });
      else {
        onClose();
        onImported(
          data.food,
          data.alreadyExisted
            ? `Já estava cadastrado na base: ${data.food.name}`
            : `Importado com sucesso: ${data.food.name}`,
        );
      }
    } finally {
      setBusy(false);
    }
  }

  return (
    <ResponsiveDialog
      open={open}
      onClose={onClose}
      size="lg"
      title="Importar alimento externo"
      description="Consulte o Open Food Facts ou USDA e salve localmente (incluindo foto do produto quando disponível)."
    >
      <div className="space-y-4">
        <div className="segmented">
          <button
            type="button"
            className="segmented-item"
            data-active={tab === "ean"}
            onClick={() => setTab("ean")}
          >
            <Barcode className="h-4 w-4" />
            <span>Por código de barras (EAN)</span>
          </button>
          <button
            type="button"
            className="segmented-item"
            data-active={tab === "remote"}
            onClick={() => setTab("remote")}
          >
            <Search className="h-4 w-4" />
            <span>Buscar por nome (OFF / USDA)</span>
          </button>
        </div>

        {msg && (
          <div
            className={`rounded-xl border px-3.5 py-2.5 text-xs font-medium ${
              msg.ok ? "border-emerald-200 bg-emerald-50 text-emerald-900" : "border-rose-200 bg-rose-50 text-rose-900"
            }`}
          >
            {msg.text}
          </div>
        )}

        {tab === "ean" ? (
          <form onSubmit={lookupEan} className="space-y-3">
            <FormField label="Código de barras (EAN-8 / EAN-13)" required hint="Ex.: 7891000100103">
              <input
                className="input"
                inputMode="numeric"
                required
                placeholder="Digite os dígitos do código de barras"
                value={ean}
                onChange={(e) => setEan(e.target.value)}
              />
            </FormField>
            <button type="submit" className="btn btn-primary w-full sm:w-auto" disabled={busy}>
              <Barcode className="h-4 w-4" />
              <span>{busy ? "Consultando…" : "Buscar e importar EAN"}</span>
            </button>
          </form>
        ) : (
          <div className="space-y-4">
            <form onSubmit={searchRemote} className="flex flex-col gap-2 sm:flex-row">
              <input
                className="input flex-1"
                placeholder="Ex.: iogurte grego, barra de proteína, whey…"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
              />
              <button type="submit" className="btn btn-primary btn-sm shrink-0" disabled={busy}>
                <Search className="h-4 w-4" />
                <span>{busy ? "Buscando…" : "Pesquisar"}</span>
              </button>
            </form>

            {remoteItems.length > 0 && (
              <div className="divide-y divide-[color-mix(in_oklab,var(--ink)_7%,transparent)] overflow-hidden rounded-2xl border border-[color-mix(in_oklab,var(--ink)_10%,transparent)] bg-white">
                {remoteItems.map((item, idx) => (
                  <div key={`${item.source}-${item.barcode || item.externalId || idx}`} className="flex items-center justify-between gap-3 p-3">
                    <div className="flex min-w-0 items-center gap-3">
                      <FoodThumbnail src={item.imageUrl} alt={item.name} category={item.category} size="md" />
                      <div className="min-w-0">
                        <p className="truncate text-sm font-medium text-[var(--ink)]">{item.name}</p>
                        <p className="truncate text-xs text-[var(--muted)]">
                          <span className="font-semibold">{item.source}</span>
                          {item.brand ? ` · ${item.brand}` : ""} · {Math.round(item.energyKcal)} kcal · P{Math.round(item.proteinG)} C{Math.round(item.carbsG)} G{Math.round(item.fatG)}
                        </p>
                      </div>
                    </div>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => importRemote(item)}
                      className="btn btn-ghost btn-sm shrink-0"
                    >
                      <Download className="h-3.5 w-3.5" />
                      <span>Importar</span>
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </div>
    </ResponsiveDialog>
  );
}

function FoodDetailDrawer({
  food,
  onClose,
  onEdit,
  onImageChanged,
  onApproved,
  onDeleted,
}: {
  food: FoodRow | null;
  onClose: () => void;
  onEdit: (food: FoodRow) => void;
  onImageChanged: (food: FoodRow) => void;
  onApproved: (food: FoodRow) => void;
  onDeleted: (id: string, softDeleted: boolean) => void;
}) {
  const [detail, setDetail] = useState<FoodRow | null>(null);
  const [selectedGrams, setSelectedGrams] = useState<number>(100);
  const [subs, setSubs] = useState<SubstitutionSuggestion[]>([]);
  const [uploading, setUploading] = useState(false);
  const [approving, setApproving] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [err, setErr] = useState("");

  useEffect(() => {
    if (!food) {
      setDetail(null);
      setSubs([]);
      return;
    }
    setDetail(food);
    setSelectedGrams(100);
    setErr("");

    fetch(`/api/foods/${food.id}`)
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (d?.food) setDetail(d.food);
      })
      .catch(() => null);

    fetch(`/api/foods/substitutions?foodId=${encodeURIComponent(food.id)}&grams=100`)
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (d?.suggestions) setSubs(d.suggestions);
      })
      .catch(() => null);
  }, [food]);

  async function uploadPhoto(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file || !detail) return;
    setUploading(true);
    setErr("");
    try {
      const fd = new FormData();
      fd.append("file", file);
      const res = await fetch(`/api/foods/${detail.id}/image`, { method: "POST", body: fd });
      const data = await res.json();
      if (!res.ok) setErr(data.error || "Erro ao enviar foto.");
      else if (data.food) onImageChanged(data.food);
    } finally {
      setUploading(false);
      e.target.value = "";
    }
  }

  async function removePhoto() {
    if (!detail) return;
    setUploading(true);
    try {
      const res = await fetch(`/api/foods/${detail.id}/image`, { method: "DELETE" });
      const data = await res.json();
      if (res.ok && data.food) onImageChanged(data.food);
    } finally {
      setUploading(false);
    }
  }

  async function approveFood() {
    if (!detail) return;
    setApproving(true);
    setErr("");
    try {
      const res = await fetch(`/api/foods/${detail.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ verified: true, priority: 90 }),
      });
      const data = await res.json();
      if (!res.ok) setErr(data.error || "Erro ao aprovar alimento.");
      else if (data.food) onApproved(data.food);
    } finally {
      setApproving(false);
    }
  }

  async function removeFood() {
    if (!detail || !confirm(`Desativar ou remover "${detail.name}"?`)) return;
    setDeleting(true);
    try {
      const res = await fetch(`/api/foods/${detail.id}`, { method: "DELETE" });
      const data = await res.json();
      if (res.ok) onDeleted(detail.id, Boolean(data.softDeleted));
      else setErr(data.error || "Erro ao remover alimento.");
    } finally {
      setDeleting(false);
    }
  }

  const active = detail || food;
  if (!active) return null;

  const calc = nutrientsForGrams(active, selectedGrams);
  const micros = (active.micronutrients || {}) as Micronutrients;
  const filledMicros = MICRO_LABELS.filter((m) => micros[m.key] != null && Number(micros[m.key]) > 0);

  return (
    <ResponsiveDialog
      open={Boolean(food)}
      onClose={onClose}
      variant="drawer"
      size="lg"
      title={active.name}
      description={active.brand ? `${active.brand} · ${active.category}` : active.category}
      headerBadge={
        <span className="rounded-full bg-[var(--paper)] px-2.5 py-0.5 text-[10px] font-bold text-[var(--ink)]">
          {active.source}
        </span>
      }
      footer={
        <div className="flex w-full items-center justify-between gap-2">
          <button
            type="button"
            onClick={removeFood}
            disabled={deleting}
            className="btn btn-sm text-rose-700 hover:bg-rose-50"
          >
            <Trash2 className="h-3.5 w-3.5" />
            <span>{deleting ? "Removendo…" : "Desativar"}</span>
          </button>
          <div className="flex items-center gap-2">
            {active.source === "AI_ESTIMATED" && !active.verified && (
              <button
                type="button"
                className="btn btn-sm border border-emerald-200 bg-emerald-50 text-emerald-900 hover:bg-emerald-100"
                disabled={approving}
                onClick={approveFood}
              >
                <CheckCircle2 className="h-3.5 w-3.5" />
                <span>{approving ? "Aprovando…" : "Aprovar na base"}</span>
              </button>
            )}
            <button type="button" className="btn btn-outline btn-sm" onClick={() => onEdit(active)}>
              <Pencil className="h-3.5 w-3.5" />
              <span>Editar</span>
            </button>
            <button type="button" className="btn btn-primary btn-sm" onClick={onClose}>
              Fechar
            </button>
          </div>
        </div>
      }
    >
      <div className="space-y-5">
        {err && (
          <div className="rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs font-medium text-rose-900">
            {err}
          </div>
        )}

        {/* Photo hero with quick upload/remove */}
        <div className="space-y-2.5">
          <FoodThumbnail
            src={active.imagePath}
            alt={active.name}
            category={active.category}
            groupSlug={active.substitutionGroup?.slug}
            size="hero"
          />
          <div className="flex flex-wrap items-center gap-2">
            <label className="btn btn-outline btn-sm cursor-pointer">
              <Camera className="h-3.5 w-3.5" />
              <span>{uploading ? "Enviando…" : active.imagePath ? "Trocar foto" : "Adicionar foto"}</span>
              <input
                type="file"
                accept="image/png,image/jpeg,image/webp"
                className="hidden"
                disabled={uploading}
                onChange={uploadPhoto}
              />
            </label>
            {active.imagePath && (
              <button type="button" className="btn btn-sm text-rose-700 hover:bg-rose-50" disabled={uploading} onClick={removePhoto}>
                Remover foto
              </button>
            )}
            {active.imageSource && (
              <span className="text-[11px] text-[var(--muted)]">Origem: {active.imageSource}</span>
            )}
          </div>
        </div>

        {/* Portion selector + Macros */}
        <div className="space-y-3 rounded-2xl border border-[color-mix(in_oklab,var(--ink)_8%,transparent)] bg-[var(--paper)]/45 p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-xs font-bold uppercase tracking-wider text-[var(--muted)]">
              Informação nutricional
            </p>
            <select
              className="input !w-auto !min-h-[34px] !py-1 text-xs"
              value={selectedGrams}
              onChange={(e) => setSelectedGrams(Number(e.target.value) || 100)}
            >
              <option value={100}>Base 100g</option>
              {active.measures.map((m) => (
                <option key={m.id} value={m.grams}>
                  {m.label} ({m.grams}g)
                </option>
              ))}
            </select>
          </div>

          <div className="grid grid-cols-5 gap-2 text-center">
            {[
              { label: "Energia", val: `${Math.round(calc.energyKcal)}`, unit: "kcal" },
              { label: "Prot.", val: `${calc.proteinG}`, unit: "g" },
              { label: "Carbo", val: `${calc.carbsG}`, unit: "g" },
              { label: "Gord.", val: `${calc.fatG}`, unit: "g" },
              { label: "Fibras", val: `${calc.fiberG}`, unit: "g" },
            ].map((stat) => (
              <div key={stat.label} className="rounded-xl bg-white px-2 py-2.5 shadow-xs">
                <p className="text-[10px] font-semibold text-[var(--muted)]">{stat.label}</p>
                <p className="font-heading mt-0.5 text-base leading-none text-[var(--ink)]">{stat.val}</p>
                <p className="mt-0.5 text-[10px] text-[var(--muted)]">{stat.unit}</p>
              </div>
            ))}
          </div>

          <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-[var(--muted)]">
            {active.sodiumMg != null && <span>Sódio: {Math.round(calc.sodiumMg)} mg</span>}
            {active.saturatedFatG != null && (
              <span>Gord. saturada: {((active.saturatedFatG * selectedGrams) / 100).toFixed(1)} g</span>
            )}
            {active.sugarG != null && (
              <span>Açúcares: {((active.sugarG * selectedGrams) / 100).toFixed(1)} g</span>
            )}
            {active.barcode && <span className="font-mono">EAN: {active.barcode}</span>}
          </div>
        </div>

        {/* Household Measures */}
        <div>
          <p className="mb-2 text-xs font-bold uppercase tracking-wider text-[var(--muted)]">
            Medidas caseiras cadastradas ({active.measures.length})
          </p>
          <div className="flex flex-wrap gap-1.5">
            {active.measures.map((m) => (
              <button
                key={m.id}
                type="button"
                onClick={() => setSelectedGrams(m.grams)}
                className={`rounded-full border px-3 py-1 text-xs font-medium transition ${
                  selectedGrams === m.grams
                    ? "border-[var(--brand)] bg-[color-mix(in_oklab,var(--brand)_10%,transparent)] text-[var(--brand)]"
                    : "border-[color-mix(in_oklab,var(--ink)_10%,transparent)] bg-white text-[var(--ink)]"
                }`}
              >
                {m.label} ({m.grams}g)
              </button>
            ))}
          </div>
        </div>

        {/* Aliases */}
        {active.aliases && active.aliases.length > 0 && (
          <div>
            <p className="mb-2 text-xs font-bold uppercase tracking-wider text-[var(--muted)]">Sinônimos de busca</p>
            <div className="flex flex-wrap gap-1.5">
              {active.aliases.map((a) => (
                <span key={a.id} className="rounded-full bg-[var(--paper)] px-2.5 py-0.5 text-xs text-[var(--muted)]">
                  {a.term}
                </span>
              ))}
            </div>
          </div>
        )}

        {/* Micronutrients */}
        {filledMicros.length > 0 && (
          <div>
            <p className="mb-2 text-xs font-bold uppercase tracking-wider text-[var(--muted)]">
              Micronutrientes (por {selectedGrams}g)
            </p>
            <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-3">
              {filledMicros.map((m) => {
                const rawVal = Number(micros[m.key] || 0);
                const scaled = (rawVal * selectedGrams) / 100;
                return (
                  <div
                    key={m.key}
                    className="flex items-center justify-between rounded-xl border border-[color-mix(in_oklab,var(--ink)_6%,transparent)] bg-white px-3 py-2 text-xs"
                  >
                    <span className="text-[var(--muted)]">{m.label}</span>
                    <span className="font-semibold text-[var(--ink)]">
                      {scaled < 10 ? scaled.toFixed(1) : Math.round(scaled)} {m.unit}
                    </span>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* Substitution Group Preview */}
        {subs.length > 0 && (
          <div>
            <p className="mb-2 flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-[var(--muted)]">
              <ArrowLeftRight className="h-3.5 w-3.5 text-[var(--brand)]" />
              Equivalentes sugeridos (base 100g)
            </p>
            <div className="divide-y divide-[color-mix(in_oklab,var(--ink)_6%,transparent)] rounded-2xl border border-[color-mix(in_oklab,var(--ink)_8%,transparent)] bg-white">
              {subs.slice(0, 5).map((s) => (
                <div key={s.foodId} className="flex items-center justify-between gap-2 px-3.5 py-2.5 text-xs">
                  <span className="font-medium text-[var(--ink)]">{s.foodName}</span>
                  <span className="shrink-0 text-[var(--muted)]">
                    {s.measure ? `${s.measure.quantity}× ${s.measure.label}` : `${Math.round(s.grams)}g`}
                  </span>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    </ResponsiveDialog>
  );
}
