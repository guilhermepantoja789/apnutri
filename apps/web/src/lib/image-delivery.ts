import { chmod, mkdir, readdir, readFile, rename, stat, unlink } from "fs/promises";
import path from "path";
import { randomBytes } from "crypto";
import sharp from "sharp";
import {
  type ImageFitMode,
  type ImageWidthPreset,
  OPTIMIZABLE_IMAGE_FOLDERS,
  PREGENERATED_VARIANT_PROFILES,
  RASTER_IMAGE_EXTS,
} from "./image-urls";

export * from "./image-urls";

export function computeWeakEtag(size: number, mtimeMs: number, variantKey = "orig"): string {
  const mtimeHex = Math.floor(mtimeMs).toString(16);
  const sizeHex = Math.max(0, Math.floor(size)).toString(16);
  return `W/"${sizeHex}-${mtimeHex}-${variantKey}"`;
}

export function matchesIfNoneMatch(ifNoneMatchHeader: string | null, etag: string): boolean {
  if (!ifNoneMatchHeader) return false;
  const trimmed = ifNoneMatchHeader.trim();
  if (trimmed === "*") return true;
  const normalize = (tag: string) => tag.trim().replace(/^W\//i, "");
  const target = normalize(etag);
  return trimmed
    .split(",")
    .map((part) => normalize(part))
    .some((candidate) => candidate === target);
}

export interface VariantFileResult {
  filePath: string;
  size: number;
  contentType: string;
  etag: string;
  fromCache: boolean;
}

export interface VariantResult {
  buffer: Buffer;
  contentType: string;
  etag: string;
  fromCache: boolean;
}

export interface EnsureVariantOptions {
  root: string;
  folder: string;
  filename: string;
  ext: string;
  originalPath: string;
  originalSize: number;
  originalMtimeMs: number;
  width: ImageWidthPreset;
  fit: ImageFitMode;
}

const inFlightVariants = new Map<string, Promise<VariantFileResult | null>>();

/**
 * Generates (or locates in disk cache) an optimized WebP variant on disk
 * without buffering full files in JS heap. Uses atomic rename and coalesces
 * concurrent requests for the same variant.
 */
export async function ensureImageVariantFile(
  opts: EnsureVariantOptions,
): Promise<VariantFileResult | null> {
  const { root, folder, filename, ext, originalPath, originalSize, originalMtimeMs, width, fit } = opts;
  if (!OPTIMIZABLE_IMAGE_FOLDERS.has(folder) || !RASTER_IMAGE_EXTS.has(ext)) {
    return null;
  }

  const variantKey = `w${width}-${fit}-webp`;
  const etag = computeWeakEtag(originalSize, originalMtimeMs, variantKey);
  const cacheRoot = path.resolve(root, ".cache");
  const cacheDir = path.resolve(cacheRoot, folder);
  const cacheFile = path.resolve(cacheDir, `${filename}.${variantKey}.webp`);
  if (!cacheFile.startsWith(`${cacheRoot}${path.sep}`)) {
    return null;
  }

  try {
    const cachedStat = await stat(cacheFile);
    if (cachedStat.mtimeMs >= originalMtimeMs && cachedStat.size > 0) {
      return {
        filePath: cacheFile,
        size: cachedStat.size,
        contentType: "image/webp",
        etag,
        fromCache: true,
      };
    }
  } catch {
    // Cache miss — generate below
  }

  const inflight = inFlightVariants.get(cacheFile);
  if (inflight) {
    return inflight;
  }

  const generationPromise = (async (): Promise<VariantFileResult | null> => {
    const tmpFile = `${cacheFile}.${randomBytes(4).toString("hex")}.tmp`;
    try {
      await mkdir(cacheDir, { recursive: true });
      let pipeline = sharp(originalPath, { failOn: "error" }).rotate();
      if (fit === "cover") {
        pipeline = pipeline.resize(width, width, { fit: "cover", withoutEnlargement: true });
      } else {
        pipeline = pipeline.resize(width, undefined, { fit: "inside", withoutEnlargement: true });
      }

      const info = await pipeline.webp({ quality: 80, effort: 4 }).toFile(tmpFile);
      const fileMode = folder === "brand" ? 0o644 : 0o600;
      await chmod(tmpFile, fileMode).catch(() => null);
      await rename(tmpFile, cacheFile);

      return {
        filePath: cacheFile,
        size: info.size,
        contentType: "image/webp",
        etag,
        fromCache: false,
      };
    } catch {
      await unlink(tmpFile).catch(() => null);
      return null;
    }
  })();

  inFlightVariants.set(cacheFile, generationPromise);
  try {
    return await generationPromise;
  } finally {
    inFlightVariants.delete(cacheFile);
  }
}

/**
 * Generates (or loads from disk cache) an optimized WebP variant as a Buffer.
 * Prefer `ensureImageVariantFile` + streaming in HTTP routes to avoid RAM buffering.
 */
export async function getOrCreateImageVariant(
  opts: EnsureVariantOptions,
): Promise<VariantResult | null> {
  const fileResult = await ensureImageVariantFile(opts);
  if (!fileResult) return null;
  try {
    const buffer = await readFile(fileResult.filePath);
    return {
      buffer,
      contentType: fileResult.contentType,
      etag: fileResult.etag,
      fromCache: fileResult.fromCache,
    };
  } catch {
    return null;
  }
}

/**
 * Pre-generates standard thumb (400px) and medium (800px) WebP variants on upload
 * so feed, community, diary and chat images are immediately ready to stream.
 */
export async function pregenerateImageVariants(opts: {
  root: string;
  folder: string;
  filename: string;
  ext: string;
  originalPath: string;
}): Promise<VariantFileResult[]> {
  const { root, folder, filename, ext, originalPath } = opts;
  if (!OPTIMIZABLE_IMAGE_FOLDERS.has(folder) || !RASTER_IMAGE_EXTS.has(ext)) {
    return [];
  }

  let originalStat;
  try {
    originalStat = await stat(originalPath);
  } catch {
    return [];
  }

  const results: VariantFileResult[] = [];
  for (const profile of PREGENERATED_VARIANT_PROFILES) {
    const generated = await ensureImageVariantFile({
      root,
      folder,
      filename,
      ext,
      originalPath,
      originalSize: originalStat.size,
      originalMtimeMs: originalStat.mtimeMs,
      width: profile.width,
      fit: profile.fit,
    });
    if (generated) {
      results.push(generated);
    }
  }
  return results;
}

export async function deleteCachedImageVariants(
  root: string,
  folder: string,
  filename: string,
): Promise<void> {
  const cacheRoot = path.resolve(root, ".cache");
  const cacheDir = path.resolve(cacheRoot, folder);
  if (!cacheDir.startsWith(`${cacheRoot}${path.sep}`)) return;
  try {
    const entries = await readdir(cacheDir);
    const prefix = `${filename}.w`;
    await Promise.all(
      entries
        .filter((entry) => entry.startsWith(prefix))
        .map((entry) => unlink(path.join(cacheDir, entry)).catch(() => null)),
    );
  } catch {
    // Cache dir may not exist yet
  }
}
