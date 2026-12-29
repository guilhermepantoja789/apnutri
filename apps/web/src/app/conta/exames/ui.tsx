"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import {
  CheckCircle2,
  Clock,
  FileText,
  FlaskConical,
  Loader2,
  Paperclip,
  Upload,
  X,
} from "lucide-react";
import type { LabExamOrderDto, LabExamRecordDto } from "@/components/admin/patient-lab-exams";
import { BiomarkerTrendChart, LabStatusBadge } from "@/components/lab-biomarker-chart";
import { PdfActionButton } from "@/components/pdf-action-button";

interface PatientLabExamsPortalProps {
  patientSex: string | null;
  initialRecords: LabExamRecordDto[];
  initialOrders: LabExamOrderDto[];
}

function toShortDate(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit", year: "2-digit" });
}

export function PatientLabExamsPortal({
  patientSex,
  initialRecords,
  initialOrders,
}: PatientLabExamsPortalProps) {
  const router = useRouter();
  const [records, setRecords] = useState<LabExamRecordDto[]>(initialRecords);
  const [selectedBiomarkerId, setSelectedBiomarkerId] = useState<string | null>(null);

  // Patient upload form
  const [collectedAt, setCollectedAt] = useState(() => new Date().toISOString().slice(0, 10));
  const [labName, setLabName] = useState("");
  const [notes, setNotes] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [uploading, setUploading] = useState(false);
  const [feedback, setFeedback] = useState<{ tone: "ok" | "err"; text: string } | null>(null);

  const releasedRecords = useMemo(
    () => records.filter((r) => r.releasedToPatient),
    [records],
  );

  const chronoReleased = useMemo(
    () =>
      [...releasedRecords].sort(
        (a, b) => new Date(a.collectedAt).getTime() - new Date(b.collectedAt).getTime(),
      ),
    [releasedRecords],
  );

  const trackedBiomarkers = useMemo(() => {
    const map = new Map<
      string,
      {
        biomarker: LabExamRecordDto["results"][number]["biomarker"];
        latest: LabExamRecordDto["results"][number];
        count: number;
      }
    >();
    for (const rec of releasedRecords) {
      for (const res of rec.results) {
        const hit = map.get(res.biomarkerId);
        if (!hit) {
          map.set(res.biomarkerId, { biomarker: res.biomarker, latest: res, count: 1 });
        } else {
          hit.count += 1;
        }
      }
    }
    return Array.from(map.values()).sort((a, b) => a.biomarker.sortOrder - b.biomarker.sortOrder);
  }, [releasedRecords]);

  const activeBiomarker = useMemo(() => {
    if (selectedBiomarkerId) {
      const hit = trackedBiomarkers.find((t) => t.biomarker.id === selectedBiomarkerId);
      if (hit) return hit.biomarker;
    }
    return trackedBiomarkers[0]?.biomarker || null;
  }, [selectedBiomarkerId, trackedBiomarkers]);

  const activePoints = useMemo(() => {
    if (!activeBiomarker) return [];
    const pts: Array<{
      id: string;
      label: string;
      dateIso: string;
      value: number;
      status: LabExamRecordDto["results"][number]["status"];
      labName?: string | null;
    }> = [];
    for (const rec of chronoReleased) {
      const res = rec.results.find((r) => r.biomarkerId === activeBiomarker.id);
      if (res) {
        pts.push({
          id: `${rec.id}-${res.id}`,
          label: toShortDate(rec.collectedAt),
          dateIso: rec.collectedAt,
          value: res.value,
          status: res.status,
          labName: rec.labName,
        });
      }
    }
    return pts;
  }, [activeBiomarker, chronoReleased]);

  async function handleUpload(e: React.FormEvent) {
    e.preventDefault();
    if (!file) {
      setFeedback({ tone: "err", text: "Selecione o arquivo PDF ou foto do laudo." });
      return;
    }
    if (file.size > 12 * 1024 * 1024) {
      setFeedback({ tone: "err", text: "O arquivo deve ter no máximo 12 MB." });
      return;
    }

    setUploading(true);
    setFeedback(null);
    try {
      const fd = new FormData();
      fd.set("file", file);
      fd.set("collectedAt", collectedAt);
      if (labName.trim()) fd.set("labName", labName.trim());
      if (notes.trim()) fd.set("notes", notes.trim());

      const res = await fetch("/api/lab-exams", { method: "POST", body: fd });
      const payload = await res.json().catch(() => ({}));
      if (!res.ok || !payload.record) {
        setFeedback({ tone: "err", text: payload.error || "Não foi possível enviar o exame." });
        return;
      }

      const raw = payload.record;
      const created: LabExamRecordDto = {
        id: raw.id,
        collectedAt: raw.collectedAt,
        collectedAtLabel: new Date(raw.collectedAt).toLocaleDateString("pt-BR"),
        labName: raw.labName,
        attachmentPath: raw.attachmentPath,
        notes: raw.notes,
        releasedToPatient: Boolean(raw.releasedToPatient),
        uploadedByPatient: true,
        reviewedAt: raw.reviewedAt || null,
        results: [],
      };
      setRecords((prev) => [created, ...prev]);
      setFile(null);
      setLabName("");
      setNotes("");
      setFeedback({
        tone: "ok",
        text: "Laudo enviado com segurança! A nutricionista revisará seus resultados.",
      });
      router.refresh();
    } finally {
      setUploading(false);
    }
  }

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="hidden md:block">
        <p className="text-xs font-semibold uppercase tracking-wider text-[var(--brand)]">
          Acompanhamento clínico
        </p>
        <h1 className="font-heading text-3xl text-[var(--ink)]">Meus Exames Laboratoriais</h1>
        <p className="mt-1 text-sm text-[var(--muted)]">
          Baixe seus pedidos de exames em PDF, envie laudos novos para revisão e acompanhe sua evolução.
        </p>
      </div>

      {feedback && (
        <div
          role="status"
          className={`flex items-center justify-between gap-2 rounded-2xl border px-4 py-3 text-xs font-medium ${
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

      {/* Section 1: Exam Orders (PDF Download) */}
      <section className="card space-y-3 p-4 sm:p-5">
        <div className="flex items-center gap-2">
          <FileText className="h-5 w-5 text-[var(--brand)]" />
          <h2 className="font-heading text-xl text-[var(--ink)]">Pedidos de Exames</h2>
        </div>

        {initialOrders.length === 0 ? (
          <p className="text-sm text-[var(--muted)]">
            Nenhum pedido de exames emitido ainda. Quando a nutricionista solicitar exames, o PDF aparecerá aqui.
          </p>
        ) : (
          <div className="grid gap-3 md:grid-cols-2">
            {initialOrders.map((order) => (
              <div
                key={order.id}
                className="flex flex-col justify-between gap-3 rounded-2xl border border-[color-mix(in_oklab,var(--ink)_9%,transparent)] bg-white p-4"
              >
                <div className="space-y-1.5">
                  <div className="flex items-start justify-between gap-2">
                    <h3 className="font-semibold text-sm text-[var(--ink)] break-words">
                      {order.title}
                    </h3>
                    <span className="shrink-0 text-[11px] text-[var(--muted)]">
                      {order.issuedAtLabel}
                    </span>
                  </div>
                  <p className="text-xs text-[var(--muted)]">
                    {order.items.length}{" "}
                    {order.items.length === 1 ? "exame solicitado" : "exames solicitados"}
                    {order.professionalCrn ? ` · CRN ${order.professionalCrn}` : ""}
                  </p>
                  {order.clinicalIndication && (
                    <p className="text-xs leading-relaxed text-[var(--muted)] whitespace-pre-wrap break-words [overflow-wrap:anywhere]">
                      {order.clinicalIndication}
                    </p>
                  )}
                  <div className="flex flex-wrap gap-1 pt-1">
                    {order.items.slice(0, 6).map((item, idx) => (
                      <span
                        key={`${order.id}-chip-${idx}`}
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
                </div>

                <div className="pt-1">
                  <PdfActionButton
                    href={`/api/lab-exams/order/${order.id}/pdf`}
                    shareTitle={order.title}
                    label="Baixar pedido (PDF)"
                    className="btn btn-primary btn-sm w-full"
                  />
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Section 2: Upload New Exam Attachment for Review */}
      <section className="card space-y-3 p-4 sm:p-5">
        <div className="flex items-center gap-2">
          <Upload className="h-5 w-5 text-[var(--accent)]" />
          <h2 className="font-heading text-xl text-[var(--ink)]">Enviar novo laudo para revisão</h2>
        </div>
        <p className="text-xs text-[var(--muted)]">
          Envie o PDF ou foto do seu exame (até 12 MB). Seus dados ficam protegidos e visíveis apenas para você e sua nutricionista.
        </p>

        <form onSubmit={handleUpload} className="space-y-3">
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-semibold text-[var(--ink)]">
                Data da coleta
              </label>
              <input
                type="date"
                className="input"
                value={collectedAt}
                onChange={(e) => setCollectedAt(e.target.value)}
                required
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-[var(--ink)]">
                Laboratório (opcional)
              </label>
              <input
                className="input"
                placeholder="Ex.: Fleury, Sabin…"
                value={labName}
                onChange={(e) => setLabName(e.target.value)}
              />
            </div>
          </div>

          <div>
            <label className="mb-1 block text-xs font-semibold text-[var(--ink)]">
              Observação (opcional)
            </label>
            <input
              className="input"
              placeholder="Ex.: Exames de rotina solicitados na última consulta"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
            />
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-dashed border-[color-mix(in_oklab,var(--ink)_18%,transparent)] bg-[var(--paper)]/50 p-3.5">
            <label className="btn btn-outline btn-sm cursor-pointer">
              <Paperclip className="h-4 w-4" />
              <span className="max-w-[200px] truncate">
                {file ? file.name : "Escolher PDF ou foto"}
              </span>
              <input
                type="file"
                accept="application/pdf,image/jpeg,image/png,image/webp"
                className="sr-only"
                onChange={(e) => setFile(e.target.files?.[0] || null)}
              />
            </label>

            <button
              type="submit"
              disabled={uploading || !file}
              className="btn btn-primary btn-sm"
            >
              {uploading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Upload className="h-4 w-4" />}
              Enviar exame
            </button>
          </div>
        </form>
      </section>

      {/* Section 3: Biomarker Evolution & Released Results */}
      {trackedBiomarkers.length > 0 && activeBiomarker && (
        <section className="card space-y-4 p-4 sm:p-5">
          <div className="flex items-center gap-2">
            <FlaskConical className="h-5 w-5 text-[var(--brand)]" />
            <h2 className="font-heading text-xl text-[var(--ink)]">Evolução dos seus marcadores</h2>
          </div>

          <div className="no-scrollbar flex gap-1.5 overflow-x-auto pb-1">
            {trackedBiomarkers.map(({ biomarker, latest }) => {
              const active = activeBiomarker.id === biomarker.id;
              return (
                <button
                  key={biomarker.id}
                  type="button"
                  onClick={() => setSelectedBiomarkerId(biomarker.id)}
                  className={`inline-flex shrink-0 items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-semibold transition ${
                    active
                      ? "border-[var(--brand)] bg-[var(--brand)] text-white"
                      : "border-[color-mix(in_oklab,var(--ink)_10%,transparent)] bg-white text-[var(--ink)]"
                  }`}
                >
                  <span>{biomarker.acronym}</span>
                  <span className={active ? "text-white/90" : "text-[var(--muted)]"}>
                    {latest.value}
                  </span>
                </button>
              );
            })}
          </div>

          <BiomarkerTrendChart
            name={activeBiomarker.name}
            acronym={activeBiomarker.acronym}
            unit={activeBiomarker.unit}
            rangesSpec={activeBiomarker}
            sex={patientSex}
            points={activePoints}
          />
        </section>
      )}

      {/* Section 4: Exam History List */}
      <section className="card space-y-3 p-4 sm:p-5">
        <h2 className="font-heading text-xl text-[var(--ink)]">Histórico de exames</h2>

        {records.length === 0 ? (
          <p className="text-sm text-[var(--muted)]">
            Você ainda não possui resultados liberados ou laudos enviados.
          </p>
        ) : (
          <div className="space-y-3">
            {records.map((rec) => (
              <div
                key={rec.id}
                className="rounded-2xl border border-[color-mix(in_oklab,var(--ink)_9%,transparent)] bg-white p-4 space-y-3"
              >
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="font-semibold text-sm text-[var(--ink)]">
                        Coleta em {rec.collectedAtLabel}
                      </span>
                      {rec.labName && (
                        <span className="rounded-full bg-[var(--paper)] px-2 py-0.5 text-[11px] text-[var(--muted)]">
                          {rec.labName}
                        </span>
                      )}
                      {rec.releasedToPatient ? (
                        <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2 py-0.5 text-[10px] font-semibold text-emerald-800">
                          <CheckCircle2 className="h-3 w-3" />
                          Liberado
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 rounded-full bg-amber-50 px-2 py-0.5 text-[10px] font-semibold text-amber-900">
                          <Clock className="h-3 w-3" />
                          Aguardando revisão da nutri
                        </span>
                      )}
                    </div>
                    {rec.notes && (
                      <p className="text-xs leading-relaxed text-[var(--muted)] whitespace-pre-wrap break-words [overflow-wrap:anywhere]">
                        {rec.notes}
                      </p>
                    )}
                  </div>

                  {rec.attachmentPath && (
                    <a
                      href={rec.attachmentPath}
                      target="_blank"
                      rel="noreferrer"
                      className="btn btn-outline btn-sm !text-xs"
                    >
                      <Paperclip className="h-3.5 w-3.5" />
                      Ver anexo
                    </a>
                  )}
                </div>

                {rec.releasedToPatient && rec.results.length > 0 && (
                  <div className="grid gap-2 sm:grid-cols-2">
                    {rec.results.map((res) => (
                      <div
                        key={res.id}
                        className="flex items-center justify-between gap-2 rounded-xl bg-[var(--paper)]/55 px-3 py-2 text-xs"
                      >
                        <div className="min-w-0">
                          <p className="truncate font-semibold text-[var(--ink)]">
                            {res.biomarker.name}
                          </p>
                          <p className="text-[11px] text-[var(--muted)] tabular-nums">
                            {res.value} {res.unit}
                          </p>
                        </div>
                        <LabStatusBadge status={res.status} compact />
                      </div>
                    ))}
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
