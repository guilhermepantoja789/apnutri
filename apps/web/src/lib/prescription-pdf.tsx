import React from "react";
import { Document, Page, Text, View, StyleSheet, renderToBuffer } from "@react-pdf/renderer";
import { createHash, randomBytes } from "crypto";
import { chmod, mkdir, readdir, rename, stat, unlink, writeFile } from "fs/promises";
import path from "path";
import {
  PRESCRIPTION_ITEM_TYPE_MAP,
  formatCompoundedFormulaLines,
  type PrescriptionItemData,
} from "./prescriptions-shared";
import { uploadRoot } from "./uploads";

export interface PdfPrescriptionData {
  prescriptionId: string;
  clinicName: string;
  tagline: string;
  primaryColor: string;
  accentColor: string;
  clinicAddress?: string | null;
  clinicCity?: string | null;
  clinicPhone?: string | null;
  patientName: string;
  patientEmail?: string | null;
  patientDateOfBirth?: Date | null;
  patientSex?: "MALE" | "FEMALE" | null;
  title: string;
  validityDays?: number | null;
  validUntil?: Date | null;
  durationLabel?: string | null;
  generalNotes?: string | null;
  items: PrescriptionItemData[];
  professionalName?: string | null;
  professionalCrn?: string | null;
  issuedAt: Date;
}

export interface CachedPrescriptionPdfResult {
  filePath: string;
  size: number;
  etag: string;
  hash: string;
  fromCache: boolean;
}

const MAX_PRESCRIPTION_PDF_CONCURRENCY = 2;
let activePrescriptionPdfRenders = 0;
const prescriptionPdfWaitQueue: Array<() => void> = [];
const inFlightPrescriptionPdfs = new Map<string, Promise<CachedPrescriptionPdfResult>>();

async function withConcurrencySlot<T>(fn: () => Promise<T>): Promise<T> {
  if (activePrescriptionPdfRenders >= MAX_PRESCRIPTION_PDF_CONCURRENCY) {
    await new Promise<void>((resolve) => {
      prescriptionPdfWaitQueue.push(resolve);
    });
  }
  activePrescriptionPdfRenders += 1;
  try {
    return await fn();
  } finally {
    activePrescriptionPdfRenders -= 1;
    const next = prescriptionPdfWaitQueue.shift();
    if (next) next();
  }
}

function formatDatePtBr(date: Date): string {
  return date.toLocaleDateString("pt-BR", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
  });
}

function formatLongDatePtBr(date: Date): string {
  return date.toLocaleDateString("pt-BR", {
    day: "2-digit",
    month: "long",
    year: "numeric",
  });
}

function computeAgeLabel(dob?: Date | null): string | null {
  if (!dob) return null;
  const age = Math.floor((Date.now() - dob.getTime()) / (365.25 * 86400_000));
  if (!Number.isFinite(age) || age < 0 || age > 130) return null;
  return `${age} anos`;
}

