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
]);

export async function saveUpload(file: File, folder: string) {
  const buf = Buffer.from(await file.arrayBuffer());
  if (buf.length > 12 * 1024 * 1024) throw new Error("Arquivo maior que 12 MB");
  const extFromName = (file.name.split(".").pop() || "").toLowerCase().replace(/[^a-z0-9]/g, "");
  const extFromMime = (file.type.split("/").pop() || "").split(";")[0].toLowerCase().replace(/[^a-z0-9]/g, "");
  const ext = ALLOWED_EXT.has(extFromName) ? extFromName : ALLOWED_EXT.has(extFromMime) ? extFromMime : "bin";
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
