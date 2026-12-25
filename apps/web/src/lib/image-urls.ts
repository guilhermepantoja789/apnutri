export const IMAGE_WIDTH_PRESETS = [96, 200, 400, 800, 1200] as const;
export type ImageWidthPreset = (typeof IMAGE_WIDTH_PRESETS)[number];
export type ImageFitMode = "cover" | "inside";

export const PREGENERATED_VARIANT_PROFILES: ReadonlyArray<{
  width: ImageWidthPreset;
  fit: ImageFitMode;
}> = [
  { width: 400, fit: "inside" },
  { width: 400, fit: "cover" },
  { width: 800, fit: "inside" },
];

export const OPTIMIZABLE_IMAGE_FOLDERS: ReadonlySet<string> = new Set([
  "foods",
  "feed",
  "vitrine",
  "meals",
  "brand",
  "community",
  "chat-media",
]);

export const RASTER_IMAGE_EXTS: ReadonlySet<string> = new Set([
  "png",
  "jpg",
  "jpeg",
  "webp",
]);

const OPTIMIZABLE_API_FILE_RE =
  /^\/api\/files\/(foods|feed|vitrine|meals|brand|community|chat-media)\/([a-f0-9]{24}\.(?:png|jpe?g|webp))(?:\?.*)?$/i;

/**
 * Snaps a requested width to the nearest safe whitelist preset to avoid
 * unbounded variant generation (DoS protection). Returns null when invalid.
 */
export function normalizeImageWidth(raw: string | number | null | undefined): ImageWidthPreset | null {
  if (raw === null || raw === undefined || raw === "") return null;
  const num = typeof raw === "number" ? raw : Number.parseInt(String(raw), 10);
  if (!Number.isFinite(num) || num <= 0) return null;
  for (const preset of IMAGE_WIDTH_PRESETS) {
    if (num <= preset) return preset;
  }
  return IMAGE_WIDTH_PRESETS[IMAGE_WIDTH_PRESETS.length - 1];
}

export function normalizeImageFit(raw: string | null | undefined): ImageFitMode {
  return raw === "cover" ? "cover" : "inside";
}

export function isOptimizableImagePath(src: string | null | undefined): boolean {
  if (!src) return false;
  return OPTIMIZABLE_API_FILE_RE.test(src.trim());
}

/**
 * Rewrites internal `/api/files/(foods|feed|meals|brand)/...` URLs to request
 * an optimized WebP variant at a safe preset width. Leaves other URLs intact.
 */
export function buildOptimizedImageUrl(
  src: string,
  opts: { width: ImageWidthPreset; fit?: ImageFitMode },
): string {
  const trimmed = src.trim();
  if (!OPTIMIZABLE_API_FILE_RE.test(trimmed)) return trimmed;
  const [basePath, existingQuery] = trimmed.split("?");
  const params = new URLSearchParams(existingQuery || "");
  params.set("w", String(opts.width));
  if (opts.fit && opts.fit !== "inside") {
    params.set("fit", opts.fit);
  } else {
    params.delete("fit");
  }
  return `${basePath}?${params.toString()}`;
}

/**
 * Produces a 1x / 2x srcSet for HiDPI screens when the source is an optimizable
 * internal image path. Returns undefined for external/static URLs.
 */
export function buildOptimizedSrcSet(
  src: string,
  baseWidth: ImageWidthPreset,
  fit: ImageFitMode = "inside",
): string | undefined {
  if (!isOptimizableImagePath(src)) return undefined;
  const retinaWidth = normalizeImageWidth(baseWidth * 2) ?? baseWidth;
  const url1x = buildOptimizedImageUrl(src, { width: baseWidth, fit });
  if (retinaWidth === baseWidth) return undefined;
  const url2x = buildOptimizedImageUrl(src, { width: retinaWidth, fit });
  return `${url1x} 1x, ${url2x} 2x`;
}

/**
 * Returns a LGPD-conscious Cache-Control header calibrated per upload folder.
 * Clinical documents (plans, bia-reports, proofs, chat-media, chat-audio) stay
 * strictly `private, no-store`.
 */
export function getCacheControlForFolder(folder: string): string {
  switch (folder) {
    case "brand":
      return "public, max-age=86400, stale-while-revalidate=604800";
    case "foods":
    case "feed":
    case "vitrine":
    case "community":
      // Random 24-hex filenames are content-addressed/immutable once uploaded
      return "private, max-age=604800, immutable";
    case "meals":
      return "private, max-age=3600, must-revalidate";
    default:
      return "private, no-store";
  }
}
