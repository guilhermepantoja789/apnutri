"use client";

import { useState } from "react";
import {
  ArrowDown,
  ArrowUp,
  Copy,
  FlaskConical,
  Pill,
  Plus,
  ShoppingBag,
  Trash2,
} from "lucide-react";
import {
  PHARMACEUTICAL_FORM_OPTIONS,
  PRESCRIPTION_ITEM_TYPES,
  PRESCRIPTION_ITEM_TYPE_MAP,
  PRESCRIPTION_ROUTE_OPTIONS,
  PRESCRIPTION_TIMING_OPTIONS,
  type PrescriptionItemData,
  type PrescriptionItemTypeKey,
} from "@/lib/prescriptions-shared";

export interface VitrineQuickPickItem {
  id: string;
  title: string;
  brand: string | null;
  category: string;
  dosageNote: string | null;
  timingLabel: string | null;
  cautionNote: string | null;
}

export function createEmptyPrescriptionItem(
  type: PrescriptionItemTypeKey = "SUPPLEMENT",
): PrescriptionItemData {
  if (type === "COMPOUNDED") {
    return {
      type: "COMPOUNDED",
      name: "",
      composition: {
        actives: [{ substance: "", dose: "" }],
        pharmaceuticalForm: "Cápsulas vegetais",
        excipient: "Excipiente livre de glúten e lactose q.s.p. 1 dose",
      },
      dose: "1 dose",
      posology: "",
      timingLabel: "Café da manhã",
      route: "Oral",
      quantityLabel: "Manipular 60 doses",
      duration: "60 dias",
      suggestedBrand: null,
      recommendationItemId: null,
      notes: null,
    };
  }
  return {
    type,
    name: "",
    composition: null,
    dose: "",
    posology: "",
    timingLabel: "Café da manhã",
    route: "Oral",
    quantityLabel: "",
    duration: "30 dias",
    suggestedBrand: "",
    recommendationItemId: null,
    notes: "",
  };
}

