"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import {
  CheckCircle2,
  Eye,
  EyeOff,
  FilePlus2,
  FileText,
  FlaskConical,
  Loader2,
  Paperclip,
  Pencil,
  Plus,
  Search,
  Send,
  Sparkles,
  Trash2,
  Upload,
  X,
} from "lucide-react";
import {
  LAB_EXAM_PRESETS,
  classifyBiomarkerValue,
  computeHomaIr,
  formatBiomarkerRange,
  resolveBiomarkerRanges,
  type LabExamOrderItem,
  type LabResultStatus,
} from "@apnutri/nutrition";
import { ResponsiveDialog } from "@/components/ui/responsive-dialog";
import { FormField } from "@/components/admin/form-controls";
import { PdfActionButton } from "@/components/pdf-action-button";
import { BiomarkerTrendChart, LabStatusBadge } from "@/components/lab-biomarker-chart";

export interface LabBiomarkerDto {
  id: string;
  slug: string;
  name: string;
  acronym: string;
  unit: string;
  category: string;
  refMinMale: number | null;
  refMaxMale: number | null;
  refMinFemale: number | null;
  refMaxFemale: number | null;
  optMinMale: number | null;
  optMaxMale: number | null;
  optMinFemale: number | null;
  optMaxFemale: number | null;
  sortOrder: number;
}

export interface LabExamResultDto {
  id: string;
  biomarkerId: string;
  value: number;
  unit: string;
  status: LabResultStatus;
  note: string | null;
  biomarker: LabBiomarkerDto;
}

export interface LabExamRecordDto {
  id: string;
  collectedAt: string;
  collectedAtLabel: string;
  labName: string | null;
  attachmentPath: string | null;
  notes: string | null;
  releasedToPatient: boolean;
  uploadedByPatient: boolean;
  reviewedAt: string | null;
  results: LabExamResultDto[];
}

export interface LabExamOrderDto {
  id: string;
  title: string;
  presetKey: string | null;
  clinicalIndication: string | null;
  items: LabExamOrderItem[];
  professionalName: string | null;
  professionalCrn: string | null;
  issuedAt: string;
  issuedAtLabel: string;
  sentWhatsappAtLabel: string | null;
}

interface PatientLabExamsProps {
  patientId: string;
  patientName: string;
  patientSex: string | null;
  staffName: string;
  biomarkers: LabBiomarkerDto[];
  initialRecords: LabExamRecordDto[];
  initialOrders: LabExamOrderDto[];
}

interface DraftResultRow {
  biomarkerId: string;
  value: string;
  note: string;
}

function toShortDate(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit", year: "2-digit" });
}

function toFullDate(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleDateString("pt-BR");
}

function normalizeServerRecord(raw: {
  id: string;
  collectedAt: string;
  labName: string | null;
  attachmentPath: string | null;
  notes: string | null;
  releasedToPatient: boolean;
  uploadedByPatient: boolean;
  reviewedAt: string | null;
  results?: LabExamResultDto[];
}): LabExamRecordDto {
  return {
    id: raw.id,
    collectedAt: raw.collectedAt,
    collectedAtLabel: toFullDate(raw.collectedAt),
    labName: raw.labName,
    attachmentPath: raw.attachmentPath,
    notes: raw.notes,
    releasedToPatient: raw.releasedToPatient,
    uploadedByPatient: raw.uploadedByPatient,
    reviewedAt: raw.reviewedAt,
    results: raw.results || [],
  };
}

