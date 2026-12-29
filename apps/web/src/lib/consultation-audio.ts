import { readdir, stat, unlink } from "fs/promises";
import path from "path";
import { matchesMagicBytes, uploadRoot } from "./uploads";

export const DEFAULT_CONSULTATION_AUDIO_MAX_MB = 25;
export const ALLOWED_CONSULTATION_AUDIO_EXTS = new Set([
  "webm",
  "ogg",
  "mp4",
  "m4a",
  "mp3",
  "wav",
  "aac",
]);

const AUDIO_MIME_TO_EXT: Record<string, { ext: string; normalizedMime: string }> = {
  "audio/webm": { ext: "webm", normalizedMime: "audio/webm" },
  "video/webm": { ext: "webm", normalizedMime: "audio/webm" },
  "audio/ogg": { ext: "ogg", normalizedMime: "audio/ogg" },
  "audio/mp4": { ext: "m4a", normalizedMime: "audio/mp4" },
  "video/mp4": { ext: "mp4", normalizedMime: "audio/mp4" },
  "audio/x-m4a": { ext: "m4a", normalizedMime: "audio/mp4" },
  "audio/m4a": { ext: "m4a", normalizedMime: "audio/mp4" },
  "audio/mpeg": { ext: "mp3", normalizedMime: "audio/mpeg" },
  "audio/mp3": { ext: "mp3", normalizedMime: "audio/mpeg" },
  "audio/wav": { ext: "wav", normalizedMime: "audio/wav" },
  "audio/wave": { ext: "wav", normalizedMime: "audio/wav" },
  "audio/x-wav": { ext: "wav", normalizedMime: "audio/wav" },
  "audio/aac": { ext: "aac", normalizedMime: "audio/aac" },
};

const EXT_TO_NORMALIZED_MIME: Record<string, string> = {
  webm: "audio/webm",
  ogg: "audio/ogg",
  mp4: "audio/mp4",
  m4a: "audio/mp4",
  mp3: "audio/mpeg",
  wav: "audio/wav",
  aac: "audio/aac",
};

export function getConsultationAudioMaxMb(env: NodeJS.ProcessEnv = process.env): number {
  const parsed = Number.parseFloat(env.CONSULTATION_AUDIO_MAX_MB || "");
  if (!Number.isFinite(parsed) || parsed <= 0) return DEFAULT_CONSULTATION_AUDIO_MAX_MB;
  return Math.min(100, Math.max(1, parsed));
}

export function getConsultationAudioMaxBytes(env: NodeJS.ProcessEnv = process.env): number {
  return Math.round(getConsultationAudioMaxMb(env) * 1024 * 1024);
}

export function getConsultationAudioTempDir(root = uploadRoot()): string {
  return path.join(path.resolve(root), ".tmp", "consultation-audio");
}

export interface ValidatedConsultationAudio {
  ext: string;
  mimeType: string;
}

/**
 * Validates audio file size, MIME type, allowed extension, and binary magic bytes
 * before writing any temp file or invoking AI transcription.
 */
export function validateConsultationAudioFile(
  file: Pick<File, "name" | "type" | "size">,
  buf: Buffer,
  maxBytes = getConsultationAudioMaxBytes(),
): ValidatedConsultationAudio {
  const maxMbLabel = Math.round((maxBytes / (1024 * 1024)) * 10) / 10;
  if (!buf || buf.length === 0) {
    throw new Error("Arquivo de áudio vazio.");
  }
  if (buf.length > maxBytes) {
    throw new Error(`Arquivo de áudio excede o limite máximo de ${maxMbLabel} MB.`);
  }

  const baseMime = (file.type || "").split(";")[0].trim().toLowerCase();
  const extFromName = ((file.name || "").split(".").pop() || "").toLowerCase().replace(/[^a-z0-9]/g, "");

  // Reject explicitly non-audio MIME types (e.g., text/html, image/png, application/pdf)
  const isGenericBinaryMime = !baseMime || baseMime === "application/octet-stream";
  const mimeMatch = baseMime ? AUDIO_MIME_TO_EXT[baseMime] : undefined;

  if (!isGenericBinaryMime && !mimeMatch) {
    throw new Error(
      "Tipo MIME de áudio não permitido. Formatos aceitos: WebM, OGG, MP4, M4A, MP3, WAV e AAC.",
    );
  }

  const candidates: Array<{ ext: string; mimeType: string }> = [];
  if (mimeMatch && ALLOWED_CONSULTATION_AUDIO_EXTS.has(mimeMatch.ext)) {
    candidates.push({ ext: mimeMatch.ext, mimeType: mimeMatch.normalizedMime });
  }
  if (extFromName && ALLOWED_CONSULTATION_AUDIO_EXTS.has(extFromName)) {
    if (!candidates.some((c) => c.ext === extFromName)) {
      candidates.push({ ext: extFromName, mimeType: EXT_TO_NORMALIZED_MIME[extFromName] });
    }
  }

  if (candidates.length === 0) {
    throw new Error(
      "Extensão de áudio não permitida. Formatos aceitos: WebM, OGG, MP4, M4A, MP3, WAV e AAC.",
    );
  }

  const matched = candidates.find((candidate) => matchesMagicBytes(buf, candidate.ext));
  if (!matched) {
    throw new Error(
      "Conteúdo binário do arquivo não corresponde a um formato de áudio válido (magic bytes inválidos).",
    );
  }

  return matched;
}

/**
 * Defense-in-depth LGPD cleanup: removes stale temporary consultation audio files
 * older than maxAgeMs from the private temp directory.
 */
export async function cleanupStaleTempAudioFiles(
  dir: string,
  maxAgeMs = 30 * 60_000,
): Promise<number> {
  const cutoff = Date.now() - Math.max(0, maxAgeMs);
  let entries;
  try {
    entries = await readdir(dir, { withFileTypes: true });
  } catch {
    return 0;
  }

  let removed = 0;
  for (const entry of entries) {
    if (!entry.isFile()) continue;
    const fullPath = path.join(dir, entry.name);
    try {
      const info = await stat(fullPath);
      if (info.mtimeMs <= cutoff) {
        await unlink(fullPath).catch(() => null);
        removed += 1;
      }
    } catch {
      // Ignore races with concurrent request cleanup
    }
  }
  return removed;
}

function normalizeClinicalToken(token: string): string {
  return token
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .trim()
    .toLowerCase();
}

/**
 * Cleanly merges newly suggested allergies or restrictions into an existing
 * PatientProfile text field without overwriting or duplicating existing entries.
 */
export function mergeClinicalListField(
  existing: string | null | undefined,
  additions: string[],
): string {
  const existingParts = (existing || "")
    .split(/[,;\n]+/)
    .map((item) => item.trim())
    .filter(Boolean);

  const seen = new Set(existingParts.map(normalizeClinicalToken));
  const merged = [...existingParts];

  for (const raw of additions) {
    const cleaned = raw.trim();
    if (!cleaned) continue;
    const key = normalizeClinicalToken(cleaned);
    if (!key || seen.has(key)) continue;
    seen.add(key);
    merged.push(cleaned);
  }

  return merged.join(", ");
}