export async function renderPrescriptionPdfBuffer(data: PdfPrescriptionData): Promise<Buffer> {
  const brand = data.primaryColor || "#3F6B4B";
  const accent = data.accentColor || "#C4785A";

  const styles = StyleSheet.create({
    page: {
      paddingTop: 28,
      paddingBottom: 56,
      paddingHorizontal: 32,
      fontSize: 9.5,
      fontFamily: "Helvetica",
      color: "#1C2B24",
    },
    header: {
      borderBottom: `2 solid ${brand}`,
      paddingBottom: 10,
      marginBottom: 14,
    },
    headerTop: {
      flexDirection: "row",
      justifyContent: "space-between",
      alignItems: "flex-start",
    },
    clinicBlock: {
      flex: 1,
      paddingRight: 12,
    },
    clinic: { fontSize: 18, fontWeight: "bold", color: brand },
    tagline: { fontSize: 8.5, color: "#5C6B63", marginTop: 2 },
    clinicMeta: { fontSize: 8, color: "#5C6B63", marginTop: 4 },
    rxBadge: {
      backgroundColor: brand,
      color: "#FFFFFF",
      paddingVertical: 4,
      paddingHorizontal: 9,
      borderRadius: 4,
      fontSize: 8.5,
      fontWeight: "bold",
      letterSpacing: 0.6,
    },
    docTitleRow: {
      flexDirection: "row",
      justifyContent: "space-between",
      alignItems: "center",
      marginTop: 10,
    },
    docHeading: { fontSize: 13, fontWeight: "bold", color: "#1C2B24", flex: 1, paddingRight: 8 },
    issueMeta: { fontSize: 8.5, color: "#5C6B63", textAlign: "right" },
    patientCard: {
      backgroundColor: "#F6F1E7",
      borderRadius: 6,
      padding: 10,
      marginBottom: 14,
      border: "1 solid #E5DFD3",
    },
    patientTitle: {
      fontSize: 7.5,
      fontWeight: "bold",
      color: brand,
      textTransform: "uppercase",
      marginBottom: 3,
      letterSpacing: 0.4,
    },
    patientName: { fontSize: 12, fontWeight: "bold", color: "#1C2B24" },
    patientSub: { fontSize: 8.5, color: "#5C6B63", marginTop: 3 },
    sectionTitle: {
      fontSize: 10.5,
      fontWeight: "bold",
      color: brand,
      marginBottom: 8,
      paddingBottom: 4,
      borderBottom: `1 solid ${brand}`,
    },
    itemCard: {
      marginBottom: 10,
      padding: 10,
      borderRadius: 6,
      border: "1 solid #E5DFD3",
      backgroundColor: "#FFFCF7",
    },
    itemCardCompounded: {
      borderLeft: `3 solid ${brand}`,
      backgroundColor: "#FFFFFF",
    },
    itemHeader: {
      flexDirection: "row",
      justifyContent: "space-between",
      alignItems: "flex-start",
      marginBottom: 4,
    },
    itemTitleRow: {
      flexDirection: "row",
      flex: 1,
      paddingRight: 8,
    },
    itemIndex: {
      width: 22,
      fontSize: 10.5,
      fontWeight: "bold",
      color: brand,
    },
    itemNameWrap: { flex: 1 },
    itemName: { fontSize: 10.5, fontWeight: "bold", color: "#1C2B24" },
    itemSubMeta: { fontSize: 8.5, color: "#5C6B63", marginTop: 1.5 },
    itemTypeTag: {
      fontSize: 7.5,
      fontWeight: "bold",
      color: brand,
      backgroundColor: "#EDF4EF",
      paddingVertical: 2,
      paddingHorizontal: 6,
      borderRadius: 4,
      textTransform: "uppercase",
    },
    itemTypeTagCompounded: {
      color: "#5B21B6",
      backgroundColor: "#F3E8FF",
    },
    compoundedBox: {
      marginTop: 5,
      marginBottom: 6,
      marginLeft: 22,
      paddingVertical: 6,
      paddingHorizontal: 8,
      backgroundColor: "#FAF7F2",
      borderRadius: 4,
      border: "1 solid #ECE5D8",
    },
    compoundedHeading: {
      fontSize: 7.5,
      fontWeight: "bold",
      color: "#5C6B63",
      textTransform: "uppercase",
      marginBottom: 4,
    },
    activeRow: {
      flexDirection: "row",
      justifyContent: "space-between",
      paddingVertical: 1.5,
      borderBottom: "0.5 solid #EFEAE0",
    },
    activeSubstance: { fontSize: 9, color: "#1C2B24", flex: 1, paddingRight: 8 },
    activeDose: { fontSize: 9, fontWeight: "bold", color: "#1C2B24", textAlign: "right" },
    excipientLine: {
      fontSize: 8.5,
      color: "#4B5563",
      marginTop: 4,
      fontStyle: "italic",
    },
    dispenseBadge: {
      fontSize: 8.5,
      fontWeight: "bold",
      color: brand,
      marginTop: 3,
    },
    posologyBlock: {
      marginLeft: 22,
      marginTop: 4,
    },
    posologyLabel: {
      fontSize: 8,
      fontWeight: "bold",
      color: accent,
      textTransform: "uppercase",
      marginBottom: 1.5,
    },
    posologyText: {
      fontSize: 9.5,
      lineHeight: 1.4,
      color: "#1C2B24",
    },
    itemPillsRow: {
      flexDirection: "row",
      flexWrap: "wrap",
      marginLeft: 22,
      marginTop: 5,
      gap: 6,
    },
    itemPill: {
      fontSize: 8,
      color: "#374151",
      backgroundColor: "#F3EFE7",
      paddingVertical: 2,
      paddingHorizontal: 6,
      borderRadius: 3,
    },
    itemNotes: {
      marginLeft: 22,
      marginTop: 4,
      fontSize: 8.5,
      color: "#5C6B63",
      lineHeight: 1.35,
    },
    generalNotesBox: {
      marginTop: 6,
      marginBottom: 12,
      padding: 10,
      borderLeft: `3 solid ${accent}`,
      backgroundColor: "#FFFCF7",
      borderTop: "1 solid #EEE8DC",
      borderRight: "1 solid #EEE8DC",
      borderBottom: "1 solid #EEE8DC",
    },
    generalNotesLabel: {
      fontSize: 8,
      fontWeight: "bold",
      color: accent,
      textTransform: "uppercase",
      marginBottom: 3,
    },
    generalNotesBody: {
      fontSize: 9,
      lineHeight: 1.45,
      color: "#1C2B24",
    },
    locationDate: {
      marginTop: 14,
      textAlign: "right",
      fontSize: 9,
      color: "#5C6B63",
    },
    signatureSection: {
      marginTop: 22,
      paddingTop: 10,
      alignItems: "center",
    },
    signatureLine: {
      width: 230,
      borderTop: "1 solid #1C2B24",
      marginBottom: 6,
    },
    profName: { fontSize: 10.5, fontWeight: "bold", color: "#1C2B24" },
    profCrn: { fontSize: 9.5, color: brand, fontWeight: "bold", marginTop: 2 },
    profRole: { fontSize: 8.5, color: "#5C6B63", marginTop: 2 },
    footer: {
      position: "absolute",
      bottom: 18,
      left: 32,
      right: 32,
      borderTop: "1 solid #E5DFD3",
      paddingTop: 6,
      flexDirection: "row",
      justifyContent: "space-between",
      fontSize: 8,
      color: "#5C6B63",
    },
  });

  const clinicContactParts = [data.clinicAddress, data.clinicCity, data.clinicPhone]
    .map((v) => v?.trim())
    .filter(Boolean);

  const dobLabel = data.patientDateOfBirth ? formatDatePtBr(data.patientDateOfBirth) : null;
  const ageLabel = computeAgeLabel(data.patientDateOfBirth);
  const sexLabel =
    data.patientSex === "MALE" ? "Masculino" : data.patientSex === "FEMALE" ? "Feminino" : null;
  const patientDetails = [
    dobLabel ? `Nascimento: ${dobLabel}${ageLabel ? ` (${ageLabel})` : ""}` : null,
    sexLabel ? `Sexo biológico: ${sexLabel}` : null,
    data.patientEmail ? `E-mail: ${data.patientEmail}` : null,
  ].filter(Boolean);

  const validityParts = [
    `Emissão: ${formatDatePtBr(data.issuedAt)}`,
    data.validUntil
      ? `Validade até ${formatDatePtBr(data.validUntil)}`
      : data.validityDays
        ? `Validade: ${data.validityDays} dias`
        : null,
    data.durationLabel ? `Duração: ${data.durationLabel}` : null,
  ].filter(Boolean);

  const locationPrefix = data.clinicCity?.trim() ? `${data.clinicCity.trim()}, ` : "";

  const doc = (
    <Document
      title={data.title}
      author={data.professionalName || data.clinicName}
      subject="Receituário Nutricional Digital"
    >
      <Page size="A4" style={styles.page}>
        <View style={styles.header}>
          <View style={styles.headerTop}>
            <View style={styles.clinicBlock}>
              <Text style={styles.clinic}>{data.clinicName}</Text>
              {data.tagline ? <Text style={styles.tagline}>{data.tagline}</Text> : null}
              {clinicContactParts.length > 0 ? (
                <Text style={styles.clinicMeta}>{clinicContactParts.join(" · ")}</Text>
              ) : null}
            </View>
            <Text style={styles.rxBadge}>RECEITUÁRIO NUTRICIONAL</Text>
          </View>
          <View style={styles.docTitleRow}>
            <Text style={styles.docHeading}>{data.title || "Prescrição Nutricional"}</Text>
            <Text style={styles.issueMeta}>{validityParts.join(" · ")}</Text>
          </View>
        </View>

        <View style={styles.patientCard}>
          <Text style={styles.patientTitle}>Paciente</Text>
          <Text style={styles.patientName}>{data.patientName}</Text>
          {patientDetails.length > 0 ? (
            <Text style={styles.patientSub}>{patientDetails.join(" · ")}</Text>
          ) : null}
        </View>

        <View>
          <Text style={styles.sectionTitle}>
            Prescrição ({data.items.length} {data.items.length === 1 ? "item" : "itens"})
          </Text>

          {data.items.map((item, idx) => {
            const isCompounded = item.type === "COMPOUNDED";
            const typeMeta = PRESCRIPTION_ITEM_TYPE_MAP[item.type] || PRESCRIPTION_ITEM_TYPE_MAP.OTHER;
            const compoundedSummary = isCompounded ? formatCompoundedFormulaLines(item) : null;
            const subMetaParts = [
              item.route ? `Uso ${item.route}` : "Uso Oral",
              !isCompounded && item.dose ? `Dose: ${item.dose}` : null,
              item.suggestedBrand ? `Marca/Ref.: ${item.suggestedBrand}` : null,
            ].filter(Boolean);

            const pills = [
              item.timingLabel ? `Horário: ${item.timingLabel}` : null,
              !isCompounded && item.quantityLabel ? `Quantidade: ${item.quantityLabel}` : null,
              item.duration ? `Duração: ${item.duration}` : null,
            ].filter(Boolean);

            return (
              <View
                key={`${item.name}-${idx}`}
                style={isCompounded ? [styles.itemCard, styles.itemCardCompounded] : styles.itemCard}
                wrap={false}
              >
                <View style={styles.itemHeader}>
                  <View style={styles.itemTitleRow}>
                    <Text style={styles.itemIndex}>{String(idx + 1).padStart(2, "0")}.</Text>
                    <View style={styles.itemNameWrap}>
                      <Text style={styles.itemName}>{item.name}</Text>
                      {subMetaParts.length > 0 ? (
                        <Text style={styles.itemSubMeta}>{subMetaParts.join(" · ")}</Text>
                      ) : null}
                    </View>
                  </View>
                  <Text
                    style={
                      isCompounded
                        ? [styles.itemTypeTag, styles.itemTypeTagCompounded]
                        : styles.itemTypeTag
                    }
                  >
                    {typeMeta.shortLabel}
                  </Text>
                </View>

                {isCompounded && item.composition && item.composition.actives.length > 0 ? (
                  <View style={styles.compoundedBox}>
                    <Text style={styles.compoundedHeading}>Composição por dose (Manipulação)</Text>
                    {item.composition.actives.map((act, actIdx) => (
                      <View key={`${act.substance}-${actIdx}`} style={styles.activeRow}>
                        <Text style={styles.activeSubstance}>{act.substance}</Text>
                        <Text style={styles.activeDose}>{act.dose}</Text>
                      </View>
                    ))}
                    {compoundedSummary?.formulationLine ? (
                      <Text style={styles.excipientLine}>{compoundedSummary.formulationLine}</Text>
                    ) : null}
                    {compoundedSummary?.dispenseLine ? (
                      <Text style={styles.dispenseBadge}>{compoundedSummary.dispenseLine}</Text>
                    ) : null}
                  </View>
                ) : null}

                <View style={styles.posologyBlock}>
                  <Text style={styles.posologyLabel}>Modo de uso / Posologia</Text>
                  <Text style={styles.posologyText}>{item.posology}</Text>
                </View>

                {pills.length > 0 ? (
                  <View style={styles.itemPillsRow}>
                    {pills.map((pill, pillIdx) => (
                      <Text key={pillIdx} style={styles.itemPill}>
                        {pill}
                      </Text>
                    ))}
                  </View>
                ) : null}

                {item.notes?.trim() ? (
                  <Text style={styles.itemNotes}>Obs.: {item.notes.trim()}</Text>
                ) : null}
              </View>
            );
          })}
        </View>

        {data.generalNotes?.trim() ? (
          <View style={styles.generalNotesBox} wrap={false}>
            <Text style={styles.generalNotesLabel}>Orientações Gerais</Text>
            <Text style={styles.generalNotesBody}>{data.generalNotes.trim()}</Text>
          </View>
        ) : null}

        <Text style={styles.locationDate}>
          {locationPrefix}
          {formatLongDatePtBr(data.issuedAt)}
        </Text>

        <View style={styles.signatureSection} wrap={false}>
          <View style={styles.signatureLine} />
          <Text style={styles.profName}>{data.professionalName || "Nutricionista Responsável"}</Text>
          {data.professionalCrn ? <Text style={styles.profCrn}>CRN: {data.professionalCrn}</Text> : null}
          <Text style={styles.profRole}>
            Nutrição Clínica · Prescrição individualizada (Resolução CFN)
          </Text>
        </View>

        <View style={styles.footer} fixed>
          <Text>{data.clinicName} · Receituário Digital</Text>
          <Text
            render={({ pageNumber, totalPages }) =>
              `${data.professionalCrn ? `CRN ${data.professionalCrn} · ` : ""}Página ${pageNumber} de ${totalPages}`
            }
          />
        </View>
      </Page>
    </Document>
  );

  return Buffer.from(await renderToBuffer(doc));
}

