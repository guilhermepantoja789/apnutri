import { mkdir, writeFile } from "fs/promises";
import path from "path";
import { randomBytes } from "crypto";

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

export async function saveUpload(file: File, folder: string) {
  const buf = Buffer.from(await file.arrayBuffer());
  if (buf.length === 0) throw new Error("Arquivo vazio");
  if (buf.length > 12 * 1024 * 1024) throw new Error("Arquivo maior que 12 MB");
  const baseMime = (file.type || "").split(";")[0].trim().toLowerCase();
  const extFromMime = MIME_TO_EXT[baseMime] || (baseMime.split("/").pop() || "").replace(/[^a-z0-9]/g, "");
  const extFromName = (file.name.split(".").pop() || "").toLowerCase().replace(/[^a-z0-9]/g, "");
  // For audio uploads, trust the actual MIME type first so iOS MP4 recordings are never saved as .webm
  const preferred = baseMime.startsWith("audio/") ? [extFromMime, extFromName] : [extFromName, extFromMime];
  const ext = preferred.find((candidate) => ALLOWED_EXT.has(candidate)) || "bin";
  if (!ALLOWED_EXT.has(ext)) throw new Error("Tipo de arquivo não permitido");
  return saveBufferUpload(buf, ext, folder);
}

export async function saveBufferUpload(buf: Buffer, ext: string, folder: string) {
  const safeExt = ext.toLowerCase().replace(/[^a-z0-9]/g, "") || "bin";
  if (!ALLOWED_EXT.has(safeExt)) throw new Error("Tipo de arquivo não permitido");
  const safeFolder = folder.replace(/[^a-zA-Z0-9_-]/g, "");
  const name = `${randomBytes(12).toString("hex")}.${safeExt}`;
  const dir = path.join(uploadRoot(), safeFolder);
  await mkdir(dir, { recursive: true });
  await writeFile(path.join(dir, name), buf);
  return `/uploads/${safeFolder}/${name}`;
}
