"use client";

import { useState } from "react";
import {
  CheckCircle2,
  Clock,
  FileText,
  FlaskConical,
  History,
  Info,
  Pill,
} from "lucide-react";
import { PdfActionButton } from "@/components/pdf-action-button";
import {
  PRESCRIPTION_ITEM_TYPE_MAP,
  formatCompoundedFormulaLines,
  groupPrescriptionItemsByTiming,
  type PrescriptionItemData,
} from "@/lib/prescriptions-shared";

export interface PatientPrescriptionView {
  id: string;
  title: string;
  validityDays: number | null;
  validUntilLabel: string | null;
  durationLabel: string | null;
  generalNotes: string | null;
  professionalName: string | null;
  professionalCrn: string | null;
  isActive: boolean;
  issuedAtLabel: string;
  items: PrescriptionItemData[];
}

export function PatientPrescriptionsPortal({
  prescriptions,
}: {
  prescriptions: PatientPrescriptionView[];
}) {
  const [viewMode, setViewMode] = useState<"routine" | "documents">("routine");
  const [showArchived, setShowArchived] = useState(false);

  const activePrescriptions = prescriptions.filter((p) => p.isActive);
  const archivedPrescriptions = prescriptions.filter((p) => !p.isActive);

  const activeRoutineItems = activePrescriptions.flatMap((rx) =>
    rx.items.map((item) => ({
      ...item,
      prescriptionId: rx.id,
      prescriptionTitle: rx.title,
    })),
  );
  const groupedByTiming = groupPrescriptionItemsByTiming(activeRoutineItems);

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wider text-[var(--brand)]">
            Acompanhamento Clínico
          </p>
          <h1 className="font-heading text-3xl text-[var(--ink)] sm:text-4xl">
            Minhas Prescrições & Suplementos
          </h1>
          <p className="mt-1 text-sm text-[var(--muted)]">
            Consulte sua posologia organizada por horário e baixe o receituário oficial em PDF para
            levar à farmácia.
          </p>
        </div>

        {activePrescriptions.length > 0 && (
          <div className="inline-flex rounded-full border border-[color-mix(in_oklab,var(--ink)_10%,transparent)] bg-[var(--surface)] p-1 self-start">
            <button
              type="button"
              onClick={() => setViewMode("routine")}
              className={`inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-semibold transition ${
                viewMode === "routine"
                  ? "bg-[var(--brand)] text-white shadow-xs"
                  : "text-[var(--muted)] hover:text-[var(--ink)]"
              }`}
            >
              <Clock className="h-3.5 w-3.5" />
              Por horário
            </button>
            <button
              type="button"
              onClick={() => setViewMode("documents")}
              className={`inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-semibold transition ${
                viewMode === "documents"
                  ? "bg-[var(--brand)] text-white shadow-xs"
                  : "text-[var(--muted)] hover:text-[var(--ink)]"
              }`}
            >
              <FileText className="h-3.5 w-3.5" />
              Receituários ({activePrescriptions.length})
            </button>
          </div>
        )}
      </div>

      {prescriptions.length === 0 ? (
        <div className="card p-8 text-center space-y-3">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-[color-mix(in_oklab,var(--brand)_12%,transparent)] text-[var(--brand)]">
            <Pill className="h-6 w-6" />
          </div>
          <h2 className="font-heading text-xl text-[var(--ink)]">
            Nenhuma prescrição disponível ainda
          </h2>
          <p className="mx-auto max-w-md text-sm text-[var(--muted)]">
            Quando sua nutricionista prescrever suplementos ou fórmulas manipuladas, sua posologia
            por horário e o PDF para farmácia aparecerão aqui.
          </p>
        </div>
      ) : (
        <>
          {/* Quick PDF Download Bar for Active Prescriptions */}
          {activePrescriptions.length > 0 && (
            <div className="grid gap-3 md:grid-cols-2">
              {activePrescriptions.map((rx) => (
                <div
                  key={rx.id}
                  className="card flex flex-wrap items-center justify-between gap-3 border-emerald-200/80 bg-gradient-to-br from-emerald-50/40 via-white to-white p-4"
                >
                  <div className="min-w-0 space-y-0.5">
                    <div className="flex items-center gap-1.5">
                      <CheckCircle2 className="h-3.5 w-3.5 text-emerald-700 shrink-0" />
                      <p className="truncate font-heading text-lg text-[var(--ink)]">{rx.title}</p>
                    </div>
                    <p className="text-xs text-[var(--muted)]">
                      {rx.items.length} item(ns) · Emitida em {rx.issuedAtLabel}
                      {rx.validUntilLabel ? ` · Válida até ${rx.validUntilLabel}` : ""}
                    </p>
                  </div>
                  <PdfActionButton
                    href={`/api/prescriptions/${rx.id}/pdf`}
                    shareTitle={rx.title}
                    label="Baixar PDF"
                    className="btn btn-primary btn-sm shrink-0"
                  />
                </div>
              ))}
            </div>
          )}

          {/* VIEW 1: Routine Grouped by Timing */}
          {viewMode === "routine" && activePrescriptions.length > 0 && (
            <div className="space-y-4">
              {groupedByTiming.map((group) => (
                <section key={group.timing} className="card p-4 sm:p-5 space-y-3">
                  <div className="flex items-center justify-between gap-2 border-b border-[color-mix(in_oklab,var(--ink)_8%,transparent)] pb-2.5">
                    <h2 className="font-heading text-xl text-[var(--ink)] flex items-center gap-2">
                      <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-[color-mix(in_oklab,var(--brand)_12%,transparent)] text-[var(--brand)]">
                        <Clock className="h-4 w-4" />
                      </span>
                      {group.timing}
                    </h2>
                    <span className="rounded-full bg-[var(--paper)] px-2.5 py-0.5 text-xs font-semibold text-[var(--muted)]">
                      {group.items.length} {group.items.length === 1 ? "item" : "itens"}
                    </span>
                  </div>

                  <div className="space-y-2.5">
                    {group.items.map((item, idx) => {
                      const typeMeta = PRESCRIPTION_ITEM_TYPE_MAP[item.type];
                      const compounded =
                        item.type === "COMPOUNDED" ? formatCompoundedFormulaLines(item) : null;
                      return (
                        <div
                          key={item.id || `${group.timing}-${idx}`}
                          className="rounded-2xl border border-[color-mix(in_oklab,var(--ink)_8%,transparent)] bg-white p-3.5 space-y-2"
                        >
                          <div className="flex flex-wrap items-start justify-between gap-2">
                            <div className="min-w-0 space-y-0.5">
                              <div className="flex flex-wrap items-center gap-2">
                                <h3 className="font-semibold text-sm text-[var(--ink)] flex items-center gap-1.5">
                                  {item.type === "COMPOUNDED" ? (
                                    <FlaskConical className="h-4 w-4 text-violet-700 shrink-0" />
                                  ) : (
                                    <Pill className="h-4 w-4 text-[var(--brand)] shrink-0" />
                                  )}
                                  {item.name}
                                </h3>
                                <span
                                  className={`rounded-full border px-2 py-0.5 text-[10px] font-semibold ${typeMeta.badgeClass}`}
                                >
                                  {typeMeta.shortLabel}
                                </span>
                              </div>
                              {(item.dose || item.route || item.suggestedBrand) && (
                                <p className="text-xs text-[var(--muted)]">
                                  {[
                                    item.dose ? `Dose: ${item.dose}` : null,
                                    item.route ? `Via ${item.route}` : null,
                                    item.suggestedBrand ? `Ref.: ${item.suggestedBrand}` : null,
                                  ]
                                    .filter(Boolean)
                                    .join(" · ")}
                                </p>
                              )}
                            </div>

                            {item.duration && (
                              <span className="rounded-full bg-[var(--paper)] px-2.5 py-0.5 text-[11px] font-medium text-[var(--muted)] shrink-0">
                                {item.duration}
                              </span>
                            )}
                          </div>

                          <p className="text-sm leading-relaxed text-[var(--ink)]">
                            {item.posology}
                          </p>

                          {compounded && compounded.activeLines.length > 0 && (
                            <div className="rounded-xl bg-violet-50/50 border border-violet-100 px-3 py-2 space-y-1 text-xs">
                              <p className="text-[10px] font-bold uppercase tracking-wider text-violet-900">
                                Fórmula Manipulada
                              </p>
                              <ul className="space-y-0.5 text-[var(--ink)]">
                                {compounded.activeLines.map((line, i) => (
                                  <li key={i}>• {line}</li>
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

                          {(item.quantityLabel && item.type !== "COMPOUNDED") || item.notes ? (
                            <div className="flex flex-wrap gap-2 text-xs text-[var(--muted)]">
                              {item.quantityLabel && item.type !== "COMPOUNDED" && (
                                <span>Quantidade: {item.quantityLabel}</span>
                              )}
                              {item.notes && <span>Obs.: {item.notes}</span>}
                            </div>
                          ) : null}
                        </div>
                      );
                    })}
                  </div>
                </section>
              ))}

              {/* General notes from active prescriptions */}
              {activePrescriptions.some((rx) => rx.generalNotes) && (
                <div className="card border-amber-200/80 bg-amber-50/40 p-4 sm:p-5 space-y-2">
                  <h3 className="text-xs font-bold uppercase tracking-wider text-amber-900 flex items-center gap-1.5">
                    <Info className="h-4 w-4" />
                    Orientações Gerais da Nutricionista
                  </h3>
                  {activePrescriptions
                    .filter((rx) => rx.generalNotes)
                    .map((rx) => (
                      <div key={rx.id} className="text-sm leading-relaxed text-[var(--ink)]">
                        {activePrescriptions.length > 1 && (
                          <p className="text-xs font-semibold text-[var(--muted)]">{rx.title}</p>
                        )}
                        <p>{rx.generalNotes}</p>
                      </div>
                    ))}
                </div>
              )}
            </div>
          )}

          {/* VIEW 2: Full Document Cards */}
          {(viewMode === "documents" || activePrescriptions.length === 0) &&
            activePrescriptions.length > 0 && (
              <div className="space-y-4">
                {activePrescriptions.map((rx) => (
                  <PrescriptionDocumentCard key={rx.id} rx={rx} />
                ))}
              </div>
            )}

          {/* Archived / Previous Prescriptions */}
          {archivedPrescriptions.length > 0 && (
            <div className="space-y-3 pt-2">
              <button
                type="button"
                onClick={() => setShowArchived((v) => !v)}
                className="inline-flex items-center gap-2 text-xs font-semibold text-[var(--muted)] hover:text-[var(--ink)]"
              >
                <History className="h-4 w-4" />
                {showArchived
                  ? "Ocultar prescrições anteriores"
                  : `Ver prescrições anteriores (${archivedPrescriptions.length})`}
              </button>

              {showArchived && (
                <div className="space-y-3">
                  {archivedPrescriptions.map((rx) => (
                    <PrescriptionDocumentCard key={rx.id} rx={rx} />
                  ))}
                </div>
              )}
            </div>
          )}
        </>
      )}
    </div>
  );
}

function PrescriptionDocumentCard({ rx }: { rx: PatientPrescriptionView }) {
  return (
    <article className="card space-y-3.5 p-4 sm:p-5">
      <div className="flex flex-wrap items-start justify-between gap-3 border-b border-[color-mix(in_oklab,var(--ink)_8%,transparent)] pb-3">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="font-heading text-xl text-[var(--ink)]">{rx.title}</h2>
            <span
              className={`rounded-full px-2.5 py-0.5 text-[10px] font-bold ${
                rx.isActive
                  ? "bg-emerald-100 text-emerald-800"
                  : "bg-stone-100 text-stone-700"
              }`}
            >
              {rx.isActive ? "Ativa" : "Anterior"}
            </span>
          </div>
          <p className="text-xs text-[var(--muted)]">
            Emitida em {rx.issuedAtLabel}
            {rx.validUntilLabel ? ` · Validade até ${rx.validUntilLabel}` : ""}
            {rx.durationLabel ? ` · Duração: ${rx.durationLabel}` : ""}
            {rx.professionalName ? ` · ${rx.professionalName}` : ""}
            {rx.professionalCrn ? ` (CRN ${rx.professionalCrn})` : ""}
          </p>
        </div>

        <PdfActionButton
          href={`/api/prescriptions/${rx.id}/pdf`}
          shareTitle={rx.title}
          label="Baixar Receituário PDF"
          className="btn btn-primary btn-sm shrink-0"
        />
      </div>

      <div className="space-y-2.5">
        {rx.items.map((item, idx) => {
          const typeMeta = PRESCRIPTION_ITEM_TYPE_MAP[item.type];
          const compounded =
            item.type === "COMPOUNDED" ? formatCompoundedFormulaLines(item) : null;
          return (
            <div
              key={item.id || idx}
              className="rounded-xl border border-[color-mix(in_oklab,var(--ink)_8%,transparent)] bg-[var(--paper)]/40 p-3 space-y-1.5 text-xs"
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
                  <span className="rounded-full bg-white px-2 py-0.5 text-[10px] font-semibold text-[var(--ink)]">
                    {item.timingLabel}
                  </span>
                )}
              </div>

              {compounded && compounded.activeLines.length > 0 && (
                <div className="rounded-lg bg-white px-3 py-2 border border-violet-100 space-y-0.5">
                  {compounded.activeLines.map((line, i) => (
                    <p key={i} className="text-[11px] text-[var(--ink)]">
                      • {line}
                    </p>
                  ))}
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

              <p className="text-sm text-[var(--ink)]">{item.posology}</p>
              {item.notes && <p className="text-[11px] text-[var(--muted)]">Obs.: {item.notes}</p>}
            </div>
          );
        })}
      </div>

      {rx.generalNotes && (
        <div className="rounded-xl bg-amber-50/50 border border-amber-200/70 p-3 text-xs text-[var(--ink)]">
          <strong className="text-amber-900">Orientações gerais: </strong>
          {rx.generalNotes}
        </div>
      )}
    </article>
  );
}