export function computePrescriptionPdfHash(data: PdfPrescriptionData): string {
  const fingerprint = JSON.stringify({
    prescriptionId: data.prescriptionId,
    clinicName: data.clinicName,
    tagline: data.tagline,
    primaryColor: data.primaryColor,
    accentColor: data.accentColor,
    clinicAddress: data.clinicAddress ?? null,
    clinicCity: data.clinicCity ?? null,
    clinicPhone: data.clinicPhone ?? null,
    patientName: data.patientName,
    patientEmail: data.patientEmail ?? null,
    patientDateOfBirth: data.patientDateOfBirth?.toISOString() ?? null,
    patientSex: data.patientSex ?? null,
    title: data.title,
    validityDays: data.validityDays ?? null,
    validUntil: data.validUntil?.toISOString() ?? null,
    durationLabel: data.durationLabel ?? null,
    generalNotes: data.generalNotes ?? null,
    items: data.items,
    professionalName: data.professionalName ?? null,
    professionalCrn: data.professionalCrn ?? null,
    issuedAt: data.issuedAt.toISOString(),
  });
  return createHash("sha256").update(fingerprint).digest("hex").slice(0, 20);
}

function prescriptionPdfCacheDir(): string {
  return path.resolve(uploadRoot(), ".cache", "prescriptions");
}