export function PatientLabExams({
  patientId,
  patientName,
  patientSex,
  staffName,
  biomarkers,
  initialRecords,
  initialOrders,
}: PatientLabExamsProps) {
  const router = useRouter();
  const [records, setRecords] = useState<LabExamRecordDto[]>(initialRecords);
  const [orders, setOrders] = useState<LabExamOrderDto[]>(initialOrders);
  const [feedback, setFeedback] = useState<{ tone: "ok" | "err"; text: string } | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  // Trend & comparative explorer state
  const [categoryFilter, setCategoryFilter] = useState<string>("ALL");
  const [selectedBiomarkerId, setSelectedBiomarkerId] = useState<string | null>(null);

  // Exam record modal state (create or edit)
  const [recordModalOpen, setRecordModalOpen] = useState(false);
  const [editingRecord, setEditingRecord] = useState<LabExamRecordDto | null>(null);
  const [collectedAt, setCollectedAt] = useState(() => new Date().toISOString().slice(0, 10));
  const [labName, setLabName] = useState("");
  const [notes, setNotes] = useState("");
  const [releasedToPatient, setReleasedToPatient] = useState(true);
  const [uploadFile, setUploadFile] = useState<File | null>(null);
  const [draftRows, setDraftRows] = useState<DraftResultRow[]>([]);
  const [catalogSearch, setCatalogSearch] = useState("");
  const [savingRecord, setSavingRecord] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<LabExamRecordDto | null>(null);

  // Exam order modal state
  const [orderModalOpen, setOrderModalOpen] = useState(false);
  const [orderTitle, setOrderTitle] = useState("Pedido de Exames Laboratoriais");
  const [orderPresetKey, setOrderPresetKey] = useState<string | null>(null);
  const [orderIndication, setOrderIndication] = useState("");
  const [orderProfName, setOrderProfName] = useState(staffName);
  const [orderProfCrn, setOrderProfCrn] = useState("");
  const [selectedSlugs, setSelectedSlugs] = useState<string[]>([]);
  const [customExamInput, setCustomExamInput] = useState("");
  const [customExams, setCustomExams] = useState<LabExamOrderItem[]>([]);
  const [savingOrder, setSavingOrder] = useState(false);

  const biomarkerById = useMemo(() => new Map(biomarkers.map((b) => [b.id, b])), [biomarkers]);
  const biomarkerBySlug = useMemo(() => new Map(biomarkers.map((b) => [b.slug, b])), [biomarkers]);

  const categories = useMemo(() => {
    const set = new Set<string>();
    for (const b of biomarkers) set.add(b.category);
    return Array.from(set);
  }, [biomarkers]);

  // Chronological records (oldest -> newest) for charts & comparative table
  const chronoRecords = useMemo(
    () =>
      [...records].sort(
        (a, b) => new Date(a.collectedAt).getTime() - new Date(b.collectedAt).getTime(),
      ),
    [records],
  );

  // Biomarkers that have at least 1 recorded result for this patient
  const trackedBiomarkers = useMemo(() => {
    const seen = new Map<string, { biomarker: LabBiomarkerDto; latest: LabExamResultDto; count: number }>();
    for (const rec of records) {
      for (const res of rec.results) {
        const existing = seen.get(res.biomarkerId);
        if (!existing) {
          seen.set(res.biomarkerId, { biomarker: res.biomarker, latest: res, count: 1 });
        } else {
          existing.count += 1;
        }
      }
    }
    return Array.from(seen.values()).sort((a, b) => a.biomarker.sortOrder - b.biomarker.sortOrder);
  }, [records]);

  const filteredTracked = useMemo(() => {
    if (categoryFilter === "ALL") return trackedBiomarkers;
    return trackedBiomarkers.filter((item) => item.biomarker.category === categoryFilter);
  }, [trackedBiomarkers, categoryFilter]);

  const activeBiomarker = useMemo(() => {
    if (selectedBiomarkerId && filteredTracked.some((t) => t.biomarker.id === selectedBiomarkerId)) {
      return biomarkerById.get(selectedBiomarkerId) || null;
    }
    return filteredTracked[0]?.biomarker || null;
  }, [selectedBiomarkerId, filteredTracked, biomarkerById]);

  const activeChartPoints = useMemo(() => {
    if (!activeBiomarker) return [];
    const pts: Array<{
      id: string;
      label: string;
      dateIso: string;
      value: number;
      status: LabResultStatus;
      labName?: string | null;
    }> = [];
    for (const rec of chronoRecords) {
      const hit = rec.results.find((r) => r.biomarkerId === activeBiomarker.id);
      if (hit) {
        pts.push({
          id: `${rec.id}-${hit.id}`,
          label: toShortDate(rec.collectedAt),
          dateIso: rec.collectedAt,
          value: hit.value,
          status: hit.status,
          labName: rec.labName,
        });
      }
    }
    return pts;
  }, [activeBiomarker, chronoRecords]);

  // Comparative matrix (latest 5 exam dates with results)
  const comparativeDates = useMemo(
    () => chronoRecords.filter((r) => r.results.length > 0).slice(-5),
    [chronoRecords],
  );

  const pendingPatientUploads = records.filter((r) => r.uploadedByPatient && !r.reviewedAt).length;
  const optimalLatestCount = trackedBiomarkers.filter((t) => t.latest.status === "OPTIMAL").length;

  function showToast(tone: "ok" | "err", text: string) {
    setFeedback({ tone, text });
    setTimeout(() => {
      setFeedback((prev) => (prev?.text === text ? null : prev));
    }, 5500);
  }

  function openNewRecordModal() {
    setEditingRecord(null);
    setCollectedAt(new Date().toISOString().slice(0, 10));
    setLabName("");
    setNotes("");
    setReleasedToPatient(true);
    setUploadFile(null);
    setCatalogSearch("");
    // Pre-populate 3 common markers for fast entry
    const defaults = ["glicemia-jejum", "vitamina-d", "ferritina"]
      .map((slug) => biomarkerBySlug.get(slug))
      .filter((b): b is LabBiomarkerDto => Boolean(b))
      .map((b) => ({ biomarkerId: b.id, value: "", note: "" }));
    setDraftRows(defaults);
    setRecordModalOpen(true);
  }

  function openEditRecordModal(rec: LabExamRecordDto) {
    setEditingRecord(rec);
    setCollectedAt(rec.collectedAt.slice(0, 10));
    setLabName(rec.labName || "");
    setNotes(rec.notes || "");
    setReleasedToPatient(rec.releasedToPatient);
    setUploadFile(null);
    setCatalogSearch("");
    setDraftRows(
      rec.results.map((r) => ({
        biomarkerId: r.biomarkerId,
        value: String(r.value),
        note: r.note || "",
      })),
    );
    setRecordModalOpen(true);
  }

  function addDraftBiomarker(biomarkerId: string) {
    setDraftRows((prev) => {
      if (prev.some((r) => r.biomarkerId === biomarkerId)) return prev;
      return [...prev, { biomarkerId, value: "", note: "" }];
    });
  }

  function removeDraftBiomarker(biomarkerId: string) {
    setDraftRows((prev) => prev.filter((r) => r.biomarkerId !== biomarkerId));
  }

  function updateDraftRow(biomarkerId: string, field: "value" | "note", nextValue: string) {
    setDraftRows((prev) =>
      prev.map((row) => (row.biomarkerId === biomarkerId ? { ...row, [field]: nextValue } : row)),
    );
  }

  // Optional auto HOMA-IR suggestion inside modal when glucose and insulin are filled
  const homaSuggestion = useMemo(() => {
    const glucBio = biomarkerBySlug.get("glicemia-jejum");
    const insBio = biomarkerBySlug.get("insulina-basal");
    const homaBio = biomarkerBySlug.get("homa-ir");
    if (!glucBio || !insBio || !homaBio) return null;
    const gRow = draftRows.find((r) => r.biomarkerId === glucBio.id);
    const iRow = draftRows.find((r) => r.biomarkerId === insBio.id);
    if (!gRow?.value || !iRow?.value) return null;
    const g = Number(gRow.value.replace(",", "."));
    const i = Number(iRow.value.replace(",", "."));
    const homa = computeHomaIr(g, i);
    if (homa === null) return null;
    return { biomarkerId: homaBio.id, value: homa };
  }, [draftRows, biomarkerBySlug]);

  async function handleSaveRecord(e: React.FormEvent) {
    e.preventDefault();
    if (uploadFile && uploadFile.size > 12 * 1024 * 1024) {
      showToast("err", "O arquivo do laudo deve ter no máximo 12 MB.");
      return;
    }

    const parsedResults = draftRows
      .filter((r) => r.value.trim() !== "")
      .map((r) => ({
        biomarkerId: r.biomarkerId,
        value: Number(r.value.replace(",", ".")),
        note: r.note.trim() || null,
      }))
      .filter((r) => Number.isFinite(r.value));

    if (!editingRecord && parsedResults.length === 0 && !uploadFile) {
      showToast("err", "Informe ao menos um resultado ou anexe o arquivo do laudo.");
      return;
    }

    setSavingRecord(true);
    try {
      const formData = new FormData();
      if (!editingRecord) formData.set("patientId", patientId);
      formData.set("collectedAt", collectedAt);
      formData.set("labName", labName.trim());
      formData.set("notes", notes.trim());
      formData.set("releasedToPatient", String(releasedToPatient));
      formData.set("markReviewed", "true");
      formData.set("results", JSON.stringify(parsedResults));
      if (uploadFile) {
        formData.set("file", uploadFile);
      }

      const url = editingRecord ? `/api/lab-exams/${editingRecord.id}` : "/api/lab-exams";
      const method = editingRecord ? "PATCH" : "POST";

      const res = await fetch(url, { method, body: formData });
      const payload = await res.json().catch(() => ({}));
      if (!res.ok || !payload.record) {
        showToast("err", payload.error || "Não foi possível salvar o exame.");
        return;
      }

      const normalized = normalizeServerRecord(payload.record);
      setRecords((prev) => {
        const next = editingRecord
          ? prev.map((item) => (item.id === normalized.id ? normalized : item))
          : [normalized, ...prev];
        return next.sort((a, b) => new Date(b.collectedAt).getTime() - new Date(a.collectedAt).getTime());
      });
      setRecordModalOpen(false);
      showToast(
        "ok",
        editingRecord ? "Exame laboratorial atualizado com sucesso." : "Exame laboratorial registrado!",
      );
      router.refresh();
    } finally {
      setSavingRecord(false);
    }
  }

  async function handleToggleRelease(rec: LabExamRecordDto) {
    setBusyId(rec.id);
    try {
      const res = await fetch(`/api/lab-exams/${rec.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ releasedToPatient: !rec.releasedToPatient, markReviewed: true }),
      });
      const payload = await res.json().catch(() => ({}));
      if (!res.ok || !payload.record) {
        showToast("err", payload.error || "Erro ao alterar liberação do exame.");
        return;
      }
      const normalized = normalizeServerRecord(payload.record);
      setRecords((prev) => prev.map((r) => (r.id === rec.id ? normalized : r)));
      showToast(
        "ok",
        normalized.releasedToPatient
          ? "Exame liberado no portal do paciente."
          : "Exame ocultado do portal do paciente.",
      );
      router.refresh();
    } finally {
      setBusyId(null);
    }
  }

  async function handleDeleteRecord() {
    if (!deleteTarget) return;
    setBusyId(deleteTarget.id);
    try {
      const res = await fetch(`/api/lab-exams/${deleteTarget.id}`, { method: "DELETE" });
      const payload = await res.json().catch(() => ({}));
      if (!res.ok) {
        showToast("err", payload.error || "Erro ao excluir exame.");
        return;
      }
      setRecords((prev) => prev.filter((r) => r.id !== deleteTarget.id));
      setDeleteTarget(null);
      showToast("ok", "Exame excluído permanentemente.");
      router.refresh();
    } finally {
      setBusyId(null);
    }
  }

  // Exam Order helpers
  function openNewOrderModal() {
    setOrderTitle("Pedido de Exames — Rotina Metabólica");
    setOrderPresetKey(null);
    setOrderIndication("");
    setOrderProfName(staffName);
    setCustomExamInput("");
    setCustomExams([]);
    setSelectedSlugs([]);
    applyPreset("rotina_metabolica");
    setOrderModalOpen(true);
  }

  function applyPreset(presetKey: string) {
    const preset = LAB_EXAM_PRESETS.find((p) => p.key === presetKey);
    if (!preset) return;
    setOrderPresetKey(preset.key);
    setOrderTitle(preset.defaultTitle);
    setOrderIndication(preset.defaultIndication);
    setSelectedSlugs([...preset.biomarkerSlugs]);
    setCustomExams(
      (preset.extraExamNames || []).map((name) => ({
        name,
        category: "Complementares",
      })),
    );
  }

  function toggleOrderSlug(slug: string) {
    setSelectedSlugs((prev) =>
      prev.includes(slug) ? prev.filter((s) => s !== slug) : [...prev, slug],
    );
  }

  function addCustomExam() {
    const trimmed = customExamInput.trim();
    if (!trimmed) return;
    setCustomExams((prev) => {
      if (prev.some((e) => e.name.toLowerCase() === trimmed.toLowerCase())) return prev;
      return [...prev, { name: trimmed, category: "Complementares" }];
    });
    setCustomExamInput("");
  }

  async function handleCreateOrder(e: React.FormEvent) {
    e.preventDefault();
    const selectedItems: LabExamOrderItem[] = [
      ...selectedSlugs
        .map((slug) => biomarkerBySlug.get(slug))
        .filter((b): b is LabBiomarkerDto => Boolean(b))
        .map((b) => ({
          slug: b.slug,
          name: b.name,
          acronym: b.acronym,
          category: b.category,
        })),
      ...customExams,
    ];

    if (selectedItems.length === 0) {
      showToast("err", "Selecione ao menos um exame para emitir o pedido.");
      return;
    }

    setSavingOrder(true);
    try {
      const res = await fetch("/api/lab-exams/orders", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          patientId,
          title: orderTitle.trim() || "Pedido de Exames Laboratoriais",
          presetKey: orderPresetKey,
          clinicalIndication: orderIndication.trim() || null,
          items: selectedItems,
          professionalName: orderProfName.trim() || staffName,
          professionalCrn: orderProfCrn.trim() || null,
        }),
      });
      const payload = await res.json().catch(() => ({}));
      if (!res.ok || !payload.order) {
        showToast("err", payload.error || "Não foi possível emitir o pedido.");
        return;
      }

      const o = payload.order;
      const created: LabExamOrderDto = {
        id: o.id,
        title: o.title,
        presetKey: o.presetKey,
        clinicalIndication: o.clinicalIndication,
        items: o.items || selectedItems,
        professionalName: o.professionalName,
        professionalCrn: o.professionalCrn,
        issuedAt: o.issuedAt,
        issuedAtLabel: toFullDate(o.issuedAt),
        sentWhatsappAtLabel: o.sentWhatsappAt ? toFullDate(o.sentWhatsappAt) : null,
      };
      setOrders((prev) => [created, ...prev]);
      setOrderModalOpen(false);
      showToast("ok", "Pedido de exames emitido! O PDF já está pronto para download ou envio.");
      router.refresh();
    } finally {
      setSavingOrder(false);
    }
  }

  async function handleSendOrderWhatsapp(order: LabExamOrderDto) {
    setBusyId(order.id);
    try {
      const res = await fetch(`/api/lab-exams/order/${order.id}/send-whatsapp`, {
        method: "POST",
      });
      const payload = await res.json().catch(() => ({}));
      if (!res.ok) {
        showToast("err", payload.error || "Erro ao enviar pedido por WhatsApp.");
        return;
      }
      const todayLabel = toFullDate(payload.sentWhatsappAt || new Date().toISOString());
      setOrders((prev) =>
        prev.map((item) =>
          item.id === order.id ? { ...item, sentWhatsappAtLabel: todayLabel } : item,
        ),
      );
      showToast(
        "ok",
        payload.whatsappSent
          ? "Pedido enviado em PDF no WhatsApp do paciente!"
          : "Notificação registrada no portal (WhatsApp não configurado ou paciente sem telefone).",
      );
    } finally {
      setBusyId(null);
    }
  }

  const filteredCatalog = useMemo(() => {
    const q = catalogSearch.trim().toLowerCase();
    return biomarkers.filter((b) => {
      if (draftRows.some((r) => r.biomarkerId === b.id)) return false;
      if (!q) return true;
      return (
        b.name.toLowerCase().includes(q) ||
        b.acronym.toLowerCase().includes(q) ||
        b.category.toLowerCase().includes(q)
      );
    });
  }, [biomarkers, draftRows, catalogSearch]);

  return (
    <div className="space-y-5">
      {/* Header & Quick Actions */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="font-heading text-2xl flex items-center gap-2 text-[var(--ink)]">
            <FlaskConical className="h-5 w-5 text-[var(--brand)]" />
            Central de Exames Laboratoriais
          </h2>
          <p className="text-xs text-[var(--muted)]">
            Biomarcadores com faixas laboratoriais e funcionais/ótimas ({patientSex === "MALE" ? "Masculino" : "Feminino"}), laudos e pedidos em PDF.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button type="button" onClick={openNewOrderModal} className="btn btn-outline btn-sm">
            <FilePlus2 className="h-4 w-4" />
            Pedido de exames (PDF)
          </button>
          <button type="button" onClick={openNewRecordModal} className="btn btn-primary btn-sm">
            <Plus className="h-4 w-4" />
            Lançar resultados / laudo
          </button>
        </div>
      </div>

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

      {/* KPI Summary Row */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <div className="card p-3.5">
          <p className="text-[11px] font-medium text-[var(--muted)]">Coletas registradas</p>
          <p className="font-heading mt-0.5 text-2xl">{records.length}</p>
        </div>
        <div className="card p-3.5">
          <p className="text-[11px] font-medium text-[var(--muted)]">Marcadores em zona ótima</p>
          <p className="font-heading mt-0.5 text-2xl text-emerald-700">
            {optimalLatestCount}
            <span className="font-body text-xs font-normal text-[var(--muted)]">
              {" "}
              / {trackedBiomarkers.length}
            </span>
          </p>
        </div>
        <div className="card p-3.5">
          <p className="text-[11px] font-medium text-[var(--muted)]">Laudos p/ revisar</p>
          <p className="font-heading mt-0.5 text-2xl text-amber-700">{pendingPatientUploads}</p>
        </div>
        <div className="card p-3.5">
          <p className="text-[11px] font-medium text-[var(--muted)]">Pedidos emitidos</p>
          <p className="font-heading mt-0.5 text-2xl">{orders.length}</p>
        </div>
      </div>

      {/* Longitudinal Biomarker Trend & Comparative Table */}
      {trackedBiomarkers.length > 0 && (
        <div className="card space-y-4 p-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="font-heading text-xl text-[var(--ink)]">Evolução longitudinal por biomarcador</h3>
            <div className="flex flex-wrap gap-1.5">
              <button
                type="button"
                onClick={() => setCategoryFilter("ALL")}
                className={`rounded-full px-2.5 py-1 text-[11px] font-semibold transition ${
                  categoryFilter === "ALL"
                    ? "bg-[var(--brand)] text-white"
                    : "bg-[var(--paper)] text-[var(--muted)] hover:text-[var(--ink)]"
                }`}
              >
                Todos ({trackedBiomarkers.length})
              </button>
              {categories
                .filter((cat) => trackedBiomarkers.some((t) => t.biomarker.category === cat))
                .map((cat) => (
                  <button
                    key={cat}
                    type="button"
                    onClick={() => setCategoryFilter(cat)}
                    className={`rounded-full px-2.5 py-1 text-[11px] font-semibold transition ${
                      categoryFilter === cat
                        ? "bg-[var(--brand)] text-white"
                        : "bg-[var(--paper)] text-[var(--muted)] hover:text-[var(--ink)]"
                    }`}
                  >
                    {cat}
                  </button>
                ))}
            </div>
          </div>

          <div className="grid gap-4 lg:grid-cols-12">
            <div className="space-y-1.5 lg:col-span-5 max-h-72 overflow-y-auto pr-1">
              {filteredTracked.map(({ biomarker, latest, count }) => {
                const isSelected = activeBiomarker?.id === biomarker.id;
                return (
                  <button
                    key={biomarker.id}
                    type="button"
                    onClick={() => setSelectedBiomarkerId(biomarker.id)}
                    className={`flex w-full items-center justify-between gap-2 rounded-xl border px-3 py-2 text-left text-xs transition ${
                      isSelected
                        ? "border-[var(--brand)] bg-[color-mix(in_oklab,var(--brand)_8%,white)]"
                        : "border-[color-mix(in_oklab,var(--ink)_8%,transparent)] bg-white hover:bg-[var(--paper)]/50"
                    }`}
                  >
                    <div className="min-w-0">
                      <p className="truncate font-semibold text-[var(--ink)]">
                        {biomarker.name} <span className="text-[var(--muted)]">({biomarker.acronym})</span>
                      </p>
                      <p className="text-[10px] text-[var(--muted)]">
                        {biomarker.category} · {count} {count === 1 ? "coleta" : "coletas"}
                      </p>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <span className="font-semibold tabular-nums text-[var(--ink)]">
                        {latest.value} {latest.unit}
                      </span>
                      <LabStatusBadge status={latest.status} compact />
                    </div>
                  </button>
                );
              })}
            </div>

            <div className="lg:col-span-7">
              {activeBiomarker && (
                <BiomarkerTrendChart
                  name={activeBiomarker.name}
                  acronym={activeBiomarker.acronym}
                  unit={activeBiomarker.unit}
                  rangesSpec={activeBiomarker}
                  sex={patientSex}
                  points={activeChartPoints}
                />
              )}
            </div>
          </div>

          {/* Comparative History Matrix */}
          {comparativeDates.length > 0 && (
            <div className="overflow-x-auto border-t border-[color-mix(in_oklab,var(--ink)_8%,transparent)] pt-4">
              <p className="mb-2 text-xs font-bold uppercase tracking-wider text-[var(--muted)]">
                Quadro comparativo ({comparativeDates.length} coletas recentes)
              </p>
              <table className="w-full min-w-[540px] border-collapse text-left text-xs">
                <thead>
                  <tr className="border-b border-[color-mix(in_oklab,var(--ink)_10%,transparent)] text-[var(--muted)]">
                    <th className="py-2 pr-3 font-semibold">Biomarcador</th>
                    <th className="py-2 px-2 font-semibold">Ótimo</th>
                    {comparativeDates.map((rec) => (
                      <th key={rec.id} className="py-2 px-2 text-right font-semibold">
                        {toShortDate(rec.collectedAt)}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-[color-mix(in_oklab,var(--ink)_6%,transparent)]">
                  {filteredTracked.map(({ biomarker }) => {
                    const ranges = resolveBiomarkerRanges(biomarker, patientSex);
                    return (
                      <tr
                        key={biomarker.id}
                        className="hover:bg-[var(--paper)]/40 cursor-pointer"
                        onClick={() => setSelectedBiomarkerId(biomarker.id)}
                      >
                        <td className="py-2 pr-3 font-medium text-[var(--ink)]">
                          {biomarker.name}{" "}
                          <span className="text-[10px] text-[var(--muted)]">({biomarker.unit})</span>
                        </td>
                        <td className="py-2 px-2 text-[11px] text-emerald-700">
                          {formatBiomarkerRange(ranges.optMin, ranges.optMax)}
                        </td>
                        {comparativeDates.map((rec) => {
                          const cell = rec.results.find((r) => r.biomarkerId === biomarker.id);
                          return (
                            <td key={rec.id} className="py-2 px-2 text-right tabular-nums">
                              {cell ? (
                                <span className="inline-flex items-center justify-end gap-1.5">
                                  <span className="font-semibold text-[var(--ink)]">{cell.value}</span>
                                  <LabStatusBadge status={cell.status} compact />
                                </span>
                              ) : (
                                <span className="text-[var(--muted)]/50">—</span>
                              )}
                            </td>
                          );
                        })}
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* Split Columns: Exam Records & Exam Orders */}
      <div className="grid gap-5 lg:grid-cols-12">
        {/* Exam Records */}
        <div className="card space-y-3 p-5 lg:col-span-7">
          <div className="flex items-center justify-between gap-2">
            <h3 className="font-heading text-xl text-[var(--ink)]">Histórico de exames e laudos</h3>
            <button
              type="button"
              onClick={openNewRecordModal}
              className="text-xs font-semibold text-[var(--brand)] hover:underline"
            >
              + Registrar exame
            </button>
          </div>

          {records.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-[color-mix(in_oklab,var(--ink)_14%,transparent)] bg-[var(--paper)]/40 p-6 text-center text-sm text-[var(--muted)]">
              Nenhum exame registrado ainda. Clique em <strong>Lançar resultados / laudo</strong> para começar.
            </div>
          ) : (
            <div className="space-y-3">
              {records.map((rec) => {
                const isBusy = busyId === rec.id;
                return (
                  <div
                    key={rec.id}
                    className="rounded-2xl border border-[color-mix(in_oklab,var(--ink)_9%,transparent)] bg-white p-4 space-y-3"
                  >
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div className="min-w-0 space-y-1">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="font-semibold text-sm text-[var(--ink)]">
                            Coleta em {rec.collectedAtLabel}
                          </span>
                          {rec.labName && (
                            <span className="rounded-full bg-[var(--paper)] px-2 py-0.5 text-[11px] font-medium text-[var(--muted)]">
                              {rec.labName}
                            </span>
                          )}
                          {rec.uploadedByPatient && !rec.reviewedAt && (
                            <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-bold text-amber-900">
                              Enviado pelo paciente · Revisar
                            </span>
                          )}
                          <span
                            className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                              rec.releasedToPatient
                                ? "bg-emerald-100 text-emerald-800"
                                : "bg-slate-100 text-slate-600"
                            }`}
                          >
                            {rec.releasedToPatient ? "Visível no portal" : "Apenas equipe"}
                          </span>
                        </div>
                        {rec.notes && (
                          <p className="text-xs leading-relaxed text-[var(--muted)] whitespace-pre-wrap break-words">
                            {rec.notes}
                          </p>
                        )}
                      </div>

                      <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                        {rec.attachmentPath && (
                          <a
                            href={rec.attachmentPath}
                            target="_blank"
                            rel="noreferrer"
                            className="btn btn-outline btn-sm !text-xs"
                          >
                            <Paperclip className="h-3.5 w-3.5" />
                            Laudo
                          </a>
                        )}
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => handleToggleRelease(rec)}
                          className="btn btn-ghost btn-sm !text-xs"
                          title={
                            rec.releasedToPatient
                              ? "Ocultar exame do portal do paciente"
                              : "Liberar exame no portal do paciente"
                          }
                        >
                          {rec.releasedToPatient ? (
                            <>
                              <EyeOff className="h-3.5 w-3.5" />
                              Ocultar
                            </>
                          ) : (
                            <>
                              <Eye className="h-3.5 w-3.5" />
                              Liberar
                            </>
                          )}
                        </button>
                        <button
                          type="button"
                          onClick={() => openEditRecordModal(rec)}
                          className="btn btn-ghost btn-sm !px-2"
                          aria-label="Editar exame"
                        >
                          <Pencil className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setDeleteTarget(rec)}
                          className="btn btn-ghost btn-sm !px-2 text-rose-700 hover:bg-rose-50"
                          aria-label="Excluir exame"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>

                    {rec.results.length > 0 ? (
                      <div className="flex flex-wrap gap-1.5">
                        {rec.results.map((res) => (
                          <button
                            key={res.id}
                            type="button"
                            onClick={() => setSelectedBiomarkerId(res.biomarkerId)}
                            className="inline-flex items-center gap-1.5 rounded-xl border border-[color-mix(in_oklab,var(--ink)_8%,transparent)] bg-[var(--paper)]/45 px-2.5 py-1 text-xs hover:border-[var(--brand)]"
                          >
                            <span className="font-semibold text-[var(--ink)]">{res.biomarker.acronym}:</span>
                            <span className="tabular-nums">
                              {res.value} {res.unit}
                            </span>
                            <LabStatusBadge status={res.status} compact />
                          </button>
                        ))}
                      </div>
                    ) : (
                      <p className="text-[11px] italic text-[var(--muted)]">
                        Sem biomarcadores digitados ainda — clique no ícone de editar para lançar os valores deste laudo.
                      </p>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Exam Orders */}
        <div className="card space-y-3 p-5 lg:col-span-5">
          <div className="flex items-center justify-between gap-2">
            <h3 className="font-heading text-xl text-[var(--ink)]">Pedidos de exames</h3>
            <button
              type="button"
              onClick={openNewOrderModal}
              className="text-xs font-semibold text-[var(--brand)] hover:underline"
            >
              + Novo pedido
            </button>
          </div>

          {orders.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-[color-mix(in_oklab,var(--ink)_14%,transparent)] bg-[var(--paper)]/40 p-6 text-center text-sm text-[var(--muted)]">
              Nenhum pedido de exames emitido para {patientName}.
            </div>
          ) : (
            <div className="space-y-3">
              {orders.map((order) => {
                const isBusy = busyId === order.id;
                return (
                  <div
                    key={order.id}
                    className="rounded-2xl border border-[color-mix(in_oklab,var(--ink)_9%,transparent)] bg-white p-4 space-y-2.5"
                  >
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center justify-between gap-1.5">
                        <p className="font-semibold text-sm text-[var(--ink)]">{order.title}</p>
                        <span className="text-[11px] text-[var(--muted)]">{order.issuedAtLabel}</span>
                      </div>
                      <p className="text-xs text-[var(--muted)]">
                        {order.items.length} {order.items.length === 1 ? "exame solicitado" : "exames solicitados"}
                        {order.professionalCrn ? ` · CRN ${order.professionalCrn}` : ""}
                      </p>
                      {order.clinicalIndication && (
                        <p className="text-xs text-[var(--muted)] line-clamp-2">
                          Indicação: {order.clinicalIndication}
                        </p>
                      )}
                      {order.sentWhatsappAtLabel && (
                        <p className="inline-flex items-center gap-1 text-[11px] font-medium text-emerald-700">
                          <CheckCircle2 className="h-3 w-3" />
                          Enviado no WhatsApp em {order.sentWhatsappAtLabel}
                        </p>
                      )}
                    </div>

                    <div className="flex flex-wrap gap-1">
                      {order.items.slice(0, 6).map((item, idx) => (
                        <span
                          key={`${order.id}-item-${idx}`}
                          className="rounded-full bg-[var(--paper)] px-2 py-0.5 text-[10px] font-medium text-[var(--ink)]/80"
                        >
                          {item.acronym || item.name}
                        </span>
                      ))}
                      {order.items.length > 6 && (
                        <span className="rounded-full bg-[var(--paper)] px-2 py-0.5 text-[10px] font-semibold text-[var(--muted)]">
                          +{order.items.length - 6}
                        </span>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-2 pt-1">
                      <PdfActionButton
                        href={`/api/lab-exams/order/${order.id}/pdf`}
                        shareTitle={order.title}
                        label="Baixar PDF"
                        className="btn btn-primary btn-sm !text-xs"
                      />
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => handleSendOrderWhatsapp(order)}
                        className="btn btn-outline btn-sm !text-xs"
                      >
                        {isBusy ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        ) : (
                          <Send className="h-3.5 w-3.5" />
                        )}
                        WhatsApp
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>

      {/* MODAL: Registrar / Editar Exame Laboratorial */}
      <ResponsiveDialog
        open={recordModalOpen}
        onClose={() => !savingRecord && setRecordModalOpen(false)}
        variant="drawer"
        size="lg"
        title={editingRecord ? "Editar exame laboratorial" : "Registrar exame laboratorial"}
        description="Lance os valores dos biomarcadores para classificação automática e/ou anexe o PDF/foto do laudo (máx. 12 MB)."
      >
        <form onSubmit={handleSaveRecord} className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-2">
            <FormField label="Data da coleta" required>
              <input
                type="date"
                className="input"
                value={collectedAt}
                onChange={(e) => setCollectedAt(e.target.value)}
                required
              />
            </FormField>
            <FormField label="Laboratório">
              <input
                className="input"
                placeholder="Ex.: Fleury, Sabin, Dasa…"
                value={labName}
                onChange={(e) => setLabName(e.target.value)}
              />
            </FormField>
          </div>

          <FormField
            label="Anexo do laudo (PDF ou imagem)"
            hint="Opcional · até 12 MB · armazenado de forma privada com remoção de EXIF"
          >
            <div className="flex flex-wrap items-center gap-2">
              <label className="btn btn-outline btn-sm cursor-pointer">
                <Upload className="h-3.5 w-3.5" />
                <span>{uploadFile ? uploadFile.name : editingRecord?.attachmentPath ? "Substituir arquivo" : "Selecionar arquivo"}</span>
                <input
                  type="file"
                  accept="application/pdf,image/jpeg,image/png,image/webp"
                  className="sr-only"
                  onChange={(e) => setUploadFile(e.target.files?.[0] || null)}
                />
              </label>
              {uploadFile && (
                <button
                  type="button"
                  onClick={() => setUploadFile(null)}
                  className="text-xs text-rose-700 hover:underline"
                >
                  Remover seleção
                </button>
              )}
              {!uploadFile && editingRecord?.attachmentPath && (
                <a
                  href={editingRecord.attachmentPath}
                  target="_blank"
                  rel="noreferrer"
                  className="text-xs font-semibold text-[var(--brand)] hover:underline"
                >
                  Ver laudo atual
                </a>
              )}
            </div>
          </FormField>

          <label className="flex items-center gap-2.5 rounded-xl border border-[color-mix(in_oklab,var(--ink)_10%,transparent)] bg-[var(--paper)]/60 px-3 py-2.5 text-xs font-medium text-[var(--ink)]">
            <input
              type="checkbox"
              checked={releasedToPatient}
              onChange={(e) => setReleasedToPatient(e.target.checked)}
              className="h-4 w-4 rounded accent-[var(--brand)]"
            />
            <span>Liberar resultados imediatamente no portal do paciente (/conta/exames)</span>
          </label>

          {/* Biomarker Entry List */}
          <div className="space-y-2.5 border-t pt-3">
            <div className="flex items-center justify-between gap-2">
              <p className="text-xs font-bold uppercase tracking-wider text-[var(--muted)]">
                Biomarcadores ({draftRows.length})
              </p>
              {homaSuggestion && (
                <button
                  type="button"
                  onClick={() => {
                    setDraftRows((prev) => {
                      const exists = prev.some((r) => r.biomarkerId === homaSuggestion.biomarkerId);
                      if (exists) {
                        return prev.map((r) =>
                          r.biomarkerId === homaSuggestion.biomarkerId
                            ? { ...r, value: String(homaSuggestion.value) }
                            : r,
                        );
                      }
                      return [
                        ...prev,
                        { biomarkerId: homaSuggestion.biomarkerId, value: String(homaSuggestion.value), note: "Calculado" },
                      ];
                    });
                  }}
                  className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2.5 py-1 text-[11px] font-semibold text-emerald-800 hover:bg-emerald-100"
                >
                  <Sparkles className="h-3 w-3" />
                  Aplicar HOMA-IR ({homaSuggestion.value})
                </button>
              )}
            </div>

            {draftRows.map((row) => {
              const bio = biomarkerById.get(row.biomarkerId);
              if (!bio) return null;
              const numVal = row.value.trim() ? Number(row.value.replace(",", ".")) : NaN;
              const previewStatus = Number.isFinite(numVal)
                ? classifyBiomarkerValue(numVal, bio, patientSex)
                : null;
              const ranges = resolveBiomarkerRanges(bio, patientSex);

              return (
                <div
                  key={row.biomarkerId}
                  className="rounded-xl border border-[color-mix(in_oklab,var(--ink)_9%,transparent)] bg-white p-3 space-y-2"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="min-w-0">
                      <p className="text-xs font-semibold text-[var(--ink)]">
                        {bio.name} <span className="text-[var(--muted)]">({bio.acronym})</span>
                      </p>
                      <p className="text-[10px] text-[var(--muted)]">
                        Ref: {formatBiomarkerRange(ranges.refMin, ranges.refMax, bio.unit)} · Ótimo:{" "}
                        {formatBiomarkerRange(ranges.optMin, ranges.optMax, bio.unit)}
                      </p>
                    </div>
                    <div className="flex items-center gap-1.5">
                      {previewStatus && <LabStatusBadge status={previewStatus} compact />}
                      <button
                        type="button"
                        onClick={() => removeDraftBiomarker(row.biomarkerId)}
                        className="rounded-lg p-1 text-[var(--muted)] hover:bg-rose-50 hover:text-rose-700"
                        aria-label={`Remover ${bio.name}`}
                      >
                        <X className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                  <div className="grid grid-cols-1 gap-2 sm:grid-cols-12">
                    <div className="relative sm:col-span-5">
                      <input
                        className="input pr-16 text-sm"
                        type="number"
                        step="any"
                        placeholder="Valor"
                        value={row.value}
                        onChange={(e) => updateDraftRow(row.biomarkerId, "value", e.target.value)}
                      />
                      <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-[11px] font-medium text-[var(--muted)]">
                        {bio.unit}
                      </span>
                    </div>
                    <input
                      className="input text-xs sm:col-span-7"
                      placeholder="Nota opcional (ex.: em jejum de 12h)"
                      value={row.note}
                      onChange={(e) => updateDraftRow(row.biomarkerId, "note", e.target.value)}
                    />
                  </div>
                </div>
              );
            })}

            {/* Search & Add Biomarker from Catalog */}
            <div className="rounded-xl border border-[color-mix(in_oklab,var(--ink)_10%,transparent)] bg-[var(--paper)]/45 p-3 space-y-2">
              <div className="relative">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[var(--muted)]" />
                <input
                  className="input pl-8 text-xs"
                  placeholder="Adicionar biomarcador do catálogo (ex.: B12, TSH, LDL, PCR…)"
                  value={catalogSearch}
                  onChange={(e) => setCatalogSearch(e.target.value)}
                />
              </div>
              <div className="flex max-h-36 flex-wrap gap-1.5 overflow-y-auto">
                {filteredCatalog.slice(0, 24).map((b) => (
                  <button
                    key={b.id}
                    type="button"
                    onClick={() => addDraftBiomarker(b.id)}
                    className="inline-flex items-center gap-1 rounded-full border border-[color-mix(in_oklab,var(--ink)_12%,transparent)] bg-white px-2.5 py-1 text-[11px] font-medium text-[var(--ink)] hover:border-[var(--brand)] hover:text-[var(--brand)]"
                  >
                    <Plus className="h-3 w-3" />
                    {b.name} ({b.acronym})
                  </button>
                ))}
                {filteredCatalog.length === 0 && (
                  <p className="text-[11px] text-[var(--muted)]">Nenhum biomarcador restante para este filtro.</p>
                )}
              </div>
            </div>
          </div>

          <FormField label="Observações clínicas do exame">
            <textarea
              className="input min-h-20 text-xs"
              placeholder="Comentários gerais, interpretação nutricional ou próximos passos…"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
            />
          </FormField>

          <div className="flex justify-end gap-2 border-t pt-4">
            <button
              type="button"
              disabled={savingRecord}
              onClick={() => setRecordModalOpen(false)}
              className="btn btn-ghost btn-sm"
            >
              Cancelar
            </button>
            <button type="submit" disabled={savingRecord} className="btn btn-primary btn-sm">
              {savingRecord ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
              {editingRecord ? "Salvar alterações" : "Salvar exame"}
            </button>
          </div>
        </form>
      </ResponsiveDialog>

      {/* MODAL: Emitir Pedido de Exames em PDF */}
      <ResponsiveDialog
        open={orderModalOpen}
        onClose={() => !savingOrder && setOrderModalOpen(false)}
        variant="drawer"
        size="lg"
        title="Emitir Pedido de Exames em PDF"
        description="Escolha um preset ou personalize o checklist. O PDF sai com o cabeçalho da clínica e seu CRN."
      >
        <form onSubmit={handleCreateOrder} className="space-y-4">
          <div className="space-y-2">
            <p className="text-xs font-bold uppercase tracking-wider text-[var(--muted)]">
              Presets rápidos
            </p>
            <div className="grid grid-cols-2 gap-2">
              {LAB_EXAM_PRESETS.map((preset) => {
                const active = orderPresetKey === preset.key;
                return (
                  <button
                    key={preset.key}
                    type="button"
                    onClick={() => applyPreset(preset.key)}
                    className={`rounded-xl border p-2.5 text-left transition ${
                      active
                        ? "border-[var(--brand)] bg-[color-mix(in_oklab,var(--brand)_10%,white)]"
                        : "border-[color-mix(in_oklab,var(--ink)_10%,transparent)] bg-white hover:bg-[var(--paper)]/60"
                    }`}
                  >
                    <p className="text-xs font-bold text-[var(--ink)]">{preset.label}</p>
                    <p className="mt-0.5 line-clamp-2 text-[10px] leading-snug text-[var(--muted)]">
                      {preset.description}
                    </p>
                  </button>
                );
              })}
            </div>
          </div>

          <FormField label="Título do pedido" required>
            <input
              className="input"
              value={orderTitle}
              onChange={(e) => setOrderTitle(e.target.value)}
              required
            />
          </FormField>

          <div className="grid gap-3 sm:grid-cols-2">
            <FormField label="Profissional solicitante" required>
              <input
                className="input"
                value={orderProfName}
                onChange={(e) => setOrderProfName(e.target.value)}
                required
              />
            </FormField>
            <FormField label="CRN" hint="Ex.: CRN-3 12345">
              <input
                className="input"
                placeholder="Ex.: CRN-3 12345"
                value={orderProfCrn}
                onChange={(e) => setOrderProfCrn(e.target.value)}
              />
            </FormField>
          </div>

          <FormField label="Indicação clínica / justificativa">
            <textarea
              className="input min-h-20 text-xs"
              placeholder="Ex.: Investigação de carências nutricionais e acompanhamento metabólico."
              value={orderIndication}
              onChange={(e) => setOrderIndication(e.target.value)}
            />
          </FormField>

          {/* Categorized Checklist */}
          <div className="space-y-3 border-t pt-3">
            <div className="flex items-center justify-between">
              <p className="text-xs font-bold uppercase tracking-wider text-[var(--muted)]">
                Checklist de exames ({selectedSlugs.length + customExams.length} selecionados)
              </p>
              <button
                type="button"
                onClick={() => {
                  setSelectedSlugs([]);
                  setCustomExams([]);
                  setOrderPresetKey(null);
                }}
                className="text-[11px] font-medium text-[var(--muted)] hover:underline"
              >
                Limpar seleção
              </button>
            </div>

            <div className="max-h-60 space-y-3 overflow-y-auto rounded-xl border border-[color-mix(in_oklab,var(--ink)_10%,transparent)] bg-[var(--paper)]/35 p-3">
              {categories.map((cat) => {
                const items = biomarkers.filter((b) => b.category === cat);
                return (
                  <div key={cat} className="space-y-1.5">
                    <p className="text-[10px] font-bold uppercase tracking-wider text-[var(--brand)]">
                      {cat}
                    </p>
                    <div className="flex flex-wrap gap-1.5">
                      {items.map((b) => {
                        const checked = selectedSlugs.includes(b.slug);
                        return (
                          <button
                            key={b.slug}
                            type="button"
                            onClick={() => toggleOrderSlug(b.slug)}
                            className={`rounded-full border px-2.5 py-1 text-[11px] font-medium transition ${
                              checked
                                ? "border-[var(--brand)] bg-[var(--brand)] text-white"
                                : "border-[color-mix(in_oklab,var(--ink)_12%,transparent)] bg-white text-[var(--ink)] hover:border-[var(--brand)]"
                            }`}
                          >
                            {b.name}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Extra free-text exams */}
            <div className="space-y-2">
              <div className="flex gap-2">
                <input
                  className="input flex-1 text-xs"
                  placeholder="Adicionar exame extra (ex.: Homocisteína, Cortisol salivar, CPK…)"
                  value={customExamInput}
                  onChange={(e) => setCustomExamInput(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") {
                      e.preventDefault();
                      addCustomExam();
                    }
                  }}
                />
                <button type="button" onClick={addCustomExam} className="btn btn-outline btn-sm">
                  Adicionar
                </button>
              </div>
              {customExams.length > 0 && (
                <div className="flex flex-wrap gap-1.5">
                  {customExams.map((item, idx) => (
                    <span
                      key={`${item.name}-${idx}`}
                      className="inline-flex items-center gap-1 rounded-full bg-emerald-50 border border-emerald-200 px-2.5 py-1 text-[11px] font-medium text-emerald-900"
                    >
                      {item.name}
                      <button
                        type="button"
                        onClick={() =>
                          setCustomExams((prev) => prev.filter((_, i) => i !== idx))
                        }
                        aria-label={`Remover ${item.name}`}
                      >
                        <X className="h-3 w-3" />
                      </button>
                    </span>
                  ))}
                </div>
              )}
            </div>
          </div>

          <div className="flex justify-end gap-2 border-t pt-4">
            <button
              type="button"
              disabled={savingOrder}
              onClick={() => setOrderModalOpen(false)}
              className="btn btn-ghost btn-sm"
            >
              Cancelar
            </button>
            <button type="submit" disabled={savingOrder} className="btn btn-primary btn-sm">
              {savingOrder ? <Loader2 className="h-4 w-4 animate-spin" /> : <FileText className="h-4 w-4" />}
              Emitir pedido em PDF
            </button>
          </div>
        </form>
      </ResponsiveDialog>

      {/* MODAL: Confirmar Exclusão */}
      <ResponsiveDialog
        open={Boolean(deleteTarget)}
        onClose={() => !busyId && setDeleteTarget(null)}
        size="sm"
        title="Excluir exame laboratorial?"
        description={
          deleteTarget
            ? `Tem certeza que deseja excluir o exame de ${deleteTarget.collectedAtLabel}? Todos os biomarcadores e o anexo vinculados serão removidos.`
            : undefined
        }
        footer={
          <>
            <button
              type="button"
              className="btn btn-ghost btn-sm"
              disabled={Boolean(busyId)}
              onClick={() => setDeleteTarget(null)}
            >
              Cancelar
            </button>
            <button
              type="button"
              className="btn btn-danger btn-sm"
              disabled={Boolean(busyId)}
              onClick={handleDeleteRecord}
            >
              <Trash2 className="h-3.5 w-3.5" />
              Excluir exame
            </button>
          </>
        }
      >
        <p className="text-xs text-[var(--muted)]">Esta ação não pode ser desfeita.</p>
      </ResponsiveDialog>
    </div>
  );
}
