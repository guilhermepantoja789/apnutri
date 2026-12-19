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
