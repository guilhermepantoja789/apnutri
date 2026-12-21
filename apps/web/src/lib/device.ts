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

import {
  BLE_CHAR_UUIDS,
  BLE_SCALE_PROTOCOL_LABELS,
  BLE_SERVICE_UUIDS,
  BMAX_NAME_PREFIXES,
  SCALE_OPTIONAL_MANUFACTURER_IDS,
  buildQnHandshakePackets,
  bytesToHex,
  dataViewToBytes,
  isBroadcastFirstScaleName,
  parseOkokManufacturerData,
  parseScaleGattNotification,
  type BleScaleProtocolId,
  type ParsedBleScaleFrame,
} from "./ble-scale-protocols";

export interface BleScaleReading {
  weightKg: number;
  impedanceOhm?: number;
  deviceName?: string;
  protocol?: BleScaleProtocolId;
  protocolLabel?: string;
  bodyFatPct?: number;
  skeletalMuscleKg?: number;
  leanMassKg?: number;
  totalBodyWaterL?: number;
  bmrDeviceKcal?: number;
  heightCm?: number;
  bmi?: number;
  rawHex?: string;
}

export interface BleReadProgress {
  stage: "selecting" | "connecting" | "waiting" | "stabilizing" | "done";
  message: string;
  deviceName?: string;
  protocol?: BleScaleProtocolId;
  liveWeightKg?: number;
  liveImpedanceOhm?: number;
}

export interface BleReadOptions {
  /** Use acceptAllDevices: true when a BM-A15 batch advertises an unexpected or blank local name. */
  acceptAllDevices?: boolean;
  /** Maximum time waiting for a stabilized reading (default: 40000 ms). */
  timeoutMs?: number;
  signal?: AbortSignal;
  onProgress?: (progress: BleReadProgress) => void;
}

export interface BleDiagnosticPacket {
  at: string;
  source: "gatt_notify" | "advertisement";
  uuidOrCompany: string;
  hex: string;
  parsed?: {
    protocol: BleScaleProtocolId;
    weightKg?: number;
    impedanceOhm?: number;
    isStabilized: boolean;
  };
}

export interface BleDiagnosticReport {
  deviceName: string;
  deviceId: string;
  connected: boolean;
  watchAdvertisementsSupported: boolean;
  services: Array<{
    uuid: string;
    characteristics: Array<{
      uuid: string;
      properties: string[];
    }>;
  }>;
  packets: BleDiagnosticPacket[];
  notes: string[];
}

interface WebBleCharacteristic {
  uuid: string;
  properties: {
    read?: boolean;
    write?: boolean;
    writeWithoutResponse?: boolean;
    notify?: boolean;
    indicate?: boolean;
  };
  startNotifications: () => Promise<WebBleCharacteristic>;
  stopNotifications?: () => Promise<WebBleCharacteristic>;
  writeValue?: (value: BufferSource) => Promise<void>;
  writeValueWithoutResponse?: (value: BufferSource) => Promise<void>;
  addEventListener: (ev: string, cb: (e: { target: { value?: DataView; uuid?: string } }) => void) => void;
  removeEventListener?: (ev: string, cb: (e: { target: { value?: DataView; uuid?: string } }) => void) => void;
}

interface WebBleService {
  uuid: string;
  getCharacteristic: (uuid: number | string) => Promise<WebBleCharacteristic>;
  getCharacteristics: () => Promise<WebBleCharacteristic[]>;
}

interface WebBleServer {
  connected?: boolean;
  disconnect?: () => void;
  getPrimaryService: (uuid: number | string) => Promise<WebBleService>;
  getPrimaryServices?: () => Promise<WebBleService[]>;
}

interface WebBleAdvertisementEvent {
  device?: { name?: string };
  manufacturerData?: Map<number, DataView>;
  serviceData?: Map<string, DataView>;
}

