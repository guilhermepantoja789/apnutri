"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  BookmarkPlus,
  BookOpen,
  CheckCircle2,
  Clock,
  Copy,
  FlaskConical,
  PauseCircle,
  Pencil,
  Pill,
  Plus,
  Search,
  Send,
  Trash2,
  X,
} from "lucide-react";
import { ResponsiveDialog } from "@/components/ui/responsive-dialog";
import { PdfActionButton } from "@/components/pdf-action-button";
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
} from "./prescription-item-editor";

export interface PrescriptionDto {
  id: string;
  patientId: string;
  appointmentId: string | null;
  title: string;
  validityDays: number | null;
  validUntil: string | null;
  validUntilLabel: string | null;
  durationLabel: string | null;
  generalNotes: string | null;
  professionalName: string | null;
  professionalCrn: string | null;
  isActive: boolean;
  issuedAt: string;
  issuedAtLabel: string;
  sentWhatsappAtLabel: string | null;
  items: PrescriptionItemData[];
}

export interface PrescriptionTemplateDto {
  id: string;
  slug: string;
  title: string;
  clinicalGoal: string;
  description: string | null;
  generalNotes: string | null;
  items: PrescriptionItemData[];
  active: boolean;
  isSystem: boolean;
}

export function PatientPrescriptions({
  patientId,
  patientName,
  staffName,
  appointments,
  vitrineItems,
  initialPrescriptions,
  initialTemplates,
}: {
  patientId: string;
  patientName: string;
  staffName: string;
  appointments: Array<{ id: string; when: string; typeName: string }>;
  vitrineItems: VitrineQuickPickItem[];
  initialPrescriptions: PrescriptionDto[];
  initialTemplates: PrescriptionTemplateDto[];
}) {
  const router = useRouter();
  const [prescriptions, setPrescriptions] = useState<PrescriptionDto[]>(initialPrescriptions);
  const [templates, setTemplates] = useState<PrescriptionTemplateDto[]>(initialTemplates);
  const [feedback, setFeedback] = useState<{ tone: "ok" | "err"; text: string } | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  // Builder dialog state
  const [builderOpen, setBuilderOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [title, setTitle] = useState("Receituário Nutricional");
  const [validityDays, setValidityDays] = useState<string>("60");
  const [durationLabel, setDurationLabel] = useState("60 dias");
  const [appointmentId, setAppointmentId] = useState("");
  const [professionalName, setProfessionalName] = useState(staffName);
  const [professionalCrn, setProfessionalCrn] = useState("");
  const [generalNotes, setGeneralNotes] = useState("");
  const [isActive, setIsActive] = useState(true);
  const [items, setItems] = useState<PrescriptionItemData[]>([
    createEmptyPrescriptionItem("SUPPLEMENT"),
  ]);

  // Template selector inside builder
  const [templateSearch, setTemplateSearch] = useState("");
  const [templateGoal, setTemplateGoal] = useState("");
  const [showTemplates, setShowTemplates] = useState(false);

  // Save as template modal
  const [saveTplSource, setSaveTplSource] = useState<PrescriptionDto | null>(null);
  const [saveTplTitle, setSaveTplTitle] = useState("");
  const [saveTplGoal, setSaveTplGoal] = useState<string>(PRESCRIPTION_CLINICAL_GOALS[0]);
  const [saveTplBusy, setSaveTplBusy] = useState(false);

  const [deleteTarget, setDeleteTarget] = useState<PrescriptionDto | null>(null);

  const activeTemplates = templates.filter((t) => t.active);
  const filteredTemplates = activeTemplates.filter((t) => {
    if (templateGoal && t.clinicalGoal !== templateGoal) return false;
    const q = templateSearch.trim().toLowerCase();
    if (!q) return true;
    return (
      t.title.toLowerCase().includes(q) ||
      t.clinicalGoal.toLowerCase().includes(q) ||
      (t.description || "").toLowerCase().includes(q)
    );
  });

  function openNewBuilder() {
    setEditingId(null);
    setTitle("Receituário Nutricional");
    setValidityDays("60");
    setDurationLabel("60 dias");
    setAppointmentId(appointments[0]?.id || "");
    setProfessionalName(staffName);
    setProfessionalCrn(prescriptions[0]?.professionalCrn || "");
    setGeneralNotes("");
    setIsActive(true);
    setItems([createEmptyPrescriptionItem("SUPPLEMENT")]);
    setShowTemplates(false);
    setBuilderOpen(true);
  }

  function openEditBuilder(rx: PrescriptionDto) {
    setEditingId(rx.id);
    setTitle(rx.title);
    setValidityDays(rx.validityDays != null ? String(rx.validityDays) : "");
    setDurationLabel(rx.durationLabel || "");
    setAppointmentId(rx.appointmentId || "");
    setProfessionalName(rx.professionalName || staffName);
    setProfessionalCrn(rx.professionalCrn || "");
    setGeneralNotes(rx.generalNotes || "");
    setIsActive(rx.isActive);
    setItems(cloneTemplateItemsForPrescription(rx.items));
    setShowTemplates(false);
    setBuilderOpen(true);
  }

  function applyTemplate(tpl: PrescriptionTemplateDto, mode: "replace" | "append") {
    const cloned = cloneTemplateItemsForPrescription(
      tpl.items,
      mode === "append" ? items.length : 0,
    );
    if (mode === "replace") {
      setItems(cloned);
      if (!title.trim() || title === "Receituário Nutricional") {
        setTitle(tpl.title);
      }
      if (tpl.generalNotes && !generalNotes.trim()) {
        setGeneralNotes(tpl.generalNotes);
      }
    } else {
      setItems((prev) => [...prev, ...cloned]);
      if (tpl.generalNotes && !generalNotes.trim()) {
        setGeneralNotes(tpl.generalNotes);
      }
    }
    setShowTemplates(false);
    setFeedback({
      tone: "ok",
      text: `Template "${tpl.title}" aplicado (${cloned.length} item(ns) copiado(s) para edição livre).`,
    });
  }

  async function handleSavePrescription(e: React.FormEvent) {
    e.preventDefault();
    if (items.length === 0) {
      setFeedback({ tone: "err", text: "Adicione ao menos um item antes de salvar." });
      return;
    }

    setSaving(true);
    try {
      const payload = {
        patientId,
        appointmentId: appointmentId || null,
        title: title.trim(),
        validityDays: validityDays.trim() ? Number(validityDays) : null,
        durationLabel: durationLabel.trim() || null,
        generalNotes: generalNotes.trim() || null,
        professionalName: professionalName.trim() || null,
        professionalCrn: professionalCrn.trim() || null,
        isActive,
        items: items.map((it, idx) => ({
          ...it,
          sortOrder: idx,
        })),
      };

      const url = editingId ? `/api/prescriptions/${editingId}` : "/api/prescriptions";
      const method = editingId ? "PATCH" : "POST";

      const res = await fetch(url, {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok || !json.prescription) {
        setFeedback({ tone: "err", text: json.error || "Erro ao salvar prescrição." });
        return;
      }

      const saved: PrescriptionDto = json.prescription;
      setPrescriptions((prev) =>
        editingId
          ? prev.map((p) => (p.id === saved.id ? saved : p))
          : [saved, ...prev],
      );
      setBuilderOpen(false);
      setFeedback({
        tone: "ok",
        text: editingId
          ? `Prescrição "${saved.title}" atualizada.`
          : `Prescrição "${saved.title}" salva e vinculada a ${patientName}.`,
      });
      router.refresh();
    } finally {
      setSaving(false);
    }
  }

  async function handleToggleActive(rx: PrescriptionDto) {
    setBusyId(rx.id);
    try {
      const res = await fetch(`/api/prescriptions/${rx.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ isActive: !rx.isActive }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok || !json.prescription) {
        setFeedback({ tone: "err", text: json.error || "Erro ao alterar status." });
        return;
      }
      setPrescriptions((prev) => prev.map((p) => (p.id === rx.id ? json.prescription : p)));
      setFeedback({
        tone: "ok",
        text: json.prescription.isActive
          ? `"${rx.title}" ativada no portal do paciente.`
          : `"${rx.title}" movida para o histórico (inativa).`,
      });
      router.refresh();
    } finally {
      setBusyId(null);
    }
  }

  async function handleSendWhatsapp(rx: PrescriptionDto) {
    setBusyId(rx.id);
    try {
      const res = await fetch(`/api/prescriptions/${rx.id}/send-whatsapp`, { method: "POST" });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        setFeedback({ tone: "err", text: json.error || "Erro ao enviar por WhatsApp." });
        return;
      }
      const sentLabel = new Date(json.sentWhatsappAt || Date.now()).toLocaleDateString("pt-BR");
      setPrescriptions((prev) =>
        prev.map((p) => (p.id === rx.id ? { ...p, sentWhatsappAtLabel: sentLabel } : p)),
      );
      setFeedback({
        tone: "ok",
        text: json.whatsappSent
          ? `Receituário "${rx.title}" enviado em PDF via WhatsApp e notificação push.`
          : `Notificação registrada para "${rx.title}" (WhatsApp não configurado ou paciente sem telefone).`,
      });
    } finally {
      setBusyId(null);
    }
  }

  function handleDuplicateIntoBuilder(rx: PrescriptionDto) {
    setEditingId(null);
    setTitle(`${rx.title} (Cópia)`);
    setValidityDays(rx.validityDays != null ? String(rx.validityDays) : "60");
    setDurationLabel(rx.durationLabel || "");
    setAppointmentId(appointments[0]?.id || "");
    setProfessionalName(rx.professionalName || staffName);
    setProfessionalCrn(rx.professionalCrn || "");
    setGeneralNotes(rx.generalNotes || "");
    setIsActive(true);
    setItems(cloneTemplateItemsForPrescription(rx.items));
    setBuilderOpen(true);
  }

  async function handleSaveAsTemplate(e: React.FormEvent) {
    e.preventDefault();
    if (!saveTplSource) return;
    setSaveTplBusy(true);
    try {
      const res = await fetch("/api/prescription-templates", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title: saveTplTitle.trim() || saveTplSource.title,
          clinicalGoal: saveTplGoal,
          description: `Criado a partir de prescrição (${saveTplSource.items.length} itens).`,
          generalNotes: saveTplSource.generalNotes || null,
          active: true,
          items: cloneTemplateItemsForPrescription(saveTplSource.items),
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok || !json.template) {
        setFeedback({ tone: "err", text: json.error || "Erro ao salvar template." });
        return;
      }
      setTemplates((prev) => [json.template, ...prev]);
      setSaveTplSource(null);
      setFeedback({
        tone: "ok",
        text: `Template "${json.template.title}" salvo na Biblioteca de Fórmulas.`,
      });
    } finally {
      setSaveTplBusy(false);
    }
  }

  async function handleDeletePrescription() {
    if (!deleteTarget) return;
    setBusyId(deleteTarget.id);
    try {
      const res = await fetch(`/api/prescriptions/${deleteTarget.id}`, { method: "DELETE" });
      if (!res.ok) {
        const json = await res.json().catch(() => ({}));
        setFeedback({ tone: "err", text: json.error || "Erro ao excluir prescrição." });
        return;
      }
      const deletedTitle = deleteTarget.title;
      setPrescriptions((prev) => prev.filter((p) => p.id !== deleteTarget.id));
      setDeleteTarget(null);
      setFeedback({ tone: "ok", text: `Prescrição "${deletedTitle}" excluída.` });
      router.refresh();
    } finally {
      setBusyId(null);
    }
  }

  const activeCount = prescriptions.filter((p) => p.isActive).length;

  return (
    <div className="space-y-4">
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

      {/* Header bar */}
      <div className="card p-5">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 className="font-heading text-2xl flex items-center gap-2">
              <Pill className="h-5 w-5 text-[var(--brand)]" />
              Receituário Digital & Suplementação
            </h2>
            <p className="mt-0.5 text-xs text-[var(--muted)]">
              {activeCount} prescrição(ões) ativa(s) no portal do paciente · {prescriptions.length} no
              histórico · {activeTemplates.length} fórmulas/templates disponíveis na biblioteca.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <Link href="/admin/receituario" className="btn btn-outline btn-sm">
              <BookOpen className="h-3.5 w-3.5" />
              Biblioteca de Fórmulas
            </Link>
            <button type="button" onClick={openNewBuilder} className="btn btn-primary btn-sm">
              <Plus className="h-4 w-4" />
              Nova prescrição
            </button>
          </div>
        </div>
      </div>

      {/* Prescriptions history */}
      {prescriptions.length === 0 ? (
        <div className="card p-8 text-center space-y-3">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-[color-mix(in_oklab,var(--brand)_12%,transparent)] text-[var(--brand)]">
            <FlaskConical className="h-6 w-6" />
          </div>
          <div>
            <p className="font-heading text-xl text-[var(--ink)]">Nenhuma prescrição emitida ainda</p>
            <p className="mx-auto mt-1 max-w-md text-xs text-[var(--muted)]">
              Monte receituários combinando suplementos industrializados e fórmulas manipuladas com
              múltiplos ativos, gere o PDF com CRN e envie direto no WhatsApp ou portal do paciente.
            </p>
          </div>
          <button type="button" onClick={openNewBuilder} className="btn btn-primary btn-sm">
            <Plus className="h-4 w-4" />
            Criar primeira prescrição
          </button>
        </div>
      ) : (
        <div className="space-y-3">
          {prescriptions.map((rx) => {
            const isBusy = busyId === rx.id;
            return (
              <article
                key={rx.id}
                className={`card space-y-3.5 p-5 ${
                  rx.isActive
                    ? "border-emerald-200/90 bg-gradient-to-br from-emerald-50/35 via-white to-white"
                    : "opacity-90"
                }`}
              >
                <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                  <div className="min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 className="font-heading text-xl text-[var(--ink)]">{rx.title}</h3>
                      <span
                        className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[10px] font-bold ${
                          rx.isActive
                            ? "bg-emerald-100 text-emerald-800"
                            : "bg-stone-100 text-stone-700"
                        }`}
                      >
                        {rx.isActive && <CheckCircle2 className="h-3 w-3" />}
                        {rx.isActive ? "Ativa no portal" : "Histórico / Inativa"}
                      </span>
                      {rx.sentWhatsappAtLabel && (
                        <span className="rounded-full bg-[var(--paper)] px-2 py-0.5 text-[10px] font-medium text-[var(--muted)]">
                          WhatsApp em {rx.sentWhatsappAtLabel}
                        </span>
                      )}
                    </div>
                    <p className="text-xs text-[var(--muted)]">
                      Emitida em {rx.issuedAtLabel}
                      {rx.validUntilLabel ? ` · Validade até ${rx.validUntilLabel}` : ""}
                      {rx.durationLabel ? ` · Duração: ${rx.durationLabel}` : ""}
                      {rx.professionalName ? ` · ${rx.professionalName}` : ""}
                      {rx.professionalCrn ? ` (CRN ${rx.professionalCrn})` : ""}
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                    <PdfActionButton
                      href={`/api/prescriptions/${rx.id}/pdf`}
                      shareTitle={rx.title}
                      label="Receituário PDF"
                      className="btn btn-primary btn-sm"
                    />
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => handleSendWhatsapp(rx)}
                      className="btn btn-outline btn-sm"
                    >
                      <Send className="h-3.5 w-3.5" />
                      WhatsApp
                    </button>
                  </div>
                </div>

                {/* Items breakdown */}
                <div className="space-y-2">
                  {rx.items.map((item, idx) => {
                    const typeMeta = PRESCRIPTION_ITEM_TYPE_MAP[item.type];
                    const compounded =
                      item.type === "COMPOUNDED" ? formatCompoundedFormulaLines(item) : null;
                    return (
                      <div
                        key={item.id || idx}
                        className="rounded-xl border border-[color-mix(in_oklab,var(--ink)_8%,transparent)] bg-white px-3.5 py-2.5 text-xs space-y-1.5"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="font-bold text-[var(--brand)]">
                              {String(idx + 1).padStart(2, "0")}.
                            </span>
                            <span className="font-semibold text-[var(--ink)]">{item.name}</span>
                            <span
                              className={`rounded-full border px-2 py-0.5 text-[10px] font-semibold ${typeMeta.badgeClass}`}
                            >
                              {typeMeta.shortLabel}
                            </span>
                          </div>
                          {item.timingLabel && (
                            <span className="inline-flex items-center gap-1 rounded-full bg-[var(--paper)] px-2 py-0.5 text-[10px] font-semibold text-[var(--ink)]">
                              <Clock className="h-3 w-3 text-[var(--brand)]" />
                              {item.timingLabel}
                            </span>
                          )}
                        </div>

                        {compounded && compounded.activeLines.length > 0 && (
                          <div className="rounded-lg bg-violet-50/50 px-3 py-2 space-y-1 border border-violet-100">
                            <ul className="space-y-0.5 text-[11px] text-[var(--ink)]">
                              {compounded.activeLines.map((line, lineIdx) => (
                                <li key={lineIdx}>• {line}</li>
                              ))}
                            </ul>
                            {compounded.formulationLine && (
                              <p className="text-[11px] italic text-[var(--muted)]">
                                {compounded.formulationLine}
                              </p>
                            )}
                            {compounded.dispenseLine && (
                              <p className="text-[11px] font-semibold text-violet-900">
                                {compounded.dispenseLine}
                              </p>
                            )}
                          </div>
                        )}

                        <p className="text-[var(--ink)]">
                          <strong className="text-[var(--muted)]">Posologia:</strong> {item.posology}
                        </p>

                        <p className="text-[11px] text-[var(--muted)]">
                          {[
                            item.route ? `Via ${item.route}` : null,
                            item.type !== "COMPOUNDED" && item.dose ? `Dose: ${item.dose}` : null,
                            item.type !== "COMPOUNDED" && item.quantityLabel
                              ? item.quantityLabel
                              : null,
                            item.duration ? `Duração: ${item.duration}` : null,
                            item.suggestedBrand ? `Marca/Ref.: ${item.suggestedBrand}` : null,
                          ]
                            .filter(Boolean)
                            .join(" · ")}
                        </p>

                        {item.notes && (
                          <p className="text-[11px] text-[var(--muted)]">Obs.: {item.notes}</p>
                        )}
                      </div>
                    );
                  })}
                </div>

                {rx.generalNotes && (
                  <div className="rounded-xl border border-amber-200/70 bg-amber-50/40 px-3.5 py-2 text-xs text-[var(--ink)]">
                    <strong className="text-[11px] uppercase tracking-wider text-amber-900">
                      Orientações gerais:{" "}
                    </strong>
                    {rx.generalNotes}
                  </div>
                )}

                <div className="flex flex-wrap items-center gap-1.5 border-t border-[color-mix(in_oklab,var(--ink)_6%,transparent)] pt-2.5">
                  <button
                    type="button"
                    disabled={isBusy}
                    onClick={() => handleToggleActive(rx)}
                    className="btn btn-outline btn-sm !min-h-[32px] !px-3 !text-xs"
                  >
                    {rx.isActive ? (
                      <>
                        <PauseCircle className="h-3.5 w-3.5" />
                        Mover para histórico
                      </>
                    ) : (
                      <>
                        <CheckCircle2 className="h-3.5 w-3.5 text-emerald-700" />
                        Reativar no portal
                      </>
                    )}
                  </button>
                  <button
                    type="button"
                    disabled={isBusy}
                    onClick={() => openEditBuilder(rx)}
                    className="btn btn-outline btn-sm !min-h-[32px] !px-3 !text-xs"
                  >
                    <Pencil className="h-3.5 w-3.5" />
                    Editar
                  </button>
                  <button
                    type="button"
                    disabled={isBusy}
                    onClick={() => handleDuplicateIntoBuilder(rx)}
                    className="btn btn-outline btn-sm !min-h-[32px] !px-3 !text-xs"
                  >
                    <Copy className="h-3.5 w-3.5" />
                    Duplicar
                  </button>
                  <button
                    type="button"
                    disabled={isBusy}
                    onClick={() => {
                      setSaveTplSource(rx);
                      setSaveTplTitle(`Template — ${rx.title}`);
                      setSaveTplGoal(PRESCRIPTION_CLINICAL_GOALS[0]);
                    }}
                    className="btn btn-ghost btn-sm !min-h-[32px] !px-3 !text-xs"
                  >
                    <BookmarkPlus className="h-3.5 w-3.5" />
                    Salvar na Biblioteca
                  </button>
                  <button
                    type="button"
                    disabled={isBusy}
                    onClick={() => setDeleteTarget(rx)}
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

      {/* Create / Edit Prescription Dialog */}
      <ResponsiveDialog
        open={builderOpen}
        onClose={() => setBuilderOpen(false)}
        title={editingId ? "Editar prescrição" : `Nova prescrição — ${patientName}`}
        description="Combine suplementos industrializados, fitoterápicos e fórmulas manipuladas. Os templates copiam os itens sem alterar o modelo original."
        size="xl"
      >
        <form onSubmit={handleSavePrescription} className="space-y-5">
          {/* Quick 1-click template loader */}
          <div className="rounded-2xl border border-[color-mix(in_oklab,var(--brand)_22%,transparent)] bg-[color-mix(in_oklab,var(--brand)_5%,var(--surface))] p-3.5 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <BookOpen className="h-4 w-4 text-[var(--brand)]" />
                <span className="text-xs font-semibold text-[var(--ink)]">
                  Aplicar fórmula / protocolo da Biblioteca ({activeTemplates.length})
                </span>
              </div>
              <button
                type="button"
                onClick={() => setShowTemplates((v) => !v)}
                className="btn btn-outline btn-sm !text-xs"
              >
                {showTemplates ? "Ocultar biblioteca" : "Buscar na biblioteca"}
              </button>
            </div>

            {showTemplates && (
              <div className="space-y-2.5 pt-1">
                <div className="flex flex-wrap gap-2">
                  <div className="relative flex-1 min-w-[180px]">
                    <Search className="pointer-events-none absolute left-2.5 top-2.5 h-3.5 w-3.5 text-[var(--muted)]" />
                    <input
                      type="search"
                      value={templateSearch}
                      onChange={(e) => setTemplateSearch(e.target.value)}
                      placeholder="Buscar por objetivo ou ativo…"
                      className="input !h-9 !pl-8 text-xs"
                    />
                  </div>
                  <select
                    value={templateGoal}
                    onChange={(e) => setTemplateGoal(e.target.value)}
                    className="input !h-9 w-auto text-xs"
                  >
                    <option value="">Todos os objetivos</option>
                    {PRESCRIPTION_CLINICAL_GOALS.map((g) => (
                      <option key={g} value={g}>
                        {g}
                      </option>
                    ))}
                  </select>
                </div>

                {filteredTemplates.length === 0 ? (
                  <p className="text-xs text-[var(--muted)]">Nenhum template encontrado.</p>
                ) : (
                  <div className="grid max-h-60 gap-2 overflow-y-auto sm:grid-cols-2">
                    {filteredTemplates.map((tpl) => (
                      <div
                        key={tpl.id}
                        className="flex flex-col justify-between gap-2 rounded-xl border border-[color-mix(in_oklab,var(--ink)_10%,transparent)] bg-white p-3"
                      >
                        <div>
                          <span className="inline-block rounded-full bg-[var(--paper)] px-2 py-0.5 text-[10px] font-semibold text-[var(--brand)]">
                            {tpl.clinicalGoal}
                          </span>
                          <p className="mt-1 text-xs font-semibold text-[var(--ink)]">
                            {tpl.title}
                          </p>
                          <p className="mt-0.5 text-[11px] text-[var(--muted)]">
                            {tpl.items.length} item(ns) ·{" "}
                            {tpl.items.map((i) => i.name).slice(0, 2).join(", ")}
                          </p>
                        </div>
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => applyTemplate(tpl, "replace")}
                            className="btn btn-primary btn-sm !min-h-[28px] !px-2.5 !text-[11px] flex-1"
                          >
                            Aplicar (substituir)
                          </button>
                          <button
                            type="button"
                            onClick={() => applyTemplate(tpl, "append")}
                            className="btn btn-outline btn-sm !min-h-[28px] !px-2.5 !text-[11px]"
                          >
                            + Somar
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Prescription Metadata */}
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            <label className="block space-y-1 sm:col-span-2 lg:col-span-2">
              <span className="text-xs font-semibold text-[var(--ink)]">
                Título do Receituário *
              </span>
              <input
                type="text"
                required
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="Ex.: Protocolo Suplementação — Fase 1"
                className="input text-sm"
              />
            </label>

            <label className="block space-y-1">
              <span className="text-xs font-semibold text-[var(--ink)]">Validade (dias)</span>
              <input
                type="number"
                min={1}
                max={730}
                value={validityDays}
                onChange={(e) => setValidityDays(e.target.value)}
                placeholder="Ex.: 60"
                className="input text-sm"
              />
            </label>

            <label className="block space-y-1">
              <span className="text-xs font-semibold text-[var(--ink)]">
                Duração prevista (rótulo)
              </span>
              <input
                type="text"
                value={durationLabel}
                onChange={(e) => setDurationLabel(e.target.value)}
                placeholder="Ex.: 60 dias / Uso contínuo"
                className="input text-sm"
              />
            </label>

            <label className="block space-y-1">
              <span className="text-xs font-semibold text-[var(--ink)]">
                Profissional responsável
              </span>
              <input
                type="text"
                value={professionalName}
                onChange={(e) => setProfessionalName(e.target.value)}
                placeholder="Ex.: Dra. Ana Paula"
                className="input text-sm"
              />
            </label>

            <label className="block space-y-1">
              <span className="text-xs font-semibold text-[var(--ink)]">CRN</span>
              <input
                type="text"
                value={professionalCrn}
                onChange={(e) => setProfessionalCrn(e.target.value)}
                placeholder="Ex.: CRN-3 12345"
                className="input text-sm"
              />
            </label>

            {appointments.length > 0 && (
              <label className="block space-y-1 sm:col-span-2">
                <span className="text-xs font-semibold text-[var(--ink)]">
                  Vincular a consulta (opcional)
                </span>
                <select
                  value={appointmentId}
                  onChange={(e) => setAppointmentId(e.target.value)}
                  className="input text-sm"
                >
                  <option value="">Sem vínculo específico</option>
                  {appointments.map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.when} — {a.typeName}
                    </option>
                  ))}
                </select>
              </label>
            )}

            <label className="flex items-center gap-2 self-end pb-2 text-xs font-medium text-[var(--ink)]">
              <input
                type="checkbox"
                checked={isActive}
                onChange={(e) => setIsActive(e.target.checked)}
                className="h-4 w-4 rounded border-stone-300"
              />
              Visível como ativa no portal do paciente
            </label>
          </div>

          {/* Item builder */}
          <PrescriptionItemEditor
            items={items}
            onChange={setItems}
            vitrineItems={vitrineItems}
          />

          <label className="block space-y-1">
            <span className="text-xs font-semibold text-[var(--ink)]">
              Orientações Gerais (aparece no rodapé do PDF e no portal)
            </span>
            <textarea
              rows={3}
              value={generalNotes}
              onChange={(e) => setGeneralNotes(e.target.value)}
              placeholder="Ex.: Recomendações de hidratação, armazenamento dos manipulados e retorno para reavaliação."
              className="input text-xs"
            />
          </label>

          <div className="flex items-center justify-end gap-2 border-t border-[color-mix(in_oklab,var(--ink)_8%,transparent)] pt-3">
            <button
              type="button"
              onClick={() => setBuilderOpen(false)}
              className="btn btn-outline btn-sm"
            >
              Cancelar
            </button>
            <button type="submit" disabled={saving} className="btn btn-primary btn-sm">
              {saving ? "Salvando…" : editingId ? "Salvar alterações" : "Emitir prescrição"}
            </button>
          </div>
        </form>
      </ResponsiveDialog>

      {/* Save as template dialog */}
      <ResponsiveDialog
        open={Boolean(saveTplSource)}
        onClose={() => setSaveTplSource(null)}
        title="Salvar prescrição na Biblioteca de Fórmulas"
        description="Cria um novo template reutilizável sem vínculo com o paciente."
      >
        <form onSubmit={handleSaveAsTemplate} className="space-y-4">
          <label className="block space-y-1">
            <span className="text-xs font-semibold text-[var(--ink)]">Nome do template *</span>
            <input
              type="text"
              required
              value={saveTplTitle}
              onChange={(e) => setSaveTplTitle(e.target.value)}
              className="input text-sm"
            />
          </label>
          <label className="block space-y-1">
            <span className="text-xs font-semibold text-[var(--ink)]">Objetivo clínico *</span>
            <select
              value={saveTplGoal}
              onChange={(e) => setSaveTplGoal(e.target.value)}
              className="input text-sm"
            >
              {PRESCRIPTION_CLINICAL_GOALS.map((g) => (
                <option key={g} value={g}>
                  {g}
                </option>
              ))}
            </select>
          </label>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setSaveTplSource(null)}
              className="btn btn-outline btn-sm"
            >
              Cancelar
            </button>
            <button type="submit" disabled={saveTplBusy} className="btn btn-primary btn-sm">
              {saveTplBusy ? "Salvando…" : "Salvar template"}
            </button>
          </div>
        </form>
      </ResponsiveDialog>

      {/* Delete confirmation dialog */}
      <ResponsiveDialog
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        title="Excluir prescrição"
        description={`Tem certeza que deseja excluir permanentemente "${deleteTarget?.title || ""}"? Esta ação não pode ser desfeita.`}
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
            onClick={handleDeletePrescription}
            className="btn btn-danger btn-sm"
          >
            Excluir permanentemente
          </button>
        </div>
      </ResponsiveDialog>
    </div>
  );
}