function sanitizeId(id: string): string {
  return id.replace(/[^a-zA-Z0-9_-]/g, "").slice(0, 48) || "prescription";
}

export async function getOrRenderPrescriptionPdf(
  data: PdfPrescriptionData,
  renderer: (input: PdfPrescriptionData) => Promise<Buffer> = renderPrescriptionPdfBuffer,
): Promise<CachedPrescriptionPdfResult> {
  const safeId = sanitizeId(data.prescriptionId);
  const hash = computePrescriptionPdfHash(data);
  const etag = `"prescription-pdf-${safeId}-${hash}"`;
  const dir = prescriptionPdfCacheDir();
  const targetFile = path.resolve(dir, `${safeId}-${hash}.pdf`);
  if (!targetFile.startsWith(`${dir}${path.sep}`)) {
    throw new Error("Caminho de cache PDF inválido");
  }

  try {
    const existing = await stat(targetFile);
    if (existing.size > 0) {
      return {
        filePath: targetFile,
        size: existing.size,
        etag,
        hash,
        fromCache: true,
      };
    }
  } catch {
    // Cache miss
  }

  const inflight = inFlightPrescriptionPdfs.get(targetFile);
  if (inflight) return inflight;

  const renderPromise = (async (): Promise<CachedPrescriptionPdfResult> => {
    const buffer = await withConcurrencySlot(() => renderer(data));
    await mkdir(dir, { recursive: true });
    const tmpFile = `${targetFile}.${randomBytes(4).toString("hex")}.tmp`;
    try {
      await writeFile(tmpFile, buffer, { mode: 0o600 });
      await chmod(tmpFile, 0o600).catch(() => null);
      await rename(tmpFile, targetFile);
      void cleanupOldPrescriptionPdfs(dir, safeId, path.basename(targetFile));
      return {
        filePath: targetFile,
        size: buffer.length,
        etag,
        hash,
        fromCache: false,
      };
    } catch (err) {
      await unlink(tmpFile).catch(() => null);
      throw err;
    }
  })();

  inFlightPrescriptionPdfs.set(targetFile, renderPromise);
  try {
    return await renderPromise;
  } finally {
    inFlightPrescriptionPdfs.delete(targetFile);
  }
}

async function cleanupOldPrescriptionPdfs(
  dir: string,
  safeId: string,
  keepBasename: string,
): Promise<void> {
  try {
    const entries = await readdir(dir);
    const prefix = `${safeId}-`;
    await Promise.all(
      entries
        .filter((name) => name.startsWith(prefix) && name.endsWith(".pdf") && name !== keepBasename)
        .map((name) => unlink(path.join(dir, name)).catch(() => null)),
    );
  } catch {
    // ignore cleanup failures
  }
}
