import { mkdir, unlink, writeFile } from "fs/promises";
import path from "path";
import { randomBytes } from "crypto";
import sharp from "sharp";
import {
  deleteCachedImageVariants,
  OPTIMIZABLE_IMAGE_FOLDERS,
  pregenerateImageVariants,
} from "./image-delivery";

export const MAX_UPLOAD_BYTES = 12 * 1024 * 1024; // 12 MB
export const DEFAULT_MAX_IMAGE_DIMENSION = 1920;
export const DEFAULT_IMAGE_QUALITY = 80;

export function uploadRoot() {
  return process.env.UPLOAD_DIR || path.join(process.cwd(), "uploads");
}

const ALLOWED_EXT = new Set([
  "png",
  "jpg",
  "jpeg",
  "webp",
  "pdf",
  "heic",
  "csv",
  "webm",
  "ogg",
  "mp4",
  "m4a",
  "mp3",
  "wav",
  "aac",
]);

const MIME_TO_EXT: Record<string, string> = {
  "image/png": "png",
  "image/jpeg": "jpg",
  "image/jpg": "jpg",
  "image/webp": "webp",
  "image/heic": "heic",
  "application/pdf": "pdf",
  "text/csv": "csv",
  "audio/mp4": "m4a",
  "audio/x-m4a": "m4a",
  "audio/m4a": "m4a",
  "audio/aac": "aac",
  "audio/mpeg": "mp3",
  "audio/mp3": "mp3",
  "audio/wav": "wav",
  "audio/wave": "wav",
  "audio/x-wav": "wav",
  "audio/ogg": "ogg",
  "audio/webm": "webm",
  "video/webm": "webm",
  "video/mp4": "mp4",
};

const RASTER_STRIP_EXIF = new Set(["png", "jpg", "jpeg", "webp"]);

export function matchesMagicBytes(buf: Buffer, ext: string): boolean {
  if (buf.length < 4) return ext === "csv" && buf.length > 0;
  switch (ext) {
    case "png":
      return buf.length >= 8 && buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47;
    case "jpg":
    case "jpeg":
      return buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff;
    case "webp":
      return buf.length >= 12 && buf.subarray(0, 4).toString("ascii") === "RIFF" && buf.subarray(8, 12).toString("ascii") === "WEBP";
    case "pdf":
      return buf.subarray(0, 5).toString("ascii") === "%PDF-";
    case "ogg":
      return buf.subarray(0, 4).toString("ascii") === "OggS";
    case "webm":
      return buf[0] === 0x1a && buf[1] === 0x45 && buf[2] === 0xdf && buf[3] === 0xa3;
    case "wav":
      return buf.length >= 12 && buf.subarray(0, 4).toString("ascii") === "RIFF" && buf.subarray(8, 12).toString("ascii") === "WAVE";
    case "aac":
      return (
        (buf[0] === 0xff && (buf[1] & 0xf0) === 0xf0) ||
        (buf.length >= 12 && buf.subarray(4, 8).toString("ascii") === "ftyp")
      );
    case "mp3":
      return (
        buf.subarray(0, 3).toString("ascii") === "ID3" ||
        (buf[0] === 0xff && (buf[1] & 0xe0) === 0xe0)
      );
    case "mp4":
    case "m4a":
    case "heic":
      return buf.length >= 12 && buf.subarray(4, 8).toString("ascii") === "ftyp";
    case "csv": {
      // Reject binary NUL bytes and HTML/script tags at start
      const sample = buf.subarray(0, Math.min(buf.length, 4096));
      if (sample.includes(0x00)) return false;
      const head = sample.toString("utf8").trimStart().toLowerCase();
      return !head.startsWith("<!doctype") && !head.startsWith("<html") && !head.startsWith("<script");
    }
    default:
      return false;
  }
}

export interface SaveUploadOptions {
  allowedExts?: ReadonlySet<string>;
  maxBytes?: number;
  pregenerateVariants?: boolean;
  resize?: {
    width: number;
    height: number;
    fit?: "cover" | "inside";
    format?: "webp" | "jpeg" | "png";
    quality?: number;
  };
}

export async function saveUpload(file: File, folder: string, opts: SaveUploadOptions = {}) {
  const maxBytes = opts.maxBytes ?? MAX_UPLOAD_BYTES;
  // Check declared size BEFORE buffering into RAM to mitigate memory-exhaustion DoS
  if (typeof file.size === "number" && file.size > maxBytes) {
    throw new Error(`Arquivo maior que ${Math.round(maxBytes / (1024 * 1024))} MB`);
  }
  const buf = Buffer.from(await file.arrayBuffer());
  if (buf.length === 0) throw new Error("Arquivo vazio");
  if (buf.length > maxBytes) {
    throw new Error(`Arquivo maior que ${Math.round(maxBytes / (1024 * 1024))} MB`);
  }
  const baseMime = (file.type || "").split(";")[0].trim().toLowerCase();
  const extFromMime = MIME_TO_EXT[baseMime] || (baseMime.split("/").pop() || "").replace(/[^a-z0-9]/g, "");
  const extFromName = (file.name.split(".").pop() || "").toLowerCase().replace(/[^a-z0-9]/g, "");
  const allowed = opts.allowedExts ?? ALLOWED_EXT;
  // For audio uploads, trust the actual MIME type first so iOS MP4 recordings are never saved as .webm
  const preferred = baseMime.startsWith("audio/") ? [extFromMime, extFromName] : [extFromName, extFromMime];
  const ext = preferred.find((candidate) => ALLOWED_EXT.has(candidate) && allowed.has(candidate)) || "";
  if (!ext || !ALLOWED_EXT.has(ext) || !allowed.has(ext)) {
    throw new Error("Tipo de arquivo não permitido");
  }

  const safeFolder = folder.replace(/[^a-zA-Z0-9_-]/g, "");
  const isOptimizableRaster = OPTIMIZABLE_IMAGE_FOLDERS.has(safeFolder) && RASTER_STRIP_EXIF.has(ext);
  const resolvedOpts: SaveUploadOptions = {
    ...opts,
    pregenerateVariants: opts.pregenerateVariants ?? isOptimizableRaster,
    resize:
      opts.resize ??
      (isOptimizableRaster
        ? {
            width: DEFAULT_MAX_IMAGE_DIMENSION,
            height: DEFAULT_MAX_IMAGE_DIMENSION,
            fit: "inside",
            format: "webp",
            quality: DEFAULT_IMAGE_QUALITY,
          }
        : undefined),
  };

  return saveBufferUpload(buf, ext, folder, resolvedOpts);
}

