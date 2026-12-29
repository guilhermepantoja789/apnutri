import { createHash, randomBytes } from "crypto";
import { chmod, mkdir, readdir, rename, stat, unlink, writeFile } from "fs/promises";
import path from "path";
import { uploadRoot } from "./uploads";
import {
  renderConsolidatedMealPlanPdfBuffer,
  renderMealPlanPdfBuffer,
  type PdfConsolidatedMealPlanData,
  type PdfMealPlanData,
} from "./meal-plan-pdf";

export interface CachedPdfResult {
  filePath: string;
  size: number;
  etag: string;
  hash: string;
  fromCache: boolean;
}

const DEFAULT_MAX_PDF_CONCURRENCY = 2;

function getMaxPdfConcurrency(): number {
  const parsed = Number.parseInt(process.env.PDF_MAX_CONCURRENCY || "", 10);
  return Number.isFinite(parsed) && parsed >= 1 && parsed <= 8 ? parsed : DEFAULT_MAX_PDF_CONCURRENCY;
}

let activeRenders = 0;
const waitQueue: Array<() => void> = [];
const inFlightPdfs = new Map<string, Promise<CachedPdfResult>>();

async function withPdfConcurrencySlot<T>(fn: () => Promise<T>): Promise<T> {
  const maxConcurrency = getMaxPdfConcurrency();
  if (activeRenders >= maxConcurrency) {
    await new Promise<void>((resolve) => {
      waitQueue.push(resolve);
    });
  }
  activeRenders += 1;
  try {
    return await fn();
  } finally {
    activeRenders -= 1;
    const next = waitQueue.shift();
    if (next) next();
  }
}

export function computeMealPlanPdfHash(planId: string, data: PdfMealPlanData): string {
  const fingerprint = JSON.stringify({
    planId,
    updatedAt: data.createdAt.toISOString(),
    clinicName: data.clinicName,
    tagline: data.tagline,
    primaryColor: data.primaryColor,
    accentColor: data.accentColor,
    patientName: data.patientName,
    title: data.title,
    variantLabel: data.variantLabel ?? null,
    weekdays: data.weekdays ?? [],
    notes: data.notes ?? null,
    waterMl: data.waterMl ?? null,
    targetKcal: data.targetKcal ?? null,
    targetProteinG: data.targetProteinG ?? null,
    targetCarbsG: data.targetCarbsG ?? null,
    targetFatG: data.targetFatG ?? null,
    recipesCount: data.recipes?.length ?? 0,
    mealsCount: data.meals.length,
    itemsSignature: data.meals.map((m) =>
      m.items.map((it) => `${it.mode || "Q"}:${it.quantity}:${it.grams}:${it.substitutionGroup?.id || ""}:${it.qualitativeText || ""}`),
    ),
  });
  return createHash("sha256").update(fingerprint).digest("hex").slice(0, 20);
}

export function computeConsolidatedMealPlanPdfHash(
  patientId: string,
  data: PdfConsolidatedMealPlanData,
): string {
  const fingerprint = JSON.stringify({
    patientId,
    updatedAt: data.createdAt.toISOString(),
    clinicName: data.clinicName,
    tagline: data.tagline,
    primaryColor: data.primaryColor,
    accentColor: data.accentColor,
    patientName: data.patientName,
    variants: data.variants.map((v) => ({
      id: v.id,
      title: v.title,
      variantLabel: v.variantLabel ?? null,
      weekdays: v.weekdays ?? [],
      days: v.days,
      mealsCount: v.meals.length,
      recipesCount: v.recipes?.length ?? 0,
    })),
  });
  return createHash("sha256").update(fingerprint).digest("hex").slice(0, 20);
}

function pdfCacheDir(): string {
  return path.resolve(uploadRoot(), ".cache", "pdfs");
}

function sanitizePlanId(planId: string): string {
  return planId.replace(/[^a-zA-Z0-9_-]/g, "").slice(0, 48) || "plan";
}

async function getOrRenderCachedPdfFile(
  safeId: string,
  hash: string,
  renderFn: () => Promise<Buffer>,
): Promise<CachedPdfResult> {
  const etag = `"pdf-${safeId}-${hash}"`;
  const dir = pdfCacheDir();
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

  const inflight = inFlightPdfs.get(targetFile);
  if (inflight) {
    return inflight;
  }

  const renderPromise = (async (): Promise<CachedPdfResult> => {
    const buffer = await withPdfConcurrencySlot(renderFn);
    await mkdir(dir, { recursive: true });
    const tmpFile = `${targetFile}.${randomBytes(4).toString("hex")}.tmp`;
    try {
      await writeFile(tmpFile, buffer, { mode: 0o600 });
      await chmod(tmpFile, 0o600).catch(() => null);
      await rename(tmpFile, targetFile);
      void cleanupSupersededPlanPdfs(dir, safeId, path.basename(targetFile));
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

  inFlightPdfs.set(targetFile, renderPromise);
  try {
    return await renderPromise;
  } finally {
    inFlightPdfs.delete(targetFile);
  }
}

/**
 * Returns a cached PDF file on disk for the exact meal plan version hash,
 * or renders it under a strict concurrency semaphore with in-flight coalescing
 * so concurrent requests never block the Event Loop or spike RAM.
 */
export async function getOrRenderMealPlanPdf(
  planId: string,
  data: PdfMealPlanData,
  renderer: (input: PdfMealPlanData) => Promise<Buffer> = renderMealPlanPdfBuffer,
): Promise<CachedPdfResult> {
  const safeId = sanitizePlanId(planId);
  const hash = computeMealPlanPdfHash(safeId, data);
  return getOrRenderCachedPdfFile(safeId, hash, () => renderer(data));
}

export async function getOrRenderConsolidatedMealPlanPdf(
  patientId: string,
  data: PdfConsolidatedMealPlanData,
  renderer: (input: PdfConsolidatedMealPlanData) => Promise<Buffer> = renderConsolidatedMealPlanPdfBuffer,
): Promise<CachedPdfResult> {
  const safeId = `consolidated_${sanitizePlanId(patientId)}`;
  const hash = computeConsolidatedMealPlanPdfHash(patientId, data);
  return getOrRenderCachedPdfFile(safeId, hash, () => renderer(data));
}

async function cleanupSupersededPlanPdfs(dir: string, safeId: string, keepBasename: string): Promise<void> {
  try {
    const entries = await readdir(dir);
    const prefix = `${safeId}-`;
    await Promise.all(
      entries
        .filter((name) => name.startsWith(prefix) && name.endsWith(".pdf") && name !== keepBasename)
        .map((name) => unlink(path.join(dir, name)).catch(() => null)),
    );
  } catch {
    // Ignore cleanup errors
  }
}

export async function invalidateMealPlanPdfCache(planId: string): Promise<void> {
  const safeId = sanitizePlanId(planId);
  const dir = pdfCacheDir();
  try {
    const entries = await readdir(dir);
    const prefix = `${safeId}-`;
    await Promise.all(
      entries
        .filter((name) => name.startsWith(prefix) && name.endsWith(".pdf"))
        .map((name) => unlink(path.join(dir, name)).catch(() => null)),
    );
  } catch {
    // Cache dir may not exist yet
  }
}

export async function invalidateConsolidatedMealPlanPdfCache(patientId: string | null | undefined): Promise<void> {
  if (!patientId) return;
  await invalidateMealPlanPdfCache(`consolidated_${sanitizePlanId(patientId)}`);
}