interface WebBleDevice {
  id?: string;
  name?: string;
  gatt?: {
    connected?: boolean;
    connect: () => Promise<WebBleServer>;
    disconnect?: () => void;
  };
  watchAdvertisements?: (opts?: { signal?: AbortSignal }) => Promise<void>;
  addEventListener?: (ev: string, cb: (e: WebBleAdvertisementEvent) => void) => void;
  removeEventListener?: (ev: string, cb: (e: WebBleAdvertisementEvent) => void) => void;
}

type BleNavigator = Navigator & {
  bluetooth?: {
    requestDevice: (opts: unknown) => Promise<WebBleDevice>;
  };
};

const SCALE_OPTIONAL_SERVICES: number[] = [
  BLE_SERVICE_UUIDS.OKOK_CHIPSEA,
  BLE_SERVICE_UUIDS.QN_SCALE_PRIMARY,
  BLE_SERVICE_UUIDS.QN_SCALE_ALT,
  BLE_SERVICE_UUIDS.OEM_SCALE_ALT,
  BLE_SERVICE_UUIDS.BODY_COMPOSITION,
  BLE_SERVICE_UUIDS.WEIGHT_SCALE,
  BLE_SERVICE_UUIDS.BATTERY,
  BLE_SERVICE_UUIDS.DEVICE_INFO,
  BLE_SERVICE_UUIDS.USER_DATA,
];

export const CHROME_BLE_ADV_FLAG_URL = "chrome://flags/#enable-experimental-web-platform-features";

export function isWebBluetoothSupported(): boolean {
  return typeof navigator !== "undefined" && Boolean((navigator as BleNavigator).bluetooth);
}

export function isBleWatchAdvertisementsSupported(): boolean {
  if (typeof window === "undefined") return false;
  const proto = (window as unknown as { BluetoothDevice?: { prototype?: Record<string, unknown> } }).BluetoothDevice
    ?.prototype;
  return Boolean(proto && typeof proto.watchAdvertisements === "function");
}

function formatScaleDeviceName(rawName?: string): string {
  const trimmed = rawName?.trim();
  if (!trimmed) return "B-Max BM-A15 (BLE)";
  if (/b-?max|bm-?a15/i.test(trimmed)) return trimmed;
  return `B-Max BM-A15 (${trimmed})`;
}

/**
 * Multi-protocol Web Bluetooth body scale reader for B-Max BM-A15 and compatible scales:
 * - OKOK / Chipsea (GATT 0xFFB0 + Broadcast manufacturer data 0xCA / 0xC0)
 * - Qingniu / QN-Scale / Fitdays (GATT 0xFFF0 / 0xFFE0 with automatic handshake)
 * - Standard Bluetooth SIG Weight Scale (0x181D / 0x2A9D) & Body Composition (0x181B / 0x2A9C)
 */