export async function saveBufferUpload(
  buf: Buffer,
  ext: string,
  folder: string,
  opts: SaveUploadOptions = {},
) {
  const maxBytes = opts.maxBytes ?? MAX_UPLOAD_BYTES;
  if (buf.length === 0) throw new Error("Arquivo vazio");
  if (buf.length > maxBytes) {
    throw new Error(`Arquivo maior que ${Math.round(maxBytes / (1024 * 1024))} MB`);
  }

  const safeExt = ext.toLowerCase().replace(/[^a-z0-9]/g, "") || "bin";
  const allowed = opts.allowedExts ?? ALLOWED_EXT;
  if (!ALLOWED_EXT.has(safeExt) || !allowed.has(safeExt)) {
    throw new Error("Tipo de arquivo não permitido");
  }
  if (!matchesMagicBytes(buf, safeExt)) {
    throw new Error("Conteúdo do arquivo não corresponde ao tipo declarado");
  }

  let outputBuf = buf;
  let outputExt = safeExt;
  // Strip EXIF/GPS metadata from raster images (LGPD privacy) while preserving orientation
  // and enforcing a safe maximum resolution cap (1920px) to prevent RAM/storage bloat.
  if (RASTER_STRIP_EXIF.has(safeExt)) {
    try {
      let pipeline = sharp(buf, { failOn: "error" }).rotate();
      if (opts.resize) {
        pipeline = pipeline.resize(opts.resize.width, opts.resize.height, {
          fit: opts.resize.fit ?? "cover",
          withoutEnlargement: true,
        });
      } else {
        pipeline = pipeline.resize(DEFAULT_MAX_IMAGE_DIMENSION, DEFAULT_MAX_IMAGE_DIMENSION, {
          fit: "inside",
          withoutEnlargement: true,
        });
      }
      const targetFormat = opts.resize?.format ?? (safeExt === "png" ? "png" : safeExt === "webp" ? "webp" : "jpeg");
      const quality = opts.resize?.quality ?? DEFAULT_IMAGE_QUALITY;
      if (targetFormat === "png") {
        outputBuf = await pipeline.png({ compressionLevel: 8 }).toBuffer();
        outputExt = "png";
      } else if (targetFormat === "webp") {
        outputBuf = await pipeline.webp({ quality, effort: 4 }).toBuffer();
        outputExt = "webp";
      } else {
        outputBuf = await pipeline.jpeg({ quality, mozjpeg: true }).toBuffer();
        outputExt = "jpg";
      }
    } catch {
      throw new Error("Imagem inválida ou corrompida");
    }
  }

  const safeFolder = folder.replace(/[^a-zA-Z0-9_-]/g, "");
  if (!safeFolder) throw new Error("Diretório de upload inválido");
  const name = `${randomBytes(12).toString("hex")}.${outputExt}`;
  const root = path.resolve(uploadRoot());
  const dir = path.join(root, safeFolder);
  const fullPath = path.join(dir, name);
  await mkdir(dir, { recursive: true });
  // Public brand assets must be readable by Caddy (cap_drop: ALL); clinical uploads stay 0600
  const fileMode = safeFolder === "brand" ? 0o644 : 0o600;
  await writeFile(fullPath, outputBuf, { mode: fileMode });

  if (opts.pregenerateVariants && OPTIMIZABLE_IMAGE_FOLDERS.has(safeFolder) && RASTER_STRIP_EXIF.has(outputExt)) {
    await pregenerateImageVariants({
      root,
      folder: safeFolder,
      filename: name,
      ext: outputExt,
      originalPath: fullPath,
    }).catch(() => null);
  }

  // Only brand assets remain publicly served; all clinical/user uploads go through authenticated /api/files
  if (safeFolder === "brand") {
    return `/uploads/brand/${name}`;
  }
  return `/api/files/${safeFolder}/${name}`;
}

export async function deleteUploadFile(apiPath: string | null | undefined, expectedFolder?: string) {
  if (!apiPath) return;
  const match = /^\/api\/files\/([a-zA-Z0-9_-]{1,40})\/([a-f0-9]{24}\.[a-z0-9]{2,5})$/.exec(apiPath);
  if (!match) return;
  const [, folder, filename] = match;
  if (expectedFolder && folder !== expectedFolder) return;
  const root = path.resolve(uploadRoot());
  const target = path.resolve(root, folder, filename);
  if (!target.startsWith(`${root}${path.sep}`)) return;
  await Promise.all([
    unlink(target).catch(() => null),
    deleteCachedImageVariants(root, folder, filename),
  ]);
}
