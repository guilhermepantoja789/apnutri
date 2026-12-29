import React from "react";
import { Document, Page, Text, View, StyleSheet, renderToBuffer } from "@react-pdf/renderer";
import { createHash, randomBytes } from "crypto";
import { chmod, mkdir, readdir, rename, stat, unlink, writeFile } from "fs/promises";
import path from "path";
import type { LabExamOrderItem } from "@apnutri/nutrition";
import { uploadRoot } from "./uploads";

export interface PdfLabExamOrderData {
  orderId: string;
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
  clinicalIndication?: string | null;
  items: LabExamOrderItem[];
  professionalName?: string | null;
  professionalCrn?: string | null;
  issuedAt: Date;
}

export interface CachedLabOrderPdfResult {
  filePath: string;
  size: number;
  etag: string;
  hash: string;
  fromCache: boolean;
}

const MAX_ORDER_PDF_CONCURRENCY = 2;
let activeOrderPdfRenders = 0;
const orderPdfWaitQueue: Array<() => void> = [];
const inFlightOrderPdfs = new Map<string, Promise<CachedLabOrderPdfResult>>();

async function withConcurrencySlot<T>(fn: () => Promise<T>): Promise<T> {
  if (activeOrderPdfRenders >= MAX_ORDER_PDF_CONCURRENCY) {
    await new Promise<void>((resolve) => {
      orderPdfWaitQueue.push(resolve);
    });
  }
  activeOrderPdfRenders += 1;
  try {
    return await fn();
  } finally {
    activeOrderPdfRenders -= 1;
    const next = orderPdfWaitQueue.shift();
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

function computeAgeLabel(dob?: Date | null): string | null {
  if (!dob) return null;
  const age = Math.floor((Date.now() - dob.getTime()) / (365.25 * 86400_000));
  if (!Number.isFinite(age) || age < 0 || age > 130) return null;
  return `${age} anos`;
}

export async function renderLabExamOrderPdfBuffer(data: PdfLabExamOrderData): Promise<Buffer> {
  const brand = data.primaryColor || "#3F6B4B";
  const accent = data.accentColor || "#C4785A";

  const styles = StyleSheet.create({
    page: {
      paddingTop: 30,
      paddingBottom: 56,
      paddingHorizontal: 32,
      fontSize: 10,
      fontFamily: "Helvetica",
      color: "#1C2B24",
    },
    header: {
      borderBottom: `2 solid ${brand}`,
      paddingBottom: 12,
      marginBottom: 16,
    },
    clinic: { fontSize: 18, fontWeight: "bold", color: brand },
    tagline: { fontSize: 9, color: "#5C6B63", marginTop: 2 },
    clinicMeta: { fontSize: 8.5, color: "#5C6B63", marginTop: 4 },
    docBadgeRow: {
      flexDirection: "row",
      justifyContent: "space-between",
      alignItems: "center",
      marginTop: 10,
    },
    docHeading: { fontSize: 13.5, fontWeight: "bold", color: "#1C2B24" },
    issueDate: { fontSize: 9, color: "#5C6B63" },
    patientCard: {
      backgroundColor: "#F6F1E7",
      borderRadius: 6,
      padding: 11,
      marginBottom: 14,
      border: "1 solid #E5DFD3",
    },
    patientTitle: {
      fontSize: 8,
      fontWeight: "bold",
      color: brand,
      textTransform: "uppercase",
      marginBottom: 4,
    },
    patientName: { fontSize: 12, fontWeight: "bold", color: "#1C2B24" },
    patientSub: { fontSize: 9, color: "#5C6B63", marginTop: 3 },
    indicationBox: {
      marginBottom: 14,
      padding: 10,
      borderLeft: `3 solid ${accent}`,
      backgroundColor: "#FFFCF7",
      borderTop: "1 solid #EEE8DC",
      borderRight: "1 solid #EEE8DC",
      borderBottom: "1 solid #EEE8DC",
    },
    indicationLabel: {
      fontSize: 8,
      fontWeight: "bold",
      color: accent,
      textTransform: "uppercase",
      marginBottom: 3,
    },
    indicationBody: { fontSize: 9.5, lineHeight: 1.45, color: "#1C2B24" },
    sectionTitle: {
      fontSize: 11,
      fontWeight: "bold",
      color: brand,
      marginBottom: 8,
      paddingBottom: 4,
      borderBottom: `1 solid ${brand}`,
    },
    categoryTitle: {
      fontSize: 9,
      fontWeight: "bold",
      color: accent,
      marginTop: 8,
      marginBottom: 4,
      textTransform: "uppercase",
    },
    examRow: {
      flexDirection: "row",
      alignItems: "flex-start",
      marginBottom: 5,
      paddingLeft: 4,
    },
    examIndex: {
      width: 20,
      fontSize: 9.5,
      fontWeight: "bold",
      color: brand,
    },
    examTextWrap: { flex: 1 },
    examName: { fontSize: 10, color: "#1C2B24" },
    examNote: { fontSize: 8.5, color: "#5C6B63", marginTop: 1 },
    signatureSection: {
      marginTop: 28,
      paddingTop: 16,
      alignItems: "center",
    },
    signatureLine: {
      width: 220,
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

  // Group items by category preserving insertion order
  const grouped = new Map<string, LabExamOrderItem[]>();
  for (const item of data.items) {
    const cat = item.category?.trim() || "Exames Solicitados";
    const bucket = grouped.get(cat) || [];
    bucket.push(item);
    grouped.set(cat, bucket);
  }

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

  let runningIndex = 0;

  const doc = (
    <Document
      title={data.title}
      author={data.professionalName || data.clinicName}
      subject="Pedido de Exames Laboratoriais"
    >
      <Page size="A4" style={styles.page}>
        <View style={styles.header}>
          <Text style={styles.clinic}>{data.clinicName}</Text>
          {data.tagline ? <Text style={styles.tagline}>{data.tagline}</Text> : null}
          {clinicContactParts.length > 0 ? (
            <Text style={styles.clinicMeta}>{clinicContactParts.join(" · ")}</Text>
          ) : null}
          <View style={styles.docBadgeRow}>
            <Text style={styles.docHeading}>{data.title || "Solicitação de Exames Laboratoriais"}</Text>
            <Text style={styles.issueDate}>Data: {formatDatePtBr(data.issuedAt)}</Text>
          </View>
        </View>

        <View style={styles.patientCard}>
          <Text style={styles.patientTitle}>Identificação do Paciente</Text>
          <Text style={styles.patientName}>{data.patientName}</Text>
          {patientDetails.length > 0 ? (
            <Text style={styles.patientSub}>{patientDetails.join(" · ")}</Text>
          ) : null}
        </View>

        {data.clinicalIndication?.trim() ? (
          <View style={styles.indicationBox}>
            <Text style={styles.indicationLabel}>Indicação Clínica / Justificativa</Text>
            <Text style={styles.indicationBody}>{data.clinicalIndication.trim()}</Text>
          </View>
        ) : null}

        <View>
          <Text style={styles.sectionTitle}>
            Solicitação de Exames Laboratoriais ({data.items.length}{" "}
            {data.items.length === 1 ? "item" : "itens"})
          </Text>
          {Array.from(grouped.entries()).map(([category, items]) => (
            <View key={category} wrap={false}>
              {grouped.size > 1 ? <Text style={styles.categoryTitle}>{category}</Text> : null}
              {items.map((item, idx) => {
                runningIndex += 1;
                const label = item.acronym && !item.name.includes(item.acronym)
                  ? `${item.name} (${item.acronym})`
                  : item.name;
                return (
                  <View key={`${category}-${idx}`} style={styles.examRow}>
                    <Text style={styles.examIndex}>{String(runningIndex).padStart(2, "0")}.</Text>
                    <View style={styles.examTextWrap}>
                      <Text style={styles.examName}>{label}</Text>
                      {item.note ? <Text style={styles.examNote}>Obs.: {item.note}</Text> : null}
                    </View>
                  </View>
                );
              })}
            </View>
          ))}
        </View>

        <View style={styles.signatureSection} wrap={false}>
          <View style={styles.signatureLine} />
          <Text style={styles.profName}>{data.professionalName || "Nutricionista Responsável"}</Text>
          {data.professionalCrn ? <Text style={styles.profCrn}>CRN: {data.professionalCrn}</Text> : null}
          <Text style={styles.profRole}>
            Nutrição Clínica · Solicitação emitida em {formatDatePtBr(data.issuedAt)}
          </Text>
        </View>

        <View style={styles.footer} fixed>
          <Text>{data.clinicName} · Pedido de exames laboratoriais</Text>
          <Text>
            {data.professionalCrn ? `CRN ${data.professionalCrn}` : "Solicitação conforme Lei 8.234/91"}
          </Text>
        </View>
      </Page>
    </Document>
  );

  return Buffer.from(await renderToBuffer(doc));
}

export function computeLabOrderPdfHash(data: PdfLabExamOrderData): string {
  const fingerprint = JSON.stringify({
    orderId: data.orderId,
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
    clinicalIndication: data.clinicalIndication ?? null,
    items: data.items,
    professionalName: data.professionalName ?? null,
    professionalCrn: data.professionalCrn ?? null,
    issuedAt: data.issuedAt.toISOString(),
  });
  return createHash("sha256").update(fingerprint).digest("hex").slice(0, 20);
}

function orderPdfCacheDir(): string {
  return path.resolve(uploadRoot(), ".cache", "lab-orders");
}

function sanitizeId(id: string): string {
  return id.replace(/[^a-zA-Z0-9_-]/g, "").slice(0, 48) || "order";
}

export async function getOrRenderLabOrderPdf(
  data: PdfLabExamOrderData,
  renderer: (input: PdfLabExamOrderData) => Promise<Buffer> = renderLabExamOrderPdfBuffer,
): Promise<CachedLabOrderPdfResult> {
  const safeId = sanitizeId(data.orderId);
  const hash = computeLabOrderPdfHash(data);
  const etag = `"lab-order-pdf-${safeId}-${hash}"`;
  const dir = orderPdfCacheDir();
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

  const inflight = inFlightOrderPdfs.get(targetFile);
  if (inflight) return inflight;

  const renderPromise = (async (): Promise<CachedLabOrderPdfResult> => {
    const buffer = await withConcurrencySlot(() => renderer(data));
    await mkdir(dir, { recursive: true });
    const tmpFile = `${targetFile}.${randomBytes(4).toString("hex")}.tmp`;
    try {
      await writeFile(tmpFile, buffer, { mode: 0o600 });
      await chmod(tmpFile, 0o600).catch(() => null);
      await rename(tmpFile, targetFile);
      void cleanupOldOrderPdfs(dir, safeId, path.basename(targetFile));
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

  inFlightOrderPdfs.set(targetFile, renderPromise);
  try {
    return await renderPromise;
  } finally {
    inFlightOrderPdfs.delete(targetFile);
  }
}

async function cleanupOldOrderPdfs(dir: string, safeId: string, keepBasename: string): Promise<void> {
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