export async function readBleBodyScale(opts: BleReadOptions = {}): Promise<BleScaleReading> {
  const nav = typeof navigator !== "undefined" ? (navigator as BleNavigator) : undefined;
  if (!nav?.bluetooth) {
    throw new Error(
      "Web Bluetooth não suportado neste navegador. Use Chrome ou Edge no Android/Desktop — ou utilize Importar CSV / Print do app OKOK.",
    );
  }

  const timeoutMs = opts.timeoutMs ?? 40_000;
  opts.onProgress?.({
    stage: "selecting",
    message: "Selecione a balança B-Max BM-A15 na janela do Bluetooth…",
  });

  const requestOpts = opts.acceptAllDevices
    ? {
        acceptAllDevices: true,
        optionalServices: SCALE_OPTIONAL_SERVICES,
        optionalManufacturerData: SCALE_OPTIONAL_MANUFACTURER_IDS,
      }
    : {
        filters: [
          { services: [BLE_SERVICE_UUIDS.OKOK_CHIPSEA] },
          { services: [BLE_SERVICE_UUIDS.QN_SCALE_PRIMARY] },
          { services: [BLE_SERVICE_UUIDS.QN_SCALE_ALT] },
          { services: [BLE_SERVICE_UUIDS.WEIGHT_SCALE] },
          { services: [BLE_SERVICE_UUIDS.BODY_COMPOSITION] },
          ...BMAX_NAME_PREFIXES.map((namePrefix) => ({ namePrefix })),
        ],
        optionalServices: SCALE_OPTIONAL_SERVICES,
        optionalManufacturerData: SCALE_OPTIONAL_MANUFACTURER_IDS,
      };

  const device = await nav.bluetooth.requestDevice(requestOpts);
  const deviceLabel = formatScaleDeviceName(device.name);

  opts.onProgress?.({
    stage: "connecting",
    deviceName: deviceLabel,
    message: `Conectando à ${deviceLabel}…`,
  });

  return new Promise<BleScaleReading>((resolve, reject) => {
    let settled = false;
    let qnDivisor = 100;
    let latestWeightKg: number | undefined;
    let latestImpedanceOhm: number | undefined;
    let latestProtocol: BleScaleProtocolId | undefined;
    let latestRawHex: string | undefined;
    let latestDirect: Partial<BleScaleReading> = {};
    let stabilizeGraceTimer: ReturnType<typeof setTimeout> | null = null;
    let gattServer: WebBleServer | undefined;
    const advAbort = new AbortController();

    const cleanup = () => {
      if (stabilizeGraceTimer) clearTimeout(stabilizeGraceTimer);
      clearTimeout(overallTimer);
      advAbort.abort();
      try {
        if (gattServer?.connected) gattServer.disconnect?.();
        else if (device.gatt?.connected) device.gatt.disconnect?.();
      } catch {
        /* ignore disconnect error */
      }
    };

    const finishSuccess = () => {
      if (settled || latestWeightKg === undefined) return;
      settled = true;
      cleanup();
      const reading: BleScaleReading = {
        weightKg: Math.round(latestWeightKg * 100) / 100,
        impedanceOhm: latestImpedanceOhm,
        deviceName: deviceLabel,
        protocol: latestProtocol,
        protocolLabel: latestProtocol ? BLE_SCALE_PROTOCOL_LABELS[latestProtocol] : undefined,
        bodyFatPct: latestDirect.bodyFatPct,
        skeletalMuscleKg: latestDirect.skeletalMuscleKg,
        leanMassKg: latestDirect.leanMassKg,
        totalBodyWaterL: latestDirect.totalBodyWaterL,
        bmrDeviceKcal: latestDirect.bmrDeviceKcal,
        heightCm: latestDirect.heightCm,
        bmi: latestDirect.bmi,
        rawHex: latestRawHex,
      };
      opts.onProgress?.({
        stage: "done",
        deviceName: deviceLabel,
        protocol: latestProtocol,
        liveWeightKg: reading.weightKg,
        liveImpedanceOhm: reading.impedanceOhm,
        message: reading.impedanceOhm
          ? `Leitura concluída: ${reading.weightKg} kg · Impedância ${reading.impedanceOhm} Ω`
          : `Peso estabilizado: ${reading.weightKg} kg`,
      });
      resolve(reading);
    };

    const fail = (err: unknown) => {
      if (settled) return;
      settled = true;
      cleanup();
      reject(err instanceof Error ? err : new Error(String(err)));
    };

    const overallTimer = setTimeout(() => {
      if (latestWeightKg !== undefined) {
        finishSuccess();
      } else {
        fail(
          new Error(
            "Tempo esgotado aguardando a B-Max BM-A15. Suba descalço na balança para despertar o visor e tente novamente (ou use o Modo Diagnóstico BLE).",
          ),
        );
      }
    }, timeoutMs);

    if (opts.signal) {
      if (opts.signal.aborted) {
        fail(new Error("Leitura Bluetooth cancelada."));
        return;
      }
      opts.signal.addEventListener("abort", () => fail(new Error("Leitura Bluetooth cancelada.")), { once: true });
    }

    const handleFrame = (frame: ParsedBleScaleFrame) => {
      if (settled) return;
      if (frame.qnScaleDivisor) qnDivisor = frame.qnScaleDivisor;
      latestProtocol = frame.protocol;
      latestRawHex = frame.rawHex;

      if (frame.weightKg !== undefined) latestWeightKg = frame.weightKg;
      if (frame.impedanceOhm !== undefined) latestImpedanceOhm = frame.impedanceOhm;
      if (frame.bodyFatPct !== undefined) latestDirect.bodyFatPct = frame.bodyFatPct;
      if (frame.skeletalMuscleKg !== undefined) latestDirect.skeletalMuscleKg = frame.skeletalMuscleKg;
      if (frame.leanMassKg !== undefined) latestDirect.leanMassKg = frame.leanMassKg;
      if (frame.totalBodyWaterL !== undefined) latestDirect.totalBodyWaterL = frame.totalBodyWaterL;
      if (frame.bmrDeviceKcal !== undefined) latestDirect.bmrDeviceKcal = frame.bmrDeviceKcal;
      if (frame.heightCm !== undefined) latestDirect.heightCm = frame.heightCm;
      if (frame.bmi !== undefined) latestDirect.bmi = frame.bmi;

      if (latestWeightKg !== undefined) {
        opts.onProgress?.({
          stage: frame.isStabilized ? "stabilizing" : "waiting",
          deviceName: deviceLabel,
          protocol: latestProtocol,
          liveWeightKg: Math.round(latestWeightKg * 10) / 10,
          liveImpedanceOhm: latestImpedanceOhm,
          message: frame.isStabilized
            ? latestImpedanceOhm || latestDirect.bodyFatPct
              ? `Estabilizado: ${Math.round(latestWeightKg * 10) / 10} kg — finalizando bioimpedância…`
              : `Peso estabilizado (${Math.round(latestWeightKg * 10) / 10} kg) — aguardando impedância (mantenha os pés descalços)…`
            : `Pesando: ${Math.round(latestWeightKg * 10) / 10} kg…`,
        });

        // If we already have weight + impedance (or direct bodyFatPct) and reading is stabilized, finish right away
        if (frame.isStabilized && (latestImpedanceOhm !== undefined || latestDirect.bodyFatPct !== undefined)) {
          finishSuccess();
          return;
        }

        // Otherwise, once weight is stabilized, wait briefly for a follow-up impedance/BIA packet
        if (frame.isStabilized && !stabilizeGraceTimer) {
          const graceMs = frame.protocol === "OKOK_CHIPSEA_ADV" ? 2000 : 3500;
          stabilizeGraceTimer = setTimeout(() => {
            finishSuccess();
          }, graceMs);
        }
      }
    };

    (async () => {
      let subscribedAny = false;
      let advSubscribed = false;
      let advErrorMsg: string | null = null;
      const broadcastFirst = isBroadcastFirstScaleName(device.name);
      const canWatchAds =
        typeof device.watchAdvertisements === "function" && typeof device.addEventListener === "function";

      // 1. Start listening to BLE Advertisements FIRST when supported.
      // Broadcast-only scales like Yoda1 / OKOK are non-connectable (connectable=false),
      // and calling device.gatt.connect() first hangs or interferes with CoreBluetooth scanning.
      if (canWatchAds) {
        try {
          device.addEventListener!("advertisementreceived", (ev) => {
            if (!ev.manufacturerData) return;
            ev.manufacturerData.forEach((dv, companyId) => {
              const parsed = parseOkokManufacturerData(companyId, dataViewToBytes(dv));
              if (parsed) handleFrame(parsed);
            });
          });
          await device.watchAdvertisements!({ signal: advAbort.signal });
          advSubscribed = true;
          subscribedAny = true;
        } catch (err) {
          advErrorMsg = err instanceof Error ? err.message : String(err);
        }
      }

      // 2. Try active GATT connection when device is not known broadcast-only (or if advertisements failed)
      if (!broadcastFirst || !advSubscribed) {
        try {
          if (device.gatt) {
            gattServer = await device.gatt.connect();
            const candidateServices = [
              BLE_SERVICE_UUIDS.OKOK_CHIPSEA,
              BLE_SERVICE_UUIDS.QN_SCALE_PRIMARY,
              BLE_SERVICE_UUIDS.QN_SCALE_ALT,
              BLE_SERVICE_UUIDS.OEM_SCALE_ALT,
              BLE_SERVICE_UUIDS.BODY_COMPOSITION,
              BLE_SERVICE_UUIDS.WEIGHT_SCALE,
            ];

            for (const svcUuid of candidateServices) {
              let service: WebBleService | null = null;
              try {
                service = await gattServer.getPrimaryService(svcUuid);
              } catch {
                continue;
              }
              if (!service) continue;

              let chars: WebBleCharacteristic[] = [];
              try {
                chars = await service.getCharacteristics();
              } catch {
                // Fallback to known characteristic UUIDs
                const known = [
                  BLE_CHAR_UUIDS.OKOK_NOTIFY,
                  BLE_CHAR_UUIDS.OKOK_INDICATE,
                  BLE_CHAR_UUIDS.QN_NOTIFY,
                  BLE_CHAR_UUIDS.QN_ALT_NOTIFY,
                  BLE_CHAR_UUIDS.BODY_COMPOSITION_MEASUREMENT,
                  BLE_CHAR_UUIDS.WEIGHT_MEASUREMENT,
                ];
                for (const cUuid of known) {
                  try {
                    chars.push(await service.getCharacteristic(cUuid));
                  } catch {
                    /* ignore */
                  }
                }
              }

              // Send QN-Scale handshake if 0xFFF0 / 0xFFE0 write characteristic is available
              if (svcUuid === BLE_SERVICE_UUIDS.QN_SCALE_PRIMARY || svcUuid === BLE_SERVICE_UUIDS.QN_SCALE_ALT) {
                const writeChar = chars.find(
                  (c) =>
                    c.uuid.toLowerCase().includes("fff2") ||
                    c.uuid.toLowerCase().includes("ffe3") ||
                    c.properties.write ||
                    c.properties.writeWithoutResponse,
                );
                if (writeChar) {
                  for (const pkt of buildQnHandshakePackets()) {
                    try {
                      if (writeChar.writeValueWithoutResponse && writeChar.properties.writeWithoutResponse) {
                        await writeChar.writeValueWithoutResponse(pkt as unknown as BufferSource);
                      } else if (writeChar.writeValue) {
                        await writeChar.writeValue(pkt as unknown as BufferSource);
                      }
                    } catch {
                      /* non-fatal handshake write */
                    }
                  }
                }
              }

              for (const ch of chars) {
                if (!ch.properties.notify && !ch.properties.indicate) continue;
                try {
                  ch.addEventListener("characteristicvaluechanged", (ev) => {
                    const dv = ev.target?.value;
                    if (!dv) return;
                    const bytes = dataViewToBytes(dv);
                    const parsed = parseScaleGattNotification(ch.uuid, bytes, { qnWeightDivisor: qnDivisor });
                    if (parsed) handleFrame(parsed);
                  });
                  await ch.startNotifications();
                  subscribedAny = true;
                } catch {
                  /* skip non-subscribable characteristic */
                }
              }
            }
          }
        } catch {
          // Some OKOK/Chipsea BM-A15 scales (e.g. Yoda1) are passive broadcast-only and refuse GATT connections.
        }
      }

      if (!subscribedAny) {
        if (broadcastFirst && !canWatchAds) {
          fail(
            new Error(
              `A balança ${deviceLabel} transmite apenas via BLE Broadcast (sem GATT), mas o recurso watchAdvertisements está desativado neste Chrome. Abra ${CHROME_BLE_ADV_FLAG_URL}, ative a flag, reinicie o Chrome e tente novamente.`,
            ),
          );
          return;
        }
        if (broadcastFirst && advErrorMsg) {
          fail(
            new Error(
              `Não foi possível escutar os broadcasts BLE de ${deviceLabel} (${advErrorMsg}). Verifique se ${CHROME_BLE_ADV_FLAG_URL} está ativado e se o Chrome tem permissão de Bluetooth no sistema.`,
            ),
          );
          return;
        }
        fail(
          new Error(
            `Conectado a ${deviceLabel}, mas nenhum serviço BLE de balança (0xFFB0, 0xFFF0, 0xFFE0, 0x181D, 0x181B) respondeu.${
              !canWatchAds
                ? ` Se esta balança usa BLE Broadcast (como Yoda1/OKOK), ative ${CHROME_BLE_ADV_FLAG_URL} no Chrome.`
                : ' Use o "Diagnóstico BLE" abaixo para inspecionar os pacotes deste lote.'
            }`,
          ),
        );
        return;
      }

      opts.onProgress?.({
        stage: "waiting",
        deviceName: deviceLabel,
        message: broadcastFirst
          ? `Escutando ${deviceLabel} via BLE Broadcast! Suba na balança agora até o peso estabilizar…`
          : "Pronto! Peça para o paciente subir descalço na B-Max BM-A15 até estabilizar…",
      });
    })().catch(fail);
  });
}

