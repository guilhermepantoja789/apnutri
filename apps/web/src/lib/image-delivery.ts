import { mkdir, readdir, readFile, stat, unlink, writeFile } from "fs/promises";
import path from "path";
import sharp from "sharp";
import {
  type ImageFitMode,
  type ImageWidthPreset,
  OPTIMIZABLE_IMAGE_FOLDERS,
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

export interface VariantResult {
  buffer: Buffer;
  contentType: string;
  etag: string;
  fromCache: boolean;
}

/**
 * Generates (or loads from disk cache) an optimized WebP variant for an image
 * inside an allowed folder. Cache lives under `<uploadRoot>/.cache/<folder>/`.
 */
export async function getOrCreateImageVariant(opts: {
  root: string;
  folder: string;
  filename: string;
  ext: string;
  originalPath: string;
  originalSize: number;
  originalMtimeMs: number;
  width: ImageWidthPreset;
  fit: ImageFitMode;
}): Promise<VariantResult | null> {
  const { root, folder, filename, ext, originalPath, originalSize, originalMtimeMs, width, fit } = opts;
  if (!OPTIMIZABLE_IMAGE_FOLDERS.has(folder) || !RASTER_IMAGE_EXTS.has(ext)) {
    return null;
  }

  const variantKey = `w${width}-${fit}-webp`;
  const etag = computeWeakEtag(originalSize, originalMtimeMs, variantKey);
  const cacheDir = path.resolve(root, ".cache", folder);
  const cacheFile = path.resolve(cacheDir, `${filename}.${variantKey}.webp`);
  if (!cacheFile.startsWith(`${path.resolve(root, ".cache")}${path.sep}`)) {
    return null;
  }

  try {
    const cachedStat = await stat(cacheFile);
    if (cachedStat.mtimeMs >= originalMtimeMs && cachedStat.size > 0) {
      const buf = await readFile(cacheFile);
      return { buffer: buf, contentType: "image/webp", etag, fromCache: true };
    }
  } catch {
    // Cache miss — generate below
  }

  try {
    const raw = await readFile(originalPath);
    let pipeline = sharp(raw, { failOn: "error" }).rotate();
    if (fit === "cover") {
      pipeline = pipeline.resize(width, width, { fit: "cover", withoutEnlargement: true });
    } else {
      pipeline = pipeline.resize(width, undefined, { fit: "inside", withoutEnlargement: true });
    }
    const outputBuf = await pipeline.webp({ quality: 82, effort: 4 }).toBuffer();

    await mkdir(cacheDir, { recursive: true });
    const fileMode = folder === "brand" ? 0o644 : 0o600;
    await writeFile(cacheFile, outputBuf, { mode: fileMode }).catch(() => null);

    return { buffer: outputBuf, contentType: "image/webp", etag, fromCache: false };
  } catch {
    return null;
  }
}

export async function deleteCachedImageVariants(
  root: string,
  folder: string,
  filename: string,
): Promise<void> {
  const cacheDir = path.resolve(root, ".cache", folder);
  if (!cacheDir.startsWith(`${path.resolve(root, ".cache")}${path.sep}`)) return;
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
