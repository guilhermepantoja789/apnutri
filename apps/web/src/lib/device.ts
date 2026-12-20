"use client";

export function vibrateLight(pattern: number | number[] = 18) {
  if (typeof navigator !== "undefined" && "vibrate" in navigator) {
    try {
      navigator.vibrate(pattern);
    } catch {
      /* ignore */
    }
  }
}

export function isStandalonePwa(win?: Window): boolean {
  const w = win ?? (typeof window !== "undefined" ? window : undefined);
  if (!w) return false;

  try {
    if (w.document?.documentElement?.dataset?.standalone === "true") {
      return true;
    }
    if ((w.navigator as Navigator & { standalone?: boolean } | undefined)?.standalone === true) {
      return true;
    }
    if (typeof w.matchMedia === "function") {
      return (
        w.matchMedia("(display-mode: standalone)").matches ||
        w.matchMedia("(display-mode: fullscreen)").matches ||
        w.matchMedia("(display-mode: minimal-ui)").matches
      );
    }
  } catch {
    /* ignore */
  }
  return false;
}

export function parseFilenameFromDisposition(disposition: string | null, fallback: string): string {
  if (!disposition) return fallback;

  const utf8Match = /filename\*\s*=\s*(?:UTF-8''|utf-8'')([^;\r\n]+)/i.exec(disposition);
  if (utf8Match?.[1]) {
    try {
      const decoded = decodeURIComponent(utf8Match[1].trim().replace(/^["']|["']$/g, ""));
      const cleaned = decoded.replace(/[\\/\x00-\x1f]/g, "").trim();
      if (cleaned) return cleaned;
    } catch {
      /* fall through to filename= */
    }
  }

  const asciiMatch = /filename\s*=\s*"([^"]+)"|filename\s*=\s*([^;\r\n]+)/i.exec(disposition);
  const raw = (asciiMatch?.[1] ?? asciiMatch?.[2] ?? "").trim().replace(/^["']|["']$/g, "");
  const cleaned = raw.replace(/[\\/\x00-\x1f]/g, "").trim();
  return cleaned || fallback;
}

export function canShareFiles(files: File[], nav?: Navigator): boolean {
  const target = nav ?? (typeof navigator !== "undefined" ? navigator : undefined);
  if (!target || typeof target.share !== "function" || typeof target.canShare !== "function") {
    return false;
  }
  try {
    return target.canShare({ files });
  } catch {
    return false;
  }
}

export function triggerBlobDownload(blob: Blob, filename: string): void {
  if (typeof window === "undefined" || typeof document === "undefined") return;
  const objectUrl = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = objectUrl;
  anchor.download = filename;
  anchor.rel = "noopener";
  anchor.style.display = "none";
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  window.setTimeout(() => {
    URL.revokeObjectURL(objectUrl);
  }, 1500);
}

export async function fetchFileFromUrl(
  url: string,
  fallbackFilename: string,
  opts?: { defaultMimeType?: string; fetchImpl?: typeof fetch },
): Promise<File> {
  const fetcher = opts?.fetchImpl ?? fetch;
  let res: Response;
  try {
    res = await fetcher(url, { credentials: "same-origin", cache: "no-store" });
  } catch {
    throw new Error("Sem conexão para baixar o arquivo. Verifique sua internet e tente novamente.");
  }

  if (!res.ok) {
    let message = `Não foi possível preparar o arquivo (erro ${res.status}).`;
    try {
      const ct = res.headers.get("content-type") || "";
      if (ct.includes("application/json")) {
        const body = (await res.json()) as { error?: string };
        if (body?.error) message = body.error;
      }
    } catch {
      /* ignore json parse error */
    }
    throw new Error(message);
  }

  const blob = await res.blob();
  const filename = parseFilenameFromDisposition(res.headers.get("content-disposition"), fallbackFilename);
  const rawType = (res.headers.get("content-type") || blob.type || opts?.defaultMimeType || "application/pdf")
    .split(";")[0]
    .trim();
  return new File([blob], filename, { type: rawType || "application/pdf" });
}

export type FileShareResult = "shared" | "cancelled" | "needs_gesture" | "downloaded";

export async function shareOrDownloadFile(
  file: File,
  opts?: {
    title?: string;
    text?: string;
    allowDownloadFallback?: boolean;
    nav?: Navigator;
    downloadImpl?: (blob: Blob, filename: string) => void;
  },
): Promise<FileShareResult> {
  const target = opts?.nav ?? (typeof navigator !== "undefined" ? navigator : undefined);
  const allowFallback = opts?.allowDownloadFallback !== false;
  const doDownload = opts?.downloadImpl ?? triggerBlobDownload;

  if (canShareFiles([file], target) && target) {
    const shareData: ShareData = { files: [file] };
    if (opts?.title) shareData.title = opts.title;
    if (opts?.text) shareData.text = opts.text;

    try {
      await target.share(shareData);
      return "shared";
    } catch (err) {
      const name = err instanceof Error ? err.name : "";
      if (name === "AbortError") {
        return "cancelled";
      }
      if (name === "NotAllowedError") {
        return "needs_gesture";
      }
      if (!allowFallback) {
        throw err;
      }
    }
  }

  if (allowFallback) {
    doDownload(file, file.name);
    return "downloaded";
  }
  return "needs_gesture";
}

export async function shareContent(opts: { title: string; text: string; url?: string }): Promise<"shared" | "copied" | "failed"> {
  if (typeof navigator !== "undefined" && "share" in navigator) {
    try {
      await navigator.share(opts);
      return "shared";
    } catch {
      /* user cancelled or unsupported */
    }
  }
  if (typeof navigator !== "undefined" && navigator.clipboard) {
    try {
      await navigator.clipboard.writeText(`${opts.title}\n\n${opts.text}${opts.url ? `\n${opts.url}` : ""}`);
      return "copied";
    } catch {
      return "failed";
    }
  }
  return "failed";
}

export async function requestWakeLock(): Promise<WakeLockSentinel | null> {
  if (typeof navigator !== "undefined" && "wakeLock" in navigator) {
    try {
      return await (navigator as Navigator & { wakeLock: { request: (t: "screen") => Promise<WakeLockSentinel> } }).wakeLock.request("screen");
    } catch {
      return null;
    }
  }
  return null;
}

export interface WakeLockSentinel {
  release: () => Promise<void>;
}

export async function compressImageFile(file: File, maxWidth = 1280, quality = 0.8): Promise<File> {
  if (!file.type.startsWith("image/") || typeof window === "undefined") return file;
  try {
    const bitmap = await createImageBitmap(file);
    const scale = Math.min(1, maxWidth / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(bitmap.width * scale);
    canvas.height = Math.round(bitmap.height * scale);
    const ctx = canvas.getContext("2d");
    if (!ctx) return file;
    ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/jpeg", quality));
    bitmap.close();
    if (!blob) return file;
    return new File([blob], file.name.replace(/\.[^.]+$/, "") + ".jpg", { type: "image/jpeg" });
  } catch {
    return file;
  }
}

export interface BleScaleReading {
  weightKg: number;
  deviceName?: string;
}

/**
 * Reads standard Bluetooth GATT Weight Scale (0x181D) / Body Composition (0x181B)
 * on Chrome/Edge (Android & Desktop).
 */
export async function readBleBodyScale(): Promise<BleScaleReading> {
  type BleNavigator = Navigator & {
    bluetooth?: {
      requestDevice: (opts: unknown) => Promise<{
        name?: string;
        gatt?: {
          connect: () => Promise<{
            getPrimaryService: (uuid: number) => Promise<{
              getCharacteristic: (uuid: number) => Promise<{
                startNotifications: () => Promise<void>;
                addEventListener: (ev: string, cb: (e: { target: { value: DataView } }) => void) => void;
              }>;
            }>;
          }>;
        };
      }>;
    };
  };

  const nav = navigator as BleNavigator;
  if (!nav.bluetooth) {
    throw new Error("Web Bluetooth não suportado neste navegador (use Chrome/Edge no Android ou Desktop).");
  }

  const device = await nav.bluetooth.requestDevice({
    filters: [{ services: [0x181d] }, { services: [0x181b] }],
    optionalServices: [0x181d, 0x181b],
  });

  const server = await device.gatt?.connect();
  if (!server) throw new Error("Não foi possível conectar à balança.");

  const service = await server.getPrimaryService(0x181d);
  const char = await service.getCharacteristic(0x2a9d);

  return new Promise<BleScaleReading>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error("Tempo esgotado aguardando leitura da balança.")), 20000);
    char.addEventListener("characteristicvaluechanged", (event) => {
      const dv = event.target.value;
      const flags = dv.getUint8(0);
      const isImperial = (flags & 0x01) !== 0;
      const raw = dv.getUint16(1, true);
      const weightKg = isImperial ? Math.round(raw * 0.01 * 0.453592 * 10) / 10 : Math.round(raw * 0.005 * 10) / 10;
      if (weightKg > 15 && weightKg < 300) {
        clearTimeout(timer);
        resolve({ weightKg, deviceName: device.name || "Balança BLE" });
      }
    });
    char.startNotifications().catch((err) => {
      clearTimeout(timer);
      reject(err);
    });
  });
}
