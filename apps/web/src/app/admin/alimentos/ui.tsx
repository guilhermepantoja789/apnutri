"use client";

import { useEffect, useState } from "react";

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
  const [ean, setEan] = useState("");
  const [status, setStatus] = useState("");

  // Custom food form state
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
    const params = new URLSearchParams({ q: query, limit: "25" });
    if (src) params.set("source", src);
    const res = await fetch(`/api/foods/search?${params.toString()}`);
    if (res.ok) {
      const data = await res.json();
      setItems(data.items || []);
    }
  }

  useEffect(() => {
    const t = setTimeout(() => load(q, source), 180);
    return () => clearTimeout(t);
  }, [q, source]);

  async function lookupEan(e: React.FormEvent) {
    e.preventDefault();
    if (!ean.trim()) return;
    setStatus("Consultando Open Food Facts…");
    const res = await fetch(`/api/foods/barcode/${encodeURIComponent(ean.trim())}`);
    const data = await res.json();
    if (!res.ok) setStatus(data.error || "Não encontrado.");
    else {
      setStatus(`Importado para o cache local: ${data.food.name}`);
      setEan("");
      load();
    }
  }

  async function createCustom(e: React.FormEvent) {
    e.preventDefault();
    setStatus("Salvando alimento próprio…");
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
      setStatus("Alimento/receita próprio cadastrado!");
      load();
    } else {
      setStatus("Erro ao cadastrar alimento.");
    }
  }

  return (
    <div className="space-y-6">
      {status && <div className="card bg-emerald-50 p-3 text-sm text-emerald-900">{status}</div>}

      <div className="grid gap-6 lg:grid-cols-2">
        <form onSubmit={createCustom} className="card grid gap-3 p-5 md:grid-cols-3">
          <h2 className="font-heading text-xl md:col-span-3">Cadastrar alimento ou receita própria</h2>
          <input className="input md:col-span-2" required placeholder="Nome (por 100g)" value={name} onChange={(e) => setName(e.target.value)} />
          <select className="input" value={groupId} onChange={(e) => setGroupId(e.target.value)}>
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
          <button className="btn btn-primary md:col-span-2">Cadastrar alimento</button>
        </form>

        <form onSubmit={lookupEan} className="card flex flex-col justify-between gap-3 p-5">
          <div>
            <h2 className="font-heading text-xl">Importar industrializado por código de barras (EAN)</h2>
            <p className="mt-1 text-xs text-[var(--muted)]">
              Consulta a API aberta do Open Food Facts e salva localmente no Postgres para uso instantâneo nos planos e no diário.
            </p>
            <input className="input mt-3" placeholder="Ex.: 7891000100103" value={ean} onChange={(e) => setEan(e.target.value)} />
          </div>
          <button className="btn btn-primary">Buscar e importar EAN</button>
        </form>
      </div>

      <div className="card p-5 space-y-4">
        <div className="flex flex-wrap gap-2">
          <input
            className="input flex-1"
            placeholder="Pesquisar alimento (busca trigram + sinônimos, ex.: aipim, feijao, tapioca…)"
            value={q}
            onChange={(e) => setQ(e.target.value)}
          />
          <select className="input !w-40" value={source} onChange={(e) => setSource(e.target.value)}>
            <option value="">Todas as fontes</option>
            <option value="TACO">TACO</option>
            <option value="IBGE">IBGE / Clínicos</option>
            <option value="CUSTOM">Próprios</option>
            <option value="OFF">Open Food Facts</option>
            <option value="USDA">USDA</option>
          </select>
        </div>

        <div className="divide-y text-sm">
          {items.map((f) => (
            <div key={f.id} className="flex flex-wrap items-center justify-between gap-2 py-3">
              <div>
                <p className="font-medium">
                  {f.name}{" "}
                  <span className="ml-1 rounded-full bg-[var(--paper)] px-2 py-0.5 text-[10px] font-semibold">{f.source}</span>
                </p>
                <p className="text-xs text-[var(--muted)]">
                  {f.category}
                  {f.measures.length > 0 ? ` · Medidas: ${f.measures.slice(0, 3).map((m) => `${m.label} (${m.grams}g)`).join(", ")}` : ""}
                </p>
              </div>
              <div className="text-xs text-[var(--muted)]">
                {Math.round(f.energyKcal)} kcal · P {f.proteinG}g · C {f.carbsG}g · G {f.fatG}g · F {f.fiberG}g
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