/**
 * Diagnostic inspector for real B-Max BM-A15 hardware:
 * Connects to any nearby BLE device, discovers all accessible GATT services/characteristics,
 * and logs live raw hex frames from notifications & advertisements so any OEM batch can be verified.
 */
export async function inspectBleScaleDevice(opts: {
  durationMs?: number;
  signal?: AbortSignal;
  onUpdate?: (report: BleDiagnosticReport) => void;
} = {}): Promise<BleDiagnosticReport> {
  const nav = typeof navigator !== "undefined" ? (navigator as BleNavigator) : undefined;
  if (!nav?.bluetooth) {
    throw new Error("Web Bluetooth não disponível neste navegador (use Chrome/Edge no Android ou Desktop).");
  }

  const durationMs = opts.durationMs ?? 15_000;
  const device = await nav.bluetooth.requestDevice({
    acceptAllDevices: true,
    optionalServices: SCALE_OPTIONAL_SERVICES,
    optionalManufacturerData: SCALE_OPTIONAL_MANUFACTURER_IDS,
  });

  const broadcastFirst = isBroadcastFirstScaleName(device.name);
  const report: BleDiagnosticReport = {
    deviceName: device.name || "(sem nome anunciado)",
    deviceId: device.id || "n/d",
    connected: false,
    watchAdvertisementsSupported: typeof device.watchAdvertisements === "function",
    services: [],
    packets: [],
    notes: [],
  };
  opts.onUpdate?.({ ...report });

  const advAbort = new AbortController();
  let server: WebBleServer | undefined;
  let notedEmptyMfg = false;

  const pushPacket = (pkt: BleDiagnosticPacket) => {
    report.packets = [...report.packets.slice(-49), pkt];
    opts.onUpdate?.({ ...report });
  };

  try {
    // 1. Start watching BLE advertisements FIRST so broadcast-only devices (e.g. Yoda1) stream immediately
    if (typeof device.watchAdvertisements === "function" && typeof device.addEventListener === "function") {
      try {
        device.addEventListener("advertisementreceived", (ev) => {
          const mfgSize = ev.manufacturerData?.size ?? 0;
          const svcSize = ev.serviceData?.size ?? 0;
          if (mfgSize === 0 && svcSize === 0 && !notedEmptyMfg) {
            notedEmptyMfg = true;
            report.notes.push(
              "Advertisement recebido, mas manufacturerData veio vazio (companyId não listado em optionalManufacturerData).",
            );
            opts.onUpdate?.({ ...report });
          }

          ev.manufacturerData?.forEach((dv, companyId) => {
            const bytes = dataViewToBytes(dv);
            const parsed = parseOkokManufacturerData(companyId, bytes);
            pushPacket({
              at: new Date().toISOString().slice(11, 23),
              source: "advertisement",
              uuidOrCompany: `0x${companyId.toString(16).padStart(4, "0").toUpperCase()}`,
              hex: bytesToHex(bytes),
              parsed: parsed
                ? {
                    protocol: parsed.protocol,
                    weightKg: parsed.weightKg,
                    impedanceOhm: parsed.impedanceOhm,
                    isStabilized: parsed.isStabilized,
                  }
                : undefined,
            });
          });

          ev.serviceData?.forEach((dv, uuid) => {
            const bytes = dataViewToBytes(dv);
            pushPacket({
              at: new Date().toISOString().slice(11, 23),
              source: "advertisement",
              uuidOrCompany: `svc:${uuid}`,
              hex: bytesToHex(bytes),
            });
          });
        });
        await device.watchAdvertisements({ signal: advAbort.signal });
      } catch (err) {
        report.notes.push(
          `watchAdvertisements indisponível/bloqueado (${err instanceof Error ? err.message : "flag desativada"}). Ative ${CHROME_BLE_ADV_FLAG_URL}.`,
        );
      }
    } else {
      report.notes.push(
        `watchAdvertisements não suportado neste Chrome. Para balanças broadcast (como Yoda1), ative ${CHROME_BLE_ADV_FLAG_URL} e reinicie o navegador.`,
      );
    }

    // 2. Probe GATT only for non-broadcast-first devices (Yoda1 is non-connectable and stalls GATT connect)
    if (device.gatt && !broadcastFirst) {
      try {
        server = await device.gatt.connect();
        report.connected = true;

        const foundServices: WebBleService[] = [];
        if (typeof server.getPrimaryServices === "function") {
          try {
            foundServices.push(...(await server.getPrimaryServices()));
          } catch {
            /* fall back to probing known UUIDs */
          }
        }
        if (foundServices.length === 0) {
          for (const uuid of SCALE_OPTIONAL_SERVICES) {
            try {
              foundServices.push(await server.getPrimaryService(uuid));
            } catch {
              /* service absent */
            }
          }
        }

        for (const svc of foundServices) {
          const svcEntry = { uuid: svc.uuid, characteristics: [] as Array<{ uuid: string; properties: string[] }> };
          try {
            const chars = await svc.getCharacteristics();
            for (const ch of chars) {
              const props = Object.entries(ch.properties)
                .filter(([, v]) => Boolean(v))
                .map(([k]) => k);
              svcEntry.characteristics.push({ uuid: ch.uuid, properties: props });

              if (ch.properties.notify || ch.properties.indicate) {
                try {
                  ch.addEventListener("characteristicvaluechanged", (ev) => {
                    const dv = ev.target?.value;
                    if (!dv) return;
                    const bytes = dataViewToBytes(dv);
                    const parsed = parseScaleGattNotification(ch.uuid, bytes);
                    pushPacket({
                      at: new Date().toISOString().slice(11, 23),
                      source: "gatt_notify",
                      uuidOrCompany: ch.uuid,
                      hex: bytesToHex(bytes),
                      parsed: parsed
                        ? {
                            protocol: parsed.protocol,
                            weightKg: parsed.weightKg,
                            impedanceOhm: parsed.impedanceOhm,
                            isStabilized: parsed.isStabilized,
                          }
                        : undefined,
                    });
                  });
                  await ch.startNotifications();
                } catch {
                  /* ignore subscribe failure */
                }
              }
            }
          } catch {
            report.notes.push(`Serviço ${svc.uuid}: falha ao listar características.`);
          }
          report.services.push(svcEntry);
        }
      } catch (err) {
        report.notes.push(
          `Conexão GATT não estabelecida (${err instanceof Error ? err.message : "dispositivo broadcast-only"}).`,
        );
      }
    } else if (broadcastFirst) {
      report.notes.push(
        `Dispositivo identificado como broadcast-only (${report.deviceName}) — conexão GATT ignorada para não interromper os advertisements.`,
      );
    }

    opts.onUpdate?.({ ...report });

    await new Promise<void>((resolve) => {
      const t = setTimeout(resolve, durationMs);
      opts.signal?.addEventListener(
        "abort",
        () => {
          clearTimeout(t);
          resolve();
        },
        { once: true },
      );
    });
  } finally {
    advAbort.abort();
    try {
      if (server?.connected) server.disconnect?.();
      else if (device.gatt?.connected) device.gatt.disconnect?.();
    } catch {
      /* ignore */
    }
  }

  return report;
}
