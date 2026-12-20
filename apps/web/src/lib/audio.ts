/**
 * Cross-platform audio recording helpers (iOS Safari PWA + Android + Desktop).
 *
 * iOS Safari / WebKit <audio> cannot play WebM/Opus or Ogg/Opus streams recorded
 * by Chrome/Firefox, and fails with "Erro" if an MP4/AAC recording is mislabeled
 * with a `.webm` extension. We therefore:
 *   1. Prefer AAC-in-MP4 (`audio/mp4;codecs=mp4a.40.2`, or Safari's native `audio/mp4`)
 *      saved as `.m4a` (`audio/mp4`), which plays natively everywhere.
 *   2. On browsers that only record WebM/Ogg/Opus (e.g. Firefox, Linux Chrome),
 *      transcode the recorded clip in-browser to compact mono 16 kHz 16-bit PCM WAV
 *      (`audio/wav`), which plays natively on 100% of iOS, Android, and desktop browsers.
 */

export function pickSupportedAudioMimeType(): string {
  if (typeof MediaRecorder === "undefined" || typeof MediaRecorder.isTypeSupported !== "function") {
    return "";
  }
  // 1. Explicit AAC-in-MP4 (universal on iOS, macOS, Windows, modern Android)
  if (MediaRecorder.isTypeSupported("audio/mp4;codecs=mp4a.40.2")) {
    return "audio/mp4;codecs=mp4a.40.2";
  }
  // 2. Safari / iOS WebKit exposes `audio/mp4` (always AAC) and does not record webm/opus
  if (
    MediaRecorder.isTypeSupported("audio/mp4") &&
    !MediaRecorder.isTypeSupported("audio/webm;codecs=opus")
  ) {
    return "audio/mp4";
  }
  // 3. Fallback recorders (will be transcoded to mono PCM WAV before upload)
  const fallbacks = ["audio/webm;codecs=opus", "audio/ogg;codecs=opus", "audio/webm", "audio/ogg"];
  for (const mime of fallbacks) {
    if (MediaRecorder.isTypeSupported(mime)) return mime;
  }
  return "";
}

export function isUniversalIosAudioMime(mime: string): boolean {
  const lower = (mime || "").toLowerCase();
  if (!lower) return false;
  if (lower.includes("opus") || lower.includes("webm") || lower.includes("ogg")) {
    return false;
  }
  const base = lower.split(";")[0].trim();
  return (
    base === "audio/mp4" ||
    base === "video/mp4" ||
    base === "audio/x-m4a" ||
    base === "audio/m4a" ||
    base === "audio/aac" ||
    base === "audio/mpeg" ||
    base === "audio/wav" ||
    base === "audio/wave" ||
    base === "audio/x-wav"
  );
}

export function extensionForAudioMime(mime: string): { ext: string; normalizedMime: string } {
  const base = (mime || "").toLowerCase().split(";")[0].trim();
  switch (base) {
    case "audio/mp4":
    case "video/mp4":
    case "audio/x-m4a":
    case "audio/m4a":
      return { ext: "m4a", normalizedMime: "audio/mp4" };
    case "audio/aac":
      return { ext: "aac", normalizedMime: "audio/aac" };
    case "audio/mpeg":
    case "audio/mp3":
      return { ext: "mp3", normalizedMime: "audio/mpeg" };
    case "audio/wav":
    case "audio/wave":
    case "audio/x-wav":
      return { ext: "wav", normalizedMime: "audio/wav" };
    case "audio/ogg":
      return { ext: "ogg", normalizedMime: "audio/ogg" };
    case "audio/webm":
    case "video/webm":
      return { ext: "webm", normalizedMime: "audio/webm" };
    default:
      return { ext: "m4a", normalizedMime: "audio/mp4" };
  }
}