export function PrescriptionItemEditor({
  items,
  onChange,
  vitrineItems = [],
}: {
  items: PrescriptionItemData[];
  onChange: (next: PrescriptionItemData[]) => void;
  vitrineItems?: VitrineQuickPickItem[];
}) {
  const [vitrineQuery, setVitrineQuery] = useState("");
  const [showVitrinePicker, setShowVitrinePicker] = useState(false);

  const filteredVitrine = vitrineItems.filter((v) => {
    const q = vitrineQuery.trim().toLowerCase();
    if (!q) return true;
    return (
      v.title.toLowerCase().includes(q) ||
      (v.brand || "").toLowerCase().includes(q)
    );
  });

  function updateItem(index: number, patch: Partial<PrescriptionItemData>) {
    const next = items.map((item, idx) => {
      if (idx !== index) return item;
      const merged: PrescriptionItemData = { ...item, ...patch };
      if (merged.type === "COMPOUNDED" && (!merged.composition || merged.composition.actives.length === 0)) {
        merged.composition = {
          actives: [{ substance: "", dose: "" }],
          pharmaceuticalForm: merged.composition?.pharmaceuticalForm || "Cápsulas vegetais",
          excipient: merged.composition?.excipient || "Excipiente livre de glúten e lactose q.s.p. 1 dose",
        };
      }
      if (merged.type !== "COMPOUNDED") {
        merged.composition = null;
      }
      return merged;
    });
    onChange(next);
  }

  function updateActive(
    itemIdx: number,
    activeIdx: number,
    field: "substance" | "dose",
    value: string,
  ) {
    const item = items[itemIdx];
    const currentComp = item.composition || {
      actives: [{ substance: "", dose: "" }],
      pharmaceuticalForm: "Cápsulas vegetais",
      excipient: "",
    };
    const actives = currentComp.actives.map((act, idx) =>
      idx === activeIdx ? { ...act, [field]: value } : act,
    );
    updateItem(itemIdx, { composition: { ...currentComp, actives } });
  }

  function addActive(itemIdx: number) {
    const item = items[itemIdx];
    const currentComp = item.composition || {
      actives: [],
      pharmaceuticalForm: "Cápsulas vegetais",
      excipient: "",
    };
    updateItem(itemIdx, {
      composition: {
        ...currentComp,
        actives: [...currentComp.actives, { substance: "", dose: "" }],
      },
    });
  }

  function removeActive(itemIdx: number, activeIdx: number) {
    const item = items[itemIdx];
    if (!item.composition) return;
    const actives = item.composition.actives.filter((_, idx) => idx !== activeIdx);
    updateItem(itemIdx, {
      composition: {
        ...item.composition,
        actives: actives.length > 0 ? actives : [{ substance: "", dose: "" }],
      },
    });
  }

  function addNewItem(type: PrescriptionItemTypeKey) {
    onChange([...items, createEmptyPrescriptionItem(type)]);
  }

  function addFromVitrine(v: VitrineQuickPickItem) {
    const mappedType: PrescriptionItemTypeKey =
      v.category === "PHYTOTHERAPIC"
        ? "PHYTOTHERAPIC"
        : v.category === "SUPPLEMENT"
          ? "SUPPLEMENT"
          : "OTHER";
    onChange([
      ...items,
      {
        type: mappedType,
        name: v.title,
        composition: null,
        dose: "",
        posology: v.dosageNote || "Utilizar conforme orientação nutricional.",
        timingLabel: v.timingLabel || "Café da manhã",
        route: "Oral",
        quantityLabel: "1 unidade",
        duration: "30 dias",
        suggestedBrand: v.brand || "",
        recommendationItemId: v.id,
        notes: v.cautionNote || "",
      },
    ]);
    setShowVitrinePicker(false);
    setVitrineQuery("");
  }

  function moveItem(index: number, delta: -1 | 1) {
    const target = index + delta;
    if (target < 0 || target >= items.length) return;
    const next = [...items];
    const [moved] = next.splice(index, 1);
    next.splice(target, 0, moved);
    onChange(next);
  }

  function duplicateItem(index: number) {
    const src = items[index];
    const copy: PrescriptionItemData = {
      ...src,
      id: undefined,
      composition: src.composition
        ? {
            ...src.composition,
            actives: src.composition.actives.map((a) => ({ ...a })),
          }
        : null,
    };
    const next = [...items];
    next.splice(index + 1, 0, copy);
    onChange(next);
  }

  function removeItem(index: number) {
    onChange(items.filter((_, idx) => idx !== index));
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-xs font-semibold uppercase tracking-wider text-[var(--muted)]">
          Itens prescritos ({items.length})
        </p>
        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={() => addNewItem("SUPPLEMENT")}
            className="btn btn-outline btn-sm !text-xs"
          >
            <Pill className="h-3.5 w-3.5 text-emerald-700" />
            + Suplemento
          </button>
          <button
            type="button"
            onClick={() => addNewItem("COMPOUNDED")}
            className="btn btn-outline btn-sm !text-xs"
          >
            <FlaskConical className="h-3.5 w-3.5 text-violet-700" />
            + Fórmula Manipulada
          </button>
          <button
            type="button"
            onClick={() => addNewItem("PHYTOTHERAPIC")}
            className="btn btn-outline btn-sm !text-xs"
          >
            <Plus className="h-3.5 w-3.5 text-amber-700" />
            + Fitoterápico
          </button>
          {vitrineItems.length > 0 && (
            <button
              type="button"
              onClick={() => setShowVitrinePicker((v) => !v)}
              className="btn btn-ghost btn-sm !text-xs"
            >
              <ShoppingBag className="h-3.5 w-3.5" />
              Importar da Vitrine
            </button>
          )}
        </div>
      </div>

      {showVitrinePicker && vitrineItems.length > 0 && (
        <div className="rounded-2xl border border-[color-mix(in_oklab,var(--brand)_25%,transparent)] bg-[var(--paper)]/70 p-3.5 space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <p className="text-xs font-semibold text-[var(--ink)]">
              Selecionar suplemento/produto da Vitrine
            </p>
            <input
              type="search"
              value={vitrineQuery}
              onChange={(e) => setVitrineQuery(e.target.value)}
              placeholder="Filtrar por nome ou marca…"
              className="input !h-8 !py-1 max-w-xs text-xs"
            />
          </div>
          {filteredVitrine.length === 0 ? (
            <p className="text-xs text-[var(--muted)]">Nenhum item encontrado na Vitrine.</p>
          ) : (
            <div className="grid max-h-48 gap-2 overflow-y-auto sm:grid-cols-2">
              {filteredVitrine.map((v) => (
                <button
                  key={v.id}
                  type="button"
                  onClick={() => addFromVitrine(v)}
                  className="flex flex-col items-start rounded-xl border border-[color-mix(in_oklab,var(--ink)_10%,transparent)] bg-white p-2.5 text-left transition hover:border-[var(--brand)]"
                >
                  <span className="text-xs font-semibold text-[var(--ink)]">{v.title}</span>
                  <span className="text-[11px] text-[var(--muted)]">
                    {v.brand ? `${v.brand} · ` : ""}
                    {v.timingLabel || v.dosageNote || "Clique para adicionar"}
                  </span>
                </button>
              ))}
            </div>
          )}
        </div>
      )}

      {items.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-[color-mix(in_oklab,var(--ink)_15%,transparent)] p-6 text-center text-xs text-[var(--muted)]">
          Nenhum item adicionado ainda. Use os botões acima ou aplique um template da biblioteca.
        </div>
      ) : (
        <div className="space-y-3">
          {items.map((item, idx) => {
            const typeMeta = PRESCRIPTION_ITEM_TYPE_MAP[item.type];
            const isCompounded = item.type === "COMPOUNDED";
            return (
              <div
                key={idx}
                className={`rounded-2xl border p-4 space-y-3 ${
                  isCompounded
                    ? "border-violet-200 bg-violet-50/20"
                    : "border-[color-mix(in_oklab,var(--ink)_10%,transparent)] bg-white"
                }`}
              >
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[color-mix(in_oklab,var(--ink)_7%,transparent)] pb-2.5">
                  <div className="flex items-center gap-2">
                    <span className="flex h-6 w-6 items-center justify-center rounded-full bg-[var(--brand)] text-[11px] font-bold text-white">
                      {idx + 1}
                    </span>
                    <select
                      value={item.type}
                      onChange={(e) =>
                        updateItem(idx, { type: e.target.value as PrescriptionItemTypeKey })
                      }
                      className={`rounded-full border px-2.5 py-0.5 text-xs font-semibold ${typeMeta.badgeClass}`}
                      aria-label="Tipo do item"
                    >
                      {PRESCRIPTION_ITEM_TYPES.map((t) => (
                        <option key={t.value} value={t.value}>
                          {t.label}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      disabled={idx === 0}
                      onClick={() => moveItem(idx, -1)}
                      className="btn-icon h-7 w-7 text-[var(--muted)] hover:bg-[var(--paper)] disabled:opacity-35"
                      title="Mover para cima"
                    >
                      <ArrowUp className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      disabled={idx === items.length - 1}
                      onClick={() => moveItem(idx, 1)}
                      className="btn-icon h-7 w-7 text-[var(--muted)] hover:bg-[var(--paper)] disabled:opacity-35"
                      title="Mover para baixo"
                    >
                      <ArrowDown className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => duplicateItem(idx)}
                      className="btn-icon h-7 w-7 text-[var(--muted)] hover:bg-[var(--paper)]"
                      title="Duplicar item"
                    >
                      <Copy className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => removeItem(idx)}
                      className="btn-icon h-7 w-7 text-rose-600 hover:bg-rose-50"
                      title="Remover item"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>

                <div className="grid gap-3 sm:grid-cols-2">
                  <label className="block space-y-1 sm:col-span-2">
                    <span className="text-xs font-semibold text-[var(--ink)]">
                      {isCompounded ? "Nome / Título da Fórmula *" : "Nome do Suplemento / Produto *"}
                    </span>
                    <input
                      type="text"
                      required
                      value={item.name}
                      onChange={(e) => updateItem(idx, { name: e.target.value })}
                      placeholder={
                        isCompounded
                          ? "Ex.: Fórmula Noturna Relaxamento & Sono"
                          : "Ex.: Creatina Monohidratada 100% Pura"
                      }
                      className="input text-sm"
                    />
                  </label>

                  {isCompounded && (
                    <div className="sm:col-span-2 rounded-xl border border-violet-200/80 bg-white p-3 space-y-2.5">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-semibold text-violet-900">
                          Ativos da Fórmula (por dose / cápsula / sachê) *
                        </span>
                        <button
                          type="button"
                          onClick={() => addActive(idx)}
                          className="text-xs font-semibold text-violet-700 hover:underline"
                        >
                          + Adicionar ativo
                        </button>
                      </div>

                      <div className="space-y-2">
                        {(item.composition?.actives || []).map((act, actIdx) => (
                          <div key={actIdx} className="grid grid-cols-[1fr_140px_32px] gap-2 items-center">
                            <input
                              type="text"
                              required
                              value={act.substance}
                              onChange={(e) =>
                                updateActive(idx, actIdx, "substance", e.target.value)
                              }
                              placeholder="Substância / ativo (ex.: Magnésio Bisglicinato)"
                              className="input !h-9 text-xs"
                            />
                            <input
                              type="text"
                              required
                              value={act.dose}
                              onChange={(e) => updateActive(idx, actIdx, "dose", e.target.value)}
                              placeholder="Dose (ex.: 200 mg)"
                              className="input !h-9 text-xs"
                            />
                            <button
                              type="button"
                              onClick={() => removeActive(idx, actIdx)}
                              className="btn-icon h-8 w-8 text-rose-600 hover:bg-rose-50"
                              title="Remover ativo"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        ))}
                      </div>

                      <div className="grid gap-2.5 pt-1 sm:grid-cols-2">
                        <label className="block space-y-1">
                          <span className="text-[11px] font-semibold text-[var(--muted)]">
                            Forma farmacêutica
                          </span>
                          <input
                            type="text"
                            list={`pharma-forms-${idx}`}
                            value={item.composition?.pharmaceuticalForm || ""}
                            onChange={(e) =>
                              updateItem(idx, {
                                composition: {
                                  actives: item.composition?.actives || [{ substance: "", dose: "" }],
                                  pharmaceuticalForm: e.target.value,
                                  excipient: item.composition?.excipient || "",
                                },
                              })
                            }
                            placeholder="Ex.: Cápsulas vegetais, Sachês…"
                            className="input !h-9 text-xs"
                          />
                          <datalist id={`pharma-forms-${idx}`}>
                            {PHARMACEUTICAL_FORM_OPTIONS.map((opt) => (
                              <option key={opt} value={opt} />
                            ))}
                          </datalist>
                        </label>

                        <label className="block space-y-1">
                          <span className="text-[11px] font-semibold text-[var(--muted)]">
                            Excipiente / Veículo q.s.p.
                          </span>
                          <input
                            type="text"
                            value={item.composition?.excipient || ""}
                            onChange={(e) =>
                              updateItem(idx, {
                                composition: {
                                  actives: item.composition?.actives || [{ substance: "", dose: "" }],
                                  pharmaceuticalForm: item.composition?.pharmaceuticalForm || "",
                                  excipient: e.target.value,
                                },
                              })
                            }
                            placeholder="Ex.: Excipiente livre de glúten q.s.p. 1 cápsula"
                            className="input !h-9 text-xs"
                          />
                        </label>
                      </div>
                    </div>
                  )}

                  <label className="block space-y-1">
                    <span className="text-xs font-semibold text-[var(--ink)]">
                      {isCompounded ? "Dose usual" : "Dose / Concentração"}
                    </span>
                    <input
                      type="text"
                      value={item.dose || ""}
                      onChange={(e) => updateItem(idx, { dose: e.target.value })}
                      placeholder={isCompounded ? "Ex.: 1 dose (2 cápsulas)" : "Ex.: 5 g ou 2.000 UI"}
                      className="input !h-9 text-xs"
                    />
                  </label>

                  <label className="block space-y-1">
                    <span className="text-xs font-semibold text-[var(--ink)]">
                      {isCompounded ? "Quantidade a manipular" : "Quantidade / Embalagem"}
                    </span>
                    <input
                      type="text"
                      value={item.quantityLabel || ""}
                      onChange={(e) => updateItem(idx, { quantityLabel: e.target.value })}
                      placeholder={
                        isCompounded ? "Ex.: Manipular 60 doses" : "Ex.: 1 pote 300 g / 1 frasco"
                      }
                      className="input !h-9 text-xs"
                    />
                  </label>

                  <label className="block space-y-1 sm:col-span-2">
                    <span className="text-xs font-semibold text-[var(--ink)]">
                      Posologia / Modo de uso *
                    </span>
                    <textarea
                      rows={2}
                      required
                      value={item.posology}
                      onChange={(e) => updateItem(idx, { posology: e.target.value })}
                      placeholder="Ex.: Tomar 1 dose ao dia após o café da manhã com 1 copo de água."
                      className="input text-xs"
                    />
                  </label>

                  <div className="grid gap-2.5 sm:col-span-2 sm:grid-cols-3">
                    <label className="block space-y-1">
                      <span className="text-xs font-semibold text-[var(--ink)]">Horário / Momento</span>
                      <select
                        value={item.timingLabel || ""}
                        onChange={(e) => updateItem(idx, { timingLabel: e.target.value })}
                        className="input !h-9 text-xs"
                      >
                        <option value="">Selecionar…</option>
                        {PRESCRIPTION_TIMING_OPTIONS.map((t) => (
                          <option key={t} value={t}>
                            {t}
                          </option>
                        ))}
                      </select>
                    </label>

                    <label className="block space-y-1">
                      <span className="text-xs font-semibold text-[var(--ink)]">Via</span>
                      <select
                        value={item.route || "Oral"}
                        onChange={(e) => updateItem(idx, { route: e.target.value })}
                        className="input !h-9 text-xs"
                      >
                        {PRESCRIPTION_ROUTE_OPTIONS.map((r) => (
                          <option key={r} value={r}>
                            {r}
                          </option>
                        ))}
                      </select>
                    </label>

                    <label className="block space-y-1">
                      <span className="text-xs font-semibold text-[var(--ink)]">Duração</span>
                      <input
                        type="text"
                        value={item.duration || ""}
                        onChange={(e) => updateItem(idx, { duration: e.target.value })}
                        placeholder="Ex.: 60 dias / Uso contínuo"
                        className="input !h-9 text-xs"
                      />
                    </label>
                  </div>

                  {!isCompounded && (
                    <label className="block space-y-1">
                      <span className="text-xs font-semibold text-[var(--ink)]">
                        Marca / Referência sugerida (opcional)
                      </span>
                      <input
                        type="text"
                        value={item.suggestedBrand || ""}
                        onChange={(e) => updateItem(idx, { suggestedBrand: e.target.value })}
                        placeholder="Ex.: Selo Creapure / IFOS"
                        className="input !h-9 text-xs"
                      />
                    </label>
                  )}

                  <label className={`block space-y-1 ${isCompounded ? "sm:col-span-2" : ""}`}>
                    <span className="text-xs font-semibold text-[var(--ink)]">
                      Observações clínicas (opcional)
                    </span>
                    <input
                      type="text"
                      value={item.notes || ""}
                      onChange={(e) => updateItem(idx, { notes: e.target.value })}
                      placeholder="Ex.: Separar 2h de suplementos de ferro"
                      className="input !h-9 text-xs"
                    />
                  </label>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
