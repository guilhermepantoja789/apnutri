"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import {
  BookOpen,
  CheckCircle2,
  Copy,
  FlaskConical,
  PauseCircle,
  Pencil,
  Plus,
  Search,
  Trash2,
  X,
} from "lucide-react";
import { EmptyState, PageHeader } from "@/components/admin/ui";
import { ResponsiveDialog } from "@/components/ui/responsive-dialog";
import {
  PRESCRIPTION_CLINICAL_GOALS,
  PRESCRIPTION_ITEM_TYPE_MAP,
  cloneTemplateItemsForPrescription,
  formatCompoundedFormulaLines,
  type PrescriptionItemData,
} from "@/lib/prescriptions-shared";
import {
  PrescriptionItemEditor,
  createEmptyPrescriptionItem,
  type VitrineQuickPickItem,
} from "@/components/admin/prescription-item-editor";

export interface LibraryTemplateRow {
  id: string;
  slug: string;
  title: string;
  clinicalGoal: string;
  description: string | null;
  generalNotes: string | null;
  items: PrescriptionItemData[];
  active: boolean;
  isSystem: boolean;
  updatedAtLabel: string;
}

export function FormulaLibraryClient({
  initialTemplates,
  vitrineItems,
}: {
  initialTemplates: LibraryTemplateRow[];
  vitrineItems: VitrineQuickPickItem[];
}) {
  const router = useRouter();
  const [templates, setTemplates] = useState<LibraryTemplateRow[]>(initialTemplates);
  const [search, setSearch] = useState("");
  const [goalFilter, setGoalFilter] = useState("");
  const [statusFilter, setStatusFilter] = useState<"all" | "active" | "inactive">("all");
  const [feedback, setFeedback] = useState<{ tone: "ok" | "err"; text: string } | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  // Dialog editor state
  const [editorOpen, setEditorOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [title, setTitle] = useState("");
  const [clinicalGoal, setClinicalGoal] = useState<string>(PRESCRIPTION_CLINICAL_GOALS[0]);
  const [description, setDescription] = useState("");
  const [generalNotes, setGeneralNotes] = useState("");
  const [active, setActive] = useState(true);
  const [items, setItems] = useState<PrescriptionItemData[]>([
    createEmptyPrescriptionItem("COMPOUNDED"),
  ]);

  const [deleteTarget, setDeleteTarget] = useState<LibraryTemplateRow | null>(null);

  const uniqueGoals = Array.from(
    new Set([...PRESCRIPTION_CLINICAL_GOALS, ...templates.map((t) => t.clinicalGoal)]),
  );

  const filtered = templates.filter((tpl) => {
    if (statusFilter === "active" && !tpl.active) return false;
    if (statusFilter === "inactive" && tpl.active) return false;
    if (goalFilter && tpl.clinicalGoal !== goalFilter) return false;
    const q = search.trim().toLowerCase();
    if (!q) return true;
    return (
      tpl.title.toLowerCase().includes(q) ||
      tpl.clinicalGoal.toLowerCase().includes(q) ||
      (tpl.description || "").toLowerCase().includes(q) ||
      tpl.items.some(
        (it) =>
          it.name.toLowerCase().includes(q) ||
          (it.composition?.actives || []).some((a) => a.substance.toLowerCase().includes(q)),
      )
    );
  });

  function openNew() {
    setEditingId(null);
    setTitle("");
    setClinicalGoal(PRESCRIPTION_CLINICAL_GOALS[0]);
    setDescription("");
    setGeneralNotes("");
    setActive(true);
    setItems([createEmptyPrescriptionItem("COMPOUNDED")]);
    setEditorOpen(true);
  }

  function openEdit(tpl: LibraryTemplateRow) {
    setEditingId(tpl.id);
    setTitle(tpl.title);
    setClinicalGoal(tpl.clinicalGoal);
    setDescription(tpl.description || "");
    setGeneralNotes(tpl.generalNotes || "");
    setActive(tpl.active);
    setItems(cloneTemplateItemsForPrescription(tpl.items));
    setEditorOpen(true);
  }

  function openDuplicate(tpl: LibraryTemplateRow) {
    setEditingId(null);
    setTitle(`${tpl.title} (Cópia)`);
    setClinicalGoal(tpl.clinicalGoal);
    setDescription(tpl.description || "");
    setGeneralNotes(tpl.generalNotes || "");
    setActive(true);
    setItems(cloneTemplateItemsForPrescription(tpl.items));
    setEditorOpen(true);
  }

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    if (items.length === 0) {
      setFeedback({ tone: "err", text: "Adicione ao menos um item ao template." });
      return;
    }

    setSaving(true);
    try {
      const payload = {
        title: title.trim(),
        clinicalGoal: clinicalGoal.trim(),
        description: description.trim() || null,
        generalNotes: generalNotes.trim() || null,
        active,
        items: items.map((it, idx) => ({ ...it, sortOrder: idx })),
      };
      const url = editingId
        ? `/api/prescription-templates/${editingId}`
        : "/api/prescription-templates";
      const method = editingId ? "PATCH" : "POST";

      const res = await fetch(url, {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok || !json.template) {
        setFeedback({ tone: "err", text: json.error || "Erro ao salvar template." });
        return;
      }

      const saved: LibraryTemplateRow = {
        ...json.template,
        updatedAtLabel: new Date(json.template.updatedAt || Date.now()).toLocaleDateString("pt-BR"),
      };
      setTemplates((prev) =>
        editingId ? prev.map((t) => (t.id === saved.id ? saved : t)) : [saved, ...prev],
      );
      setEditorOpen(false);
      setFeedback({
        tone: "ok",
        text: editingId
          ? `Template "${saved.title}" atualizado.`
          : `Template "${saved.title}" adicionado à biblioteca.`,
      });
      router.refresh();
    } finally {
      setSaving(false);
    }
  }

  async function handleToggleActive(tpl: LibraryTemplateRow) {
    setBusyId(tpl.id);
    try {
      const res = await fetch(`/api/prescription-templates/${tpl.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ active: !tpl.active }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok || !json.template) {
        setFeedback({ tone: "err", text: json.error || "Erro ao atualizar status." });
        return;
      }
      setTemplates((prev) =>
        prev.map((t) =>
          t.id === tpl.id
            ? {
                ...json.template,
                updatedAtLabel: new Date(json.template.updatedAt || Date.now()).toLocaleDateString(
                  "pt-BR",
                ),
              }
            : t,
        ),
      );
      router.refresh();
    } finally {
      setBusyId(null);
    }
  }

  async function handleDelete() {
    if (!deleteTarget) return;
    setBusyId(deleteTarget.id);
    try {
      const res = await fetch(`/api/prescription-templates/${deleteTarget.id}`, {
        method: "DELETE",
      });
      if (!res.ok) {
        const json = await res.json().catch(() => ({}));
        setFeedback({ tone: "err", text: json.error || "Erro ao excluir template." });
        return;
      }
      const deletedTitle = deleteTarget.title;
      setTemplates((prev) => prev.filter((t) => t.id !== deleteTarget.id));
      setDeleteTarget(null);
      setFeedback({ tone: "ok", text: `Template "${deletedTitle}" removido da biblioteca.` });
      router.refresh();
    } finally {
      setBusyId(null);
    }
  }

  return (
    <div className="space-y-5">
      <PageHeader
        title="Biblioteca de Fórmulas & Receituário"
        description="Gerencie protocolos reutilizáveis de suplementos e fórmulas manipuladas (mini Vade Mecum). Todos os templates são editáveis e aplicados em 1 clique no prontuário do paciente."
        breadcrumbs={[{ label: "Painel", href: "/admin" }, { label: "Receituário & Fórmulas" }]}
        actions={
          <button type="button" onClick={openNew} className="btn btn-primary btn-sm">
            <Plus className="h-4 w-4" />
            Nova fórmula / protocolo
          </button>
        }
      />

      {feedback && (
        <div
          role="status"
          className={`flex items-center justify-between gap-2 rounded-2xl border px-4 py-2.5 text-xs font-medium ${
            feedback.tone === "err"
              ? "border-rose-200 bg-rose-50 text-rose-900"
              : "border-emerald-200 bg-emerald-50 text-emerald-900"
          }`}
        >
          <span>{feedback.text}</span>
          <button type="button" onClick={() => setFeedback(null)} aria-label="Fechar aviso">
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      {/* Filters */}
      <div className="card p-4 flex flex-wrap items-center gap-3">
        <div className="relative flex-1 min-w-[220px]">
          <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-[var(--muted)]" />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Buscar por protocolo, ativo ou suplemento…"
            className="input !pl-9 text-sm"
          />
        </div>
        <select
          value={goalFilter}
          onChange={(e) => setGoalFilter(e.target.value)}
          className="input w-auto text-sm"
          aria-label="Filtrar por objetivo clínico"
        >
          <option value="">Todos os objetivos clínicos</option>
          {uniqueGoals.map((g) => (
            <option key={g} value={g}>
              {g}
            </option>
          ))}
        </select>
        <div className="flex items-center gap-1">
          {(
            [
              ["all", "Todos"],
              ["active", "Ativos"],
              ["inactive", "Inativos"],
            ] as const
          ).map(([key, label]) => (
            <button
              key={key}
              type="button"
              onClick={() => setStatusFilter(key)}
              className={`rounded-full px-3 py-1.5 text-xs font-semibold transition ${
                statusFilter === key
                  ? "bg-[var(--brand)] text-white"
                  : "bg-[var(--paper)] text-[var(--muted)] hover:text-[var(--ink)]"
              }`}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      {/* Template Grid */}
      {filtered.length === 0 ? (
        <EmptyState
          icon={<BookOpen className="h-6 w-6" />}
          title="Nenhum template encontrado"
          description="Crie protocolos personalizados de suplementos e fórmulas magistrais para agilizar o atendimento clínico."
          hint="Clique em Nova fórmula / protocolo no topo para cadastrar."
        />
      ) : (
        <div className="grid gap-4 lg:grid-cols-2">
          {filtered.map((tpl) => {
            const isBusy = busyId === tpl.id;
            const compoundedCount = tpl.items.filter((i) => i.type === "COMPOUNDED").length;
            return (
              <article
                key={tpl.id}
                className={`card flex flex-col justify-between gap-4 p-5 ${
                  tpl.active ? "" : "opacity-75"
                }`}
              >
                <div className="space-y-3">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="rounded-full bg-[color-mix(in_oklab,var(--brand)_12%,transparent)] px-2.5 py-0.5 text-[11px] font-bold text-[var(--brand)]">
                          {tpl.clinicalGoal}
                        </span>
                        {tpl.isSystem && (
                          <span className="rounded-full bg-[var(--paper)] px-2 py-0.5 text-[10px] font-medium text-[var(--muted)]">
                            Base editável
                          </span>
                        )}
                        {!tpl.active && (
                          <span className="rounded-full bg-stone-100 px-2 py-0.5 text-[10px] font-semibold text-stone-600">
                            Inativo
                          </span>
                        )}
                      </div>
                      <h2 className="font-heading text-xl text-[var(--ink)]">{tpl.title}</h2>
                    </div>
                    <span className="text-[11px] text-[var(--muted)] shrink-0">
                      {tpl.items.length} item(ns)
                      {compoundedCount > 0 ? ` · ${compoundedCount} manipulado(s)` : ""}
                    </span>
                  </div>

                  {tpl.description && (
                    <p className="text-xs leading-relaxed text-[var(--muted)]">{tpl.description}</p>
                  )}

                  <div className="space-y-2">
                    {tpl.items.map((it, idx) => {
                      const meta = PRESCRIPTION_ITEM_TYPE_MAP[it.type];
                      const compounded =
                        it.type === "COMPOUNDED" ? formatCompoundedFormulaLines(it) : null;
                      return (
                        <div
                          key={idx}
                          className="rounded-xl border border-[color-mix(in_oklab,var(--ink)_8%,transparent)] bg-[var(--paper)]/45 px-3 py-2 text-xs space-y-1"
                        >
                          <div className="flex flex-wrap items-center justify-between gap-1.5">
                            <span className="font-semibold text-[var(--ink)] flex items-center gap-1.5">
                              {it.type === "COMPOUNDED" && (
                                <FlaskConical className="h-3.5 w-3.5 text-violet-700" />
                              )}
                              {it.name}
                            </span>
                            <span
                              className={`rounded-full border px-2 py-0.5 text-[10px] font-semibold ${meta.badgeClass}`}
                            >
                              {meta.shortLabel}
                            </span>
                          </div>
                          {compounded && compounded.activeLines.length > 0 && (
                            <p className="text-[11px] text-[var(--muted)]">
                              {compounded.activeLines.join(" · ")}
                            </p>
                          )}
                          <p className="text-[11px] text-[var(--ink)]/85">{it.posology}</p>
                        </div>
                      );
                    })}
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-1.5 border-t border-[color-mix(in_oklab,var(--ink)_6%,transparent)] pt-3">
                  <button
                    type="button"
                    disabled={isBusy}
                    onClick={() => openEdit(tpl)}
                    className="btn btn-primary btn-sm !min-h-[32px] !px-3 !text-xs"
                  >
                    <Pencil className="h-3.5 w-3.5" />
                    Editar
                  </button>
                  <button
                    type="button"
                    disabled={isBusy}
                    onClick={() => openDuplicate(tpl)}
                    className="btn btn-outline btn-sm !min-h-[32px] !px-3 !text-xs"
                  >
                    <Copy className="h-3.5 w-3.5" />
                    Duplicar
                  </button>
                  <button
                    type="button"
                    disabled={isBusy}
                    onClick={() => handleToggleActive(tpl)}
                    className="btn btn-outline btn-sm !min-h-[32px] !px-3 !text-xs"
                  >
                    {tpl.active ? (
                      <>
                        <PauseCircle className="h-3.5 w-3.5" />
                        Desativar
                      </>
                    ) : (
                      <>
                        <CheckCircle2 className="h-3.5 w-3.5 text-emerald-700" />
                        Ativar
                      </>
                    )}
                  </button>
                  <button
                    type="button"
                    disabled={isBusy}
                    onClick={() => setDeleteTarget(tpl)}
                    className="btn btn-outline btn-sm !min-h-[32px] !px-3 !text-xs text-rose-700 hover:border-rose-200 hover:bg-rose-50 sm:ml-auto"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    Excluir
                  </button>
                </div>
              </article>
            );
          })}
        </div>
      )}

      {/* Create / Edit Template Dialog */}
      <ResponsiveDialog
        open={editorOpen}
        onClose={() => setEditorOpen(false)}
        title={editingId ? "Editar template de fórmula" : "Novo template na Biblioteca"}
        description="Configure itens industrializados e fórmulas manipuladas reutilizáveis."
        size="xl"
      >
        <form onSubmit={handleSave} className="space-y-5">
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="block space-y-1">
              <span className="text-xs font-semibold text-[var(--ink)]">Título do protocolo *</span>
              <input
                type="text"
                required
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="Ex.: Protocolo Suporte Imunológico"
                className="input text-sm"
              />
            </label>

            <label className="block space-y-1">
              <span className="text-xs font-semibold text-[var(--ink)]">Objetivo clínico *</span>
              <input
                type="text"
                required
                list="clinical-goal-options"
                value={clinicalGoal}
                onChange={(e) => setClinicalGoal(e.target.value)}
                placeholder="Ex.: Suporte Imunológico, Sono & Ansiedade…"
                className="input text-sm"
              />
              <datalist id="clinical-goal-options">
                {PRESCRIPTION_CLINICAL_GOALS.map((g) => (
                  <option key={g} value={g} />
                ))}
              </datalist>
            </label>

            <label className="block space-y-1 sm:col-span-2">
              <span className="text-xs font-semibold text-[var(--ink)]">
                Descrição clínica (interna)
              </span>
              <input
                type="text"
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Resumo das indicações e racional nutricional deste protocolo"
                className="input text-sm"
              />
            </label>
          </div>

          <PrescriptionItemEditor
            items={items}
            onChange={setItems}
            vitrineItems={vitrineItems}
          />

          <label className="block space-y-1">
            <span className="text-xs font-semibold text-[var(--ink)]">
              Orientações gerais padrão (copiadas ao aplicar o template)
            </span>
            <textarea
              rows={2}
              value={generalNotes}
              onChange={(e) => setGeneralNotes(e.target.value)}
              placeholder="Ex.: Hidratação recomendada, cuidados com absorção e retorno."
              className="input text-xs"
            />
          </label>

          <label className="flex items-center gap-2 text-xs font-medium text-[var(--ink)]">
            <input
              type="checkbox"
              checked={active}
              onChange={(e) => setActive(e.target.checked)}
              className="h-4 w-4 rounded border-stone-300"
            />
            Template ativo (disponível no prontuário para prescrição rápida)
          </label>

          <div className="flex justify-end gap-2 border-t border-[color-mix(in_oklab,var(--ink)_8%,transparent)] pt-3">
            <button
              type="button"
              onClick={() => setEditorOpen(false)}
              className="btn btn-outline btn-sm"
            >
              Cancelar
            </button>
            <button type="submit" disabled={saving} className="btn btn-primary btn-sm">
              {saving ? "Salvando…" : editingId ? "Salvar template" : "Criar template"}
            </button>
          </div>
        </form>
      </ResponsiveDialog>

      {/* Delete dialog */}
      <ResponsiveDialog
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        title="Excluir template"
        description={`Remover "${deleteTarget?.title || ""}" da Biblioteca de Fórmulas? Prescrições já emitidas para pacientes não serão afetadas.`}
      >
        <div className="flex justify-end gap-2">
          <button
            type="button"
            onClick={() => setDeleteTarget(null)}
            className="btn btn-outline btn-sm"
          >
            Cancelar
          </button>
          <button
            type="button"
            disabled={busyId === deleteTarget?.id}
            onClick={handleDelete}
            className="btn btn-danger btn-sm"
          >
            Excluir template
          </button>
        </div>
      </ResponsiveDialog>
    </div>
  );
}
