"use client";

import { useEffect, useState } from "react";
import { Search, Plus, Barcode, Apple, CheckCircle2, AlertCircle } from "lucide-react";

interface FoodRow {
  id: string;
  name: string;
  source: string;
  category: string;
  energyKcal: number;
  proteinG: number;
  carbsG: number;
  fatG: number;
  fiberG: number;
  measures: Array<{ id: string; label: string; grams: number }>;
}

export function FoodCatalogClient({ groups }: { groups: Array<{ id: string; name: string }> }) {
  const [q, setQ] = useState("");
  const [source, setSource] = useState("");
  const [items, setItems] = useState<FoodRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [ean, setEan] = useState("");
  const [status, setStatus] = useState<{ ok: boolean; text: string } | null>(null);

  const [name, setName] = useState("");
  const [kcal, setKcal] = useState("150");
  const [prot, setProt] = useState("10");
  const [carb, setCarb] = useState("20");
  const [fat, setFat] = useState("4");
  const [fiber, setFiber] = useState("2");
  const [groupId, setGroupId] = useState(groups[0]?.id || "");
  const [measureLabel, setMeasureLabel] = useState("Unidade / Porção");
  const [measureGrams, setMeasureGrams] = useState("100");

  async function load(query = q, src = source) {
    setLoading(true);
    try {
      const params = new URLSearchParams({ q: query, limit: "25" });
      if (src) params.set("source", src);
      const res = await fetch(`/api/foods/search?${params.toString()}`);
      if (res.ok) {
        const data = await res.json();
        setItems(data.items || []);
      }
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    const t = setTimeout(() => load(q, source), 180);
    return () => clearTimeout(t);
  }, [q, source]);

  async function lookupEan(e: React.FormEvent) {
    e.preventDefault();
    if (!ean.trim()) return;
    setStatus({ ok: true, text: "Consultando Open Food Facts…" });
    const res = await fetch(`/api/foods/barcode/${encodeURIComponent(ean.trim())}`);
    const data = await res.json();
    if (!res.ok) setStatus({ ok: false, text: data.error || "Código de barras não encontrado." });
    else {
      setStatus({ ok: true, text: `Importado para o cache local: ${data.food.name}` });
      setEan("");
      load();
    }
  }

  async function createCustom(e: React.FormEvent) {
    e.preventDefault();
    setStatus({ ok: true, text: "Salvando alimento próprio…" });
    const res = await fetch("/api/foods", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        name,
        substitutionGroupId: groupId || null,
        energyKcal: Number(kcal),
        proteinG: Number(prot),
        carbsG: Number(carb),
        fatG: Number(fat),
        fiberG: Number(fiber),
        measures: [{ label: measureLabel, grams: Number(measureGrams) || 100, isDefault: true }],
      }),
    });
    if (res.ok) {
      setName("");
      setStatus({ ok: true, text: "Alimento/receita próprio cadastrado com sucesso!" });
      load();
    } else {
      setStatus({ ok: false, text: "Erro ao cadastrar alimento." });
    }
  }

  return (
    <div className="space-y-6">
      {status && (
        <div
          className={`flex items-center gap-2 rounded-2xl border px-4 py-3 text-xs font-medium ${
            status.ok
              ? "border-emerald-200 bg-emerald-50 text-emerald-900"
              : "border-rose-200 bg-rose-50 text-rose-900"
          }`}
        >
          {status.ok ? <CheckCircle2 className="h-4 w-4 text-emerald-600" /> : <AlertCircle className="h-4 w-4 text-rose-600" />}
          {status.text}
        </div>
      )}

      <div className="grid gap-6 lg:grid-cols-2">
        <form onSubmit={createCustom} className="card grid gap-3 p-5 md:grid-cols-3">
          <div className="md:col-span-3">
            <h2 className="font-heading text-xl">Cadastrar alimento ou receita própria</h2>
            <p className="text-xs text-[var(--muted)]">Valores nutricionais por 100g.</p>
          </div>
          <input className="input md:col-span-2" required placeholder="Nome do alimento/receita" value={name} onChange={(e) => setName(e.target.value)} />
          <select className="input" value={groupId} onChange={(e) => setGroupId(e.target.value)}>
            <option value="">Sem grupo</option>
            {groups.map((g) => (
              <option key={g.id} value={g.id}>
                {g.name}
              </option>
            ))}
          </select>
          <input className="input" type="number" step="0.1" placeholder="Kcal/100g" value={kcal} onChange={(e) => setKcal(e.target.value)} />
          <input className="input" type="number" step="0.1" placeholder="Proteína (g)" value={prot} onChange={(e) => setProt(e.target.value)} />
          <input className="input" type="number" step="0.1" placeholder="Carbo (g)" value={carb} onChange={(e) => setCarb(e.target.value)} />
          <input className="input" type="number" step="0.1" placeholder="Gordura (g)" value={fat} onChange={(e) => setFat(e.target.value)} />
          <input className="input" type="number" step="0.1" placeholder="Fibras (g)" value={fiber} onChange={(e) => setFiber(e.target.value)} />
          <input className="input" placeholder="Medida caseira" value={measureLabel} onChange={(e) => setMeasureLabel(e.target.value)} />
          <input className="input" type="number" placeholder="Gramas da medida" value={measureGrams} onChange={(e) => setMeasureGrams(e.target.value)} />
          <button type="submit" className="btn btn-primary btn-sm md:col-span-2">
            <Plus className="h-4 w-4" />
            Cadastrar alimento
          </button>
        </form>

        <form onSubmit={lookupEan} className="card flex flex-col justify-between gap-3 p-5">
          <div>
            <h2 className="font-heading text-xl">Importar industrializado por EAN</h2>
            <p className="mt-1 text-xs text-[var(--muted)]">
              Consulta a API aberta do Open Food Facts e salva localmente no Postgres para uso instantâneo nos planos e
              no diário alimentar.
            </p>
            <input className="input mt-3" placeholder="Ex.: 7891000100103" value={ean} onChange={(e) => setEan(e.target.value)} />
          </div>
          <button type="submit" className="btn btn-primary btn-sm">
            <Barcode className="h-4 w-4" />
            Buscar e importar EAN
          </button>
        </form>
      </div>

      <div className="card space-y-4 p-5">
        <div className="flex flex-wrap gap-2">
          <div className="relative flex-1 min-w-[220px]">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--muted)]" />
            <input
              className="input !pl-9"
              placeholder="Pesquisar alimento (busca trigram + sinônimos, ex.: aipim, feijao, tapioca…)"
              value={q}
              onChange={(e) => setQ(e.target.value)}
            />
          </div>
          <select className="input !w-44" value={source} onChange={(e) => setSource(e.target.value)}>
            <option value="">Todas as fontes</option>
            <option value="TACO">TACO</option>
            <option value="IBGE">IBGE / Clínicos</option>
            <option value="CUSTOM">Próprios</option>
            <option value="OFF">Open Food Facts</option>
            <option value="USDA">USDA</option>
          </select>
        </div>

        {loading ? (
          <p className="py-6 text-center text-xs text-[var(--muted)]">Carregando catálogo nutricional…</p>
        ) : items.length === 0 ? (
          <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-[color-mix(in_oklab,var(--ink)_15%,transparent)] bg-[var(--paper)]/50 px-6 py-10 text-center">
            <Apple className="h-7 w-7 text-[var(--brand)]" />
            <p className="font-heading mt-2 text-lg">Nenhum alimento encontrado</p>
            <p className="mt-1 max-w-md text-xs text-[var(--muted)]">
              {q || source
                ? "Tente outro termo de busca ou remova o filtro de fonte."
                : "A base nutricional ainda está vazia. Rode `npm run db:import-foods` ou cadastre um alimento próprio acima."}
            </p>
          </div>
        ) : (
          <div className="divide-y divide-[color-mix(in_oklab,var(--ink)_7%,transparent)] text-sm">
            {items.map((f) => (
              <div key={f.id} className="flex flex-wrap items-center justify-between gap-2 py-3">
                <div>
                  <p className="font-medium">
                    {f.name}{" "}
                    <span className="ml-1 rounded-full bg-[var(--paper)] px-2 py-0.5 text-[10px] font-semibold">
                      {f.source}
                    </span>
                  </p>
                  <p className="text-xs text-[var(--muted)]">
                    {f.category}
                    {f.measures.length > 0
                      ? ` · Medidas: ${f.measures.slice(0, 3).map((m) => `${m.label} (${m.grams}g)`).join(", ")}`
                      : ""}
                  </p>
                </div>
                <div className="text-xs text-[var(--muted)]">
                  {Math.round(f.energyKcal)} kcal · P {f.proteinG}g · C {f.carbsG}g · G {f.fatG}g · F {f.fiberG}g
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