export function encodeMonoPcmWav(samples: Float32Array, sampleRate: number): Blob {
  const numChannels = 1;
  const bitsPerSample = 16;
  const bytesPerSample = bitsPerSample / 8;
  const dataSize = samples.length * bytesPerSample;
  const buffer = new ArrayBuffer(44 + dataSize);
  const view = new DataView(buffer);

  const writeAscii = (offset: number, str: string) => {
    for (let i = 0; i < str.length; i++) {
      view.setUint8(offset + i, str.charCodeAt(i));
    }
  };

  writeAscii(0, "RIFF");
  view.setUint32(4, 36 + dataSize, true);
  writeAscii(8, "WAVE");
  writeAscii(12, "fmt ");
  view.setUint32(16, 16, true); // PCM chunk size
  view.setUint16(20, 1, true); // PCM format
  view.setUint16(22, numChannels, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * numChannels * bytesPerSample, true);
  view.setUint16(32, numChannels * bytesPerSample, true);
  view.setUint16(34, bitsPerSample, true);
  writeAscii(36, "data");
  view.setUint32(40, dataSize, true);

  let offset = 44;
  for (let i = 0; i < samples.length; i++) {
    const clamped = Math.max(-1, Math.min(1, samples[i]));
    view.setInt16(offset, clamped < 0 ? clamped * 0x8000 : clamped * 0x7fff, true);
    offset += 2;
  }

  return new Blob([buffer], { type: "audio/wav" });
}

function downsampleMonoLinear(input: Float32Array, fromRate: number, toRate: number): Float32Array {
  if (fromRate === toRate || input.length === 0) return input;
  const ratio = fromRate / toRate;
  const newLength = Math.max(1, Math.round(input.length / ratio));
  const out = new Float32Array(newLength);
  for (let i = 0; i < newLength; i++) {
    const pos = i * ratio;
    const idx = Math.floor(pos);
    const frac = pos - idx;
    const s0 = input[Math.min(idx, input.length - 1)];
    const s1 = input[Math.min(idx + 1, input.length - 1)];
    out[i] = s0 + (s1 - s0) * frac;
  }
  return out;
}

export async function convertBlobToWav(blob: Blob, targetSampleRate = 16000): Promise<Blob> {
  const AudioCtx =
    window.AudioContext ||
    (window as Window & { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!AudioCtx) {
    throw new Error("AudioContext unavailable");
  }

  const ctx = new AudioCtx();
  try {
    const arrayBuffer = await blob.arrayBuffer();
    const decoded = await ctx.decodeAudioData(arrayBuffer.slice(0));

    // Mix down to mono
    const length = decoded.length;
    const mono = new Float32Array(length);
    const channelCount = decoded.numberOfChannels;
    for (let ch = 0; ch < channelCount; ch++) {
      const data = decoded.getChannelData(ch);
      for (let i = 0; i < length; i++) {
        mono[i] += data[i] / channelCount;
      }
    }

    // Resample cleanly to targetSampleRate
    const targetLen = Math.max(1, Math.ceil((length * targetSampleRate) / decoded.sampleRate));
    if (typeof OfflineAudioContext !== "undefined") {
      try {
        const offline = new OfflineAudioContext(1, targetLen, targetSampleRate);
        const monoBuf = offline.createBuffer(1, length, decoded.sampleRate);
        monoBuf.copyToChannel(mono, 0);
        const src = offline.createBufferSource();
        src.buffer = monoBuf;
        src.connect(offline.destination);
        src.start(0);
        const rendered = await offline.startRendering();
        return encodeMonoPcmWav(rendered.getChannelData(0), targetSampleRate);
      } catch {
        // Fall back to linear downsampling below
      }
    }

    const resampled = downsampleMonoLinear(mono, decoded.sampleRate, targetSampleRate);
    return encodeMonoPcmWav(resampled, targetSampleRate);
  } finally {
    await ctx.close().catch(() => {});
  }
}

export async function prepareUploadableAudioFile(
  chunks: Blob[],
  recorderMimeType: string,
  preferredMimeType = "",
): Promise<File> {
  const actualMime = recorderMimeType || chunks[0]?.type || preferredMimeType || "audio/mp4";
  const rawBlob = new Blob(chunks, { type: actualMime });

  if (isUniversalIosAudioMime(actualMime)) {
    const { ext, normalizedMime } = extensionForAudioMime(actualMime);
    return new File([rawBlob], `audio.${ext}`, { type: normalizedMime });
  }

  // Transcode WebM/Ogg/Opus recordings to universal PCM WAV so iOS Safari PWA can always play them
  try {
    const wavBlob = await convertBlobToWav(rawBlob, 16000);
    if (wavBlob.size > 44) {
      return new File([wavBlob], "audio.wav", { type: "audio/wav" });
    }
  } catch {
    // Fall back to uploading original container with accurate extension
  }

  const { ext, normalizedMime } = extensionForAudioMime(actualMime);
  return new File([rawBlob], `audio.${ext}`, { type: normalizedMime });
}
