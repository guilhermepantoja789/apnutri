/**
 * Pure multi-protocol BLE packet decoders & handshake builders for smart body composition scales,
 * tailored for B-Max BM-A15 (OKOK / Chipsea / Qingniu OEM batches) and standard Bluetooth SIG scales.
 *
 * Kept free of DOM / navigator.bluetooth dependencies so every protocol frame can be unit-tested cleanly.
 */

export type BleScaleProtocolId =
  | "OKOK_CHIPSEA_CA"
  | "OKOK_CHIPSEA_ADV"
  | "CHIPSEA_AC_GATT"
  | "QN_FITDAYS"
  | "SIG_BODY_COMPOSITION"
  | "SIG_WEIGHT_SCALE";

export const BLE_SCALE_PROTOCOL_LABELS: Record<BleScaleProtocolId, string> = {
  OKOK_CHIPSEA_CA: "OKOK / Chipsea (Frame 0xCA)",
  OKOK_CHIPSEA_ADV: "OKOK / Chipsea (Broadcast BLE)",
  CHIPSEA_AC_GATT: "Chipsea / OKOK (GATT 0xAC)",
  QN_FITDAYS: "Qingniu / Fitdays (0xFFF0/0xFFE0)",
  SIG_BODY_COMPOSITION: "Bluetooth SIG Bioimpedância (0x181B)",
  SIG_WEIGHT_SCALE: "Bluetooth SIG Balança (0x181D)",
};

export const BLE_SERVICE_UUIDS = {
  WEIGHT_SCALE: 0x181d,
  BODY_COMPOSITION: 0x181b,
  OKOK_CHIPSEA: 0xffb0,
  QN_SCALE_PRIMARY: 0xfff0,
  QN_SCALE_ALT: 0xffe0,
  OEM_SCALE_ALT: 0xffe5,
  BATTERY: 0x180f,
  DEVICE_INFO: 0x180a,
  USER_DATA: 0x181c,
} as const;

/**
 * 16-bit BLE Manufacturer Company IDs to declare in Web Bluetooth `optionalManufacturerData`.
 * Chrome strips `event.manufacturerData` unless the company ID is explicitly allowlisted here.
 * Yoda1 / OKOK / Chipsea broadcast scales pack `[0xC0, seq]` (LE uint16 `0x00C0..0xFFC0`,
 * where `seq` is a 1-byte measurement counter) or `[0xCA, ver]` (`0x10CA`, `0x20CA`, etc.).
 */
export const SCALE_OPTIONAL_MANUFACTURER_IDS: number[] = [
  ...Array.from({ length: 256 }, (_, seq) => (seq << 8) | 0xc0),
  0x10ca,
  0x11ca,
  0x20ca,
  0x24ca,
  0x25ca,
  0xc000,
  0xffff,
];

/**
 * Returns true for known passive broadcast-only (non-connectable) BLE scale names
 * such as Chipsea/OKOK `Yoda1` / `Yoda0`, where attempting GATT connect first stalls or fails.
 */
export function isBroadcastFirstScaleName(name?: string | null): boolean {
  if (!name) return false;
  return /^(yoda\d*|okok|adv|chipsea-ble)/i.test(name.trim());
}

export const BLE_CHAR_UUIDS = {
  WEIGHT_MEASUREMENT: 0x2a9d,
  BODY_COMPOSITION_MEASUREMENT: 0x2a9c,
  OKOK_WRITE: 0xffb1,
  OKOK_NOTIFY: 0xffb2,
  OKOK_INDICATE: 0xffb3,
  QN_NOTIFY: 0xfff1,
  QN_WRITE: 0xfff2,
  QN_ALT_NOTIFY: 0xffe1,
  QN_ALT_NOTIFY_2: 0xffe2,
  QN_ALT_WRITE: 0xffe3,
} as const;

export const BMAX_NAME_PREFIXES = [
  "B-Max",
  "B-MAX",
  "BMAX",
  "BM-",
  "BM_",
  "OKOK",
  "Yoda",
  "Chipsea",
  "CS",
  "QN-Scale",
  "QN",
  "IF_B7",
  "SWAN",
  "Scale",
  "Health",
  "Electronic",
  "Body",
  "ADV",
] as const;

export interface ParsedBleScaleFrame {
  protocol: BleScaleProtocolId;
  weightKg?: number;
  impedanceOhm?: number;
  isStabilized: boolean;
  unit: "kg" | "lb" | "jin";
  /** Optional pre-computed metrics sent directly by SIG 0x2A9C scales */
  bodyFatPct?: number;
  skeletalMuscleKg?: number;
  leanMassKg?: number;
  totalBodyWaterL?: number;
  bmrDeviceKcal?: number;
  heightCm?: number;
  bmi?: number;
  /** QN 0x12 info packet weight divisor (10 or 100) */
  qnScaleDivisor?: number;
  rawHex: string;
}

export function bytesToHex(bytes: Uint8Array): string {
  return Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, "0").toUpperCase())
    .join(" ");
}

export function dataViewToBytes(dv: DataView): Uint8Array {
  return new Uint8Array(dv.buffer, dv.byteOffset, dv.byteLength);
}

function round1(n: number): number {
  return Math.round(n * 10) / 10;
}

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

function isSaneWeightKg(kg: number): boolean {
  return Number.isFinite(kg) && kg >= 5 && kg <= 350;
}

function isSaneImpedance(ohm: number): boolean {
  return Number.isFinite(ohm) && ohm >= 100 && ohm <= 1500;
}

function convertToKg(rawValue: number, unit: "kg" | "lb" | "jin"): number {
  if (unit === "lb") return round2(rawValue * 0.45359237);
  if (unit === "jin") return round2(rawValue * 0.5);
  return round2(rawValue);
}

/**
 * 1. Bluetooth SIG Weight Scale Measurement (0x2A9D)
 * Spec: Flags (1B) + Weight (2B LE: 0.005 kg SI or 0.01 lb Imperial) + optional Timestamp (7B), UserID (1B), BMI (2B) & Height (2B)
 */
export function parseSigWeightMeasurement(bytes: Uint8Array): ParsedBleScaleFrame | null {
  if (bytes.length < 3) return null;
  const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const flags = dv.getUint8(0);
  const isImperial = (flags & 0x01) !== 0;
  const hasTimestamp = (flags & 0x02) !== 0;
  const hasUserId = (flags & 0x04) !== 0;
  const hasBmiAndHeight = (flags & 0x08) !== 0;

  let offset = 1;
  const rawWeight = dv.getUint16(offset, true);
  offset += 2;
  const weightKg = isImperial ? round2(rawWeight * 0.01 * 0.45359237) : round2(rawWeight * 0.005);
  if (!isSaneWeightKg(weightKg)) return null;

  if (hasTimestamp) offset += 7;
  if (hasUserId) offset += 1;

  let bmi: number | undefined;
  let heightCm: number | undefined;
  if (hasBmiAndHeight && offset + 4 <= bytes.length) {
    const rawBmi = dv.getUint16(offset, true);
    const rawHeight = dv.getUint16(offset + 2, true);
    if (rawBmi > 0 && rawBmi < 1000) bmi = round1(rawBmi * 0.1);
    if (rawHeight > 0) {
      heightCm = isImperial ? round1(rawHeight * 0.1 * 2.54) : round1(rawHeight * 0.1);
    }
  }

  return {
    protocol: "SIG_WEIGHT_SCALE",
    weightKg,
    bmi,
    heightCm,
    isStabilized: true,
    unit: isImperial ? "lb" : "kg",
    rawHex: bytesToHex(bytes),
  };
}

/**
 * 2. Bluetooth SIG Body Composition Measurement (0x2A9C)
 * Spec: Flags (2B LE) + BodyFatPct (2B LE, 0.1%) + optional fields in bit order:
 * Bit 1: Timestamp (7B), Bit 2: UserID (1B), Bit 3: BMR (2B, 1 kJ), Bit 4: MusclePct (2B, 0.1%),
 * Bit 5: MuscleMass (2B, 0.005 kg / 0.01 lb), Bit 6: FFM (2B), Bit 7: SoftLeanMass (2B),
 * Bit 8: BodyWaterMass (2B), Bit 9: Impedance (2B, 0.1 Ohm), Bit 10: Weight (2B), Bit 11: Height (2B, 0.001 m / 0.1 in)
 */
export function parseSigBodyComposition(bytes: Uint8Array): ParsedBleScaleFrame | null {
  if (bytes.length < 4) return null;
  const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const flags = dv.getUint16(0, true);
  const isImperial = (flags & 0x0001) !== 0;
  const massFactor = isImperial ? 0.01 * 0.45359237 : 0.005;

  let offset = 2;
  const rawBodyFat = dv.getUint16(offset, true);
  offset += 2;
  const bodyFatPct = rawBodyFat !== 0xffff && rawBodyFat > 0 && rawBodyFat <= 800 ? round1(rawBodyFat * 0.1) : undefined;

  if (flags & 0x0002) offset += 7; // Timestamp
  if (flags & 0x0004) offset += 1; // User ID

  let bmrDeviceKcal: number | undefined;
  if ((flags & 0x0008) && offset + 2 <= bytes.length) {
    const rawKj = dv.getUint16(offset, true);
    offset += 2;
    if (rawKj !== 0xffff && rawKj >= 2000) {
      bmrDeviceKcal = Math.round(rawKj / 4.184);
    }
  }

  let musclePct: number | undefined;
  if ((flags & 0x0010) && offset + 2 <= bytes.length) {
    const raw = dv.getUint16(offset, true);
    offset += 2;
    if (raw !== 0xffff && raw > 0 && raw <= 900) musclePct = round1(raw * 0.1);
  }

  let skeletalMuscleKg: number | undefined;
  if ((flags & 0x0020) && offset + 2 <= bytes.length) {
    const raw = dv.getUint16(offset, true);
    offset += 2;
    if (raw !== 0xffff && raw > 0) skeletalMuscleKg = round1(raw * massFactor);
  }

  let leanMassKg: number | undefined;
  if ((flags & 0x0040) && offset + 2 <= bytes.length) {
    const raw = dv.getUint16(offset, true);
    offset += 2;
    if (raw !== 0xffff && raw > 0) leanMassKg = round1(raw * massFactor);
  }

  if ((flags & 0x0080) && offset + 2 <= bytes.length) {
    const raw = dv.getUint16(offset, true);
    offset += 2;
    if (leanMassKg === undefined && raw !== 0xffff && raw > 0) {
      leanMassKg = round1(raw * massFactor);
    }
  }

  let totalBodyWaterL: number | undefined;
  if ((flags & 0x0100) && offset + 2 <= bytes.length) {
    const raw = dv.getUint16(offset, true);
    offset += 2;
    if (raw !== 0xffff && raw > 0) totalBodyWaterL = round1(raw * massFactor);
  }

  let impedanceOhm: number | undefined;
  if ((flags & 0x0200) && offset + 2 <= bytes.length) {
    const raw = dv.getUint16(offset, true);
    offset += 2;
    if (raw !== 0xffff && raw > 0) {
      const ohm = round1(raw * 0.1);
      if (isSaneImpedance(ohm)) impedanceOhm = ohm;
    }
  }

  let weightKg: number | undefined;
  if ((flags & 0x0400) && offset + 2 <= bytes.length) {
    const raw = dv.getUint16(offset, true);
    offset += 2;
    const w = round2(raw * massFactor);
    if (isSaneWeightKg(w)) weightKg = w;
  }

  let heightCm: number | undefined;
  if ((flags & 0x0800) && offset + 2 <= bytes.length) {
    const raw = dv.getUint16(offset, true);
    offset += 2;
    if (raw !== 0xffff && raw > 0) {
      heightCm = isImperial ? round1(raw * 0.1 * 2.54) : round1(raw * 0.1);
    }
  }

  if (skeletalMuscleKg === undefined && musclePct !== undefined && weightKg !== undefined) {
    skeletalMuscleKg = round1(weightKg * (musclePct / 100));
  }

  if (weightKg === undefined && bodyFatPct === undefined && impedanceOhm === undefined) {
    return null;
  }

  return {
    protocol: "SIG_BODY_COMPOSITION",
    weightKg,
    impedanceOhm,
    bodyFatPct,
    skeletalMuscleKg,
    leanMassKg,
    totalBodyWaterL,
    bmrDeviceKcal,
    heightCm,
    isStabilized: true,
    unit: isImperial ? "lb" : "kg",
    rawHex: bytesToHex(bytes),
  };
}

/**
 * 3. OKOK / Chipsea 0xCA Frame (GATT 0xFFB2/0xFFB3 or BLE Manufacturer Data)
 * Common layout (openScale / hass-ble-scales Chipsea v1.0 / v1.1 / v2.0):
 * - v2.0 (>= 14 bytes): [0xCA, ver(0x20|0x11|0x10), len, prod(4B), prop, status(0x01=locked), seq, weightHi, weightLo, impHi, impLo, ... checksum]
 * - compact v1.0 (8..13 bytes): [0xCA, ver, attr, weightHi, weightLo, impHi, impLo, checksum]
 */
export function parseOkokCaFrame(bytes: Uint8Array): ParsedBleScaleFrame | null {
  if (bytes.length < 7 || bytes[0] !== 0xca) return null;
  const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const version = bytes[1];

  // Extended v2.0 / v1.1 frame (>= 13 bytes)
  if (bytes.length >= 13 && (version === 0x20 || version === 0x11 || version === 0x10 || bytes[2] >= 0x09)) {
    const prop = bytes[7];
    const status = bytes[8];
    const isStabilized = (status & 0x01) !== 0 || (prop & 0x01) !== 0;

    // Unit bits in prop (bits 3..4): 00=kg, 01=jin, 10=lb
    const unitCode = (prop >> 3) & 0x03;
    const unit: "kg" | "lb" | "jin" = unitCode === 2 ? "lb" : unitCode === 1 ? "jin" : "kg";

    // Decimal precision bits (bits 1..2): 00=/10, 01=/1, 10=/100 (or /100 when raw > 3500)
    const decCode = (prop >> 1) & 0x03;
    const rawWeight = dv.getUint16(10, false);
    const divisor = decCode === 2 || rawWeight > 3500 ? 100 : decCode === 1 ? 1 : 10;
    const weightKg = convertToKg(rawWeight / divisor, unit);
    if (!isSaneWeightKg(weightKg)) return null;

    let impedanceOhm: number | undefined;
    if (bytes.length >= 14) {
      const rawImp = dv.getUint16(12, false);
      if (rawImp > 0 && rawImp !== 0xffff) {
        const candidate = rawImp > 1500 ? round1(rawImp / 10) : rawImp;
        if (isSaneImpedance(candidate)) impedanceOhm = candidate;
      }
    }

    return {
      protocol: "OKOK_CHIPSEA_CA",
      weightKg,
      impedanceOhm,
      isStabilized,
      unit,
      rawHex: bytesToHex(bytes),
    };
  }

  // Compact 0xCA v1 frame (7..12 bytes): [0xCA, ver, attr, wHi, wLo, impHi?, impLo?, cs]
  const attr = bytes[2];
  const isStabilized = (attr & 0x01) !== 0;
  const unitCode = (attr >> 3) & 0x03;
  const unit: "kg" | "lb" | "jin" = unitCode === 2 ? "lb" : unitCode === 1 ? "jin" : "kg";
  const rawWeight = dv.getUint16(3, false);
  const divisor = ((attr >> 1) & 0x03) === 2 || rawWeight > 3500 ? 100 : 10;
  const weightKg = convertToKg(rawWeight / divisor, unit);
  if (!isSaneWeightKg(weightKg)) return null;

  let impedanceOhm: number | undefined;
  if (bytes.length >= 7) {
    const rawImp = dv.getUint16(5, false);
    if (rawImp > 0 && rawImp !== 0xffff) {
      const candidate = rawImp > 1500 ? round1(rawImp / 10) : rawImp;
      if (isSaneImpedance(candidate)) impedanceOhm = candidate;
    }
  }

  return {
    protocol: "OKOK_CHIPSEA_CA",
    weightKg,
    impedanceOhm,
    isStabilized,
    unit,
    rawHex: bytesToHex(bytes),
  };
}

/**
 * 4. OKOK Passive Broadcast Manufacturer Data (v11 / v20 / Yoda / B-Max BM-A15)
 * Common manufacturer payloads (without the 2-byte company ID, which Web Bluetooth exposes as the Map key):
 * - Starts with 0xCA -> delegates to parseOkokCaFrame
 * - Legacy OKOK 11..19 bytes (company ID 0x00C0 / 0x02C0 / 0xC000 / 0x06C0 / 0x20CA):
 *   bytes[0]=version (0x10..0x24), bytes[1]=weightHi, bytes[2]=weightLo, ... or
 *   bytes[0]=attr, bytes[1..2]=weight BE, bytes[3..4]=impedance BE
 */
export function parseOkokManufacturerData(companyId: number, bytes: Uint8Array): ParsedBleScaleFrame | null {
  if (bytes.length < 6) return null;

  // Some chips put 0xCA directly inside manufacturer payload
  if (bytes[0] === 0xca) {
    const frame = parseOkokCaFrame(bytes);
    return frame ? { ...frame, protocol: "OKOK_CHIPSEA_ADV" } : null;
  }

  // Some chips put 0xCA as the low byte of companyId (e.g. 0x10CA, 0x20CA) -> reconstruct full 0xCA packet
  if ((companyId & 0xff) === 0xca) {
    const full = new Uint8Array(bytes.length + 2);
    full[0] = companyId & 0xff;
    full[1] = (companyId >> 8) & 0xff;
    full.set(bytes, 2);
    const frame = parseOkokCaFrame(full);
    return frame ? { ...frame, protocol: "OKOK_CHIPSEA_ADV" } : null;
  }

  const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);

  // Yoda1 / OKOK v20 0xC0 Broadcast (raw 15B: [0xC0, seq, wHi, wLo, impHi, impLo, rsv0, rsv1, flags, mac(6B)])
  // Web Bluetooth strips the first 2 bytes into LE companyId = (seq << 8) | 0xC0, leaving payload `bytes` (>= 7B, typically 13B):
  //   bytes[0..1] = weight (uint16 BE)
  //   bytes[2..3] = impedance (uint16 BE; 0x1388 / 5000 is Yoda1's constant placeholder when BIA is absent)
  //   bytes[4..5] = reserved / product bytes (typically 0x00, 0x00)
  //   bytes[6]    = flags (bit 5 = 0x20 always set; bit 0 = stabilized; bits 1..2 = decimal precision; bits 3..4 = unit)
  if ((companyId & 0xff) === 0xc0 && bytes.length >= 7 && (bytes[6] & 0xe0) === 0x20) {
    const flags = bytes[6];
    const isStabilized = (flags & 0x01) !== 0;
    const decBits = (flags >> 1) & 0x03;
    const unitBits = (flags >> 3) & 0x03;
    const unit: "kg" | "lb" | "jin" = unitBits === 2 || unitBits === 3 ? "lb" : unitBits === 1 ? "jin" : "kg";
    const divisor = decBits === 2 ? 100 : decBits === 1 ? 1 : 10;

    const rawWeight = dv.getUint16(0, false);
    if (rawWeight === 0) return null;

    const weightKg = convertToKg(rawWeight / divisor, unit);
    if (!isSaneWeightKg(weightKg)) return null;

    let impedanceOhm: number | undefined;
    const rawImp = dv.getUint16(2, false);
    // 0x1388 (5000) is Yoda1's fixed placeholder when no real electrical impedance is measured
    if (rawImp > 0 && rawImp !== 0xffff && rawImp !== 0x1388) {
      const candidate = rawImp > 1500 ? round1(rawImp / 10) : rawImp;
      if (isSaneImpedance(candidate)) impedanceOhm = candidate;
    }

    return {
      protocol: "OKOK_CHIPSEA_ADV",
      weightKg,
      impedanceOhm,
      isStabilized,
      unit,
      rawHex: bytesToHex(bytes),
    };
  }

  // Classic OKOK v11/v20 Chipsea broadcast (company ID low/high byte 0xC0, e.g. 0x00C0, 0x02C0, 0xC000, 0x06C0)
  const isChipseaCompany =
    (companyId & 0xff) === 0xc0 ||
    ((companyId >> 8) & 0xff) === 0xc0 ||
    companyId === 0xffff;

  if (isChipseaCompany && bytes.length >= 10) {
    // Check checksum if 11+ bytes: XOR of bytes[0..n-2] or sum
    const attr = bytes[0];
    const isStabilized = (attr & 0x01) !== 0;
    const decBits = (attr >> 1) & 0x03;
    const unitBits = (attr >> 3) & 0x03;
    const unit: "kg" | "lb" | "jin" = unitBits === 2 ? "lb" : unitBits === 1 ? "jin" : "kg";
    const divisor = decBits === 2 ? 100 : decBits === 1 ? 1 : 10;

    // Weight at bytes[1..2] big-endian (OKOK v11) or bytes[2..3] big-endian
    let rawWeight = dv.getUint16(1, false);
    let weightKg = convertToKg(rawWeight / (rawWeight > 3500 ? 100 : divisor), unit);
    let impOffset = 3;

    if (!isSaneWeightKg(weightKg) && bytes.length >= 6) {
      rawWeight = dv.getUint16(2, false);
      weightKg = convertToKg(rawWeight / (rawWeight > 3500 ? 100 : divisor), unit);
      impOffset = 4;
    }

    if (!isSaneWeightKg(weightKg)) return null;

    let impedanceOhm: number | undefined;
    if (impOffset + 2 <= bytes.length) {
      const rawImp = dv.getUint16(impOffset, false);
      if (rawImp > 0 && rawImp !== 0xffff) {
        const candidate = rawImp > 1500 ? round1(rawImp / 10) : rawImp;
        if (isSaneImpedance(candidate)) impedanceOhm = candidate;
      }
    }

    return {
      protocol: "OKOK_CHIPSEA_ADV",
      weightKg,
      impedanceOhm,
      isStabilized,
      unit,
      rawHex: bytesToHex(bytes),
    };
  }

  return null;
}

/**
 * 5. Chipsea 0xAC GATT Frame (used by many Chipsea/OKOK/Active Era scales over 0xFFB0/0xFFB2)
 * Format: 20 bytes starting with 0xAC, type byte at index 18 (0xD5 = weight, 0xD6 = impedance, or 0xFE/0xCF),
 * weight as uint16 LE / 100 or BE / 10 at standard offsets.
 */
export function parseChipseaAcFrame(bytes: Uint8Array): ParsedBleScaleFrame | null {
  if (bytes.length < 10 || bytes[0] !== 0xac) return null;
  const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);

  // Variant A: 20-byte Active Era / Chipsea frame (command byte at index 18)
  if (bytes.length >= 19 && (bytes[18] === 0xd5 || bytes[18] === 0xd6)) {
    const cmd = bytes[18];
    if (cmd === 0xd5) {
      const status = bytes[2];
      const isStabilized = status === 0x01 || status === 0xfe;
      const rawWeight = dv.getUint16(4, true);
      const weightKg = round2(rawWeight / 100);
      if (!isSaneWeightKg(weightKg)) return null;
      return {
        protocol: "CHIPSEA_AC_GATT",
        weightKg,
        isStabilized,
        unit: "kg",
        rawHex: bytesToHex(bytes),
      };
    }
    if (cmd === 0xd6) {
      const rawImp = dv.getUint16(4, true);
      const imp = rawImp > 1500 ? round1(rawImp / 10) : rawImp;
      if (!isSaneImpedance(imp)) return null;
      return {
        protocol: "CHIPSEA_AC_GATT",
        impedanceOhm: imp,
        isStabilized: true,
        unit: "kg",
        rawHex: bytesToHex(bytes),
      };
    }
  }

  // Variant B: Chipsea 0xAC 0x02/0x03 compact GATT notification: [0xAC, 0x02, status, ..., wHi, wLo, impHi, impLo, cs]
  if (bytes[1] === 0x02 || bytes[1] === 0x03) {
    const isStabilized = bytes[2] === 0xfe || bytes[2] === 0x01 || bytes[2] === 0xce;
    const rawWeight = dv.getUint16(4, false);
    const weightKg = round2(rawWeight / (rawWeight > 3500 ? 100 : 10));
    if (!isSaneWeightKg(weightKg)) return null;

    let impedanceOhm: number | undefined;
    if (bytes.length >= 8) {
      const rawImp = dv.getUint16(6, false);
      const candidate = rawImp > 1500 ? round1(rawImp / 10) : rawImp;
      if (isSaneImpedance(candidate)) impedanceOhm = candidate;
    }

    return {
      protocol: "CHIPSEA_AC_GATT",
      weightKg,
      impedanceOhm,
      isStabilized,
      unit: "kg",
      rawHex: bytesToHex(bytes),
    };
  }

  return null;
}

/**
 * 6. Qingniu / QN-Scale / Fitdays Protocol (0xFFF0/0xFFF1 & 0xFFE0/0xFFE1)
 * - Info packet (0x12): [0x12, 0x0B, ..., scaleFactorByte(bytes[10]: 1 => /100, 2 => /10)]
 * - Weight/Impedance packet (0x10): [0x10, 0x0B, proto, weightHi, weightLo, stabilized(0|1), r1Hi, r1Lo, r2Hi, r2Lo, checksum]
 */
export function parseQnScaleFrame(bytes: Uint8Array, weightDivisor = 100): ParsedBleScaleFrame | null {
  if (bytes.length < 7) return null;
  const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);

  // Protocol info frame (0x12)
  if (bytes[0] === 0x12 && bytes.length >= 11) {
    const scaleFlag = bytes[10];
    const qnScaleDivisor = scaleFlag === 2 ? 10 : 100;
    return {
      protocol: "QN_FITDAYS",
      isStabilized: false,
      unit: "kg",
      qnScaleDivisor,
      rawHex: bytesToHex(bytes),
    };
  }

  // Weight & resistance measurement frame (0x10)
  if (bytes[0] === 0x10 && bytes.length >= 10) {
    const rawWeight = dv.getUint16(3, false);
    const effectiveDivisor = rawWeight > 3500 ? 100 : weightDivisor;
    const weightKg = round2(rawWeight / effectiveDivisor);
    if (!isSaneWeightKg(weightKg)) return null;

    const isStabilized = bytes[5] === 0x01;
    const r1 = dv.getUint16(6, false);
    const r2 = dv.getUint16(8, false);

    let impedanceOhm: number | undefined;
    const rawR = r1 > 0 && r1 !== 0xffff ? r1 : r2;
    if (rawR > 0 && rawR !== 0xffff) {
      const candidate = rawR > 1500 ? round1(rawR / 10) : rawR;
      if (isSaneImpedance(candidate)) impedanceOhm = candidate;
    }

    return {
      protocol: "QN_FITDAYS",
      weightKg,
      impedanceOhm,
      isStabilized,
      unit: "kg",
      rawHex: bytesToHex(bytes),
    };
  }

  return null;
}

/**
 * Builds Qingniu / QN-Scale initialization handshake packets (unit = kg + current timestamp).
 * Checksum is low byte of sum of preceding bytes.
 */
export function buildQnHandshakePackets(now = new Date()): Uint8Array[] {
  const unitPacket = new Uint8Array([0x13, 0x09, 0x15, 0x01, 0x10, 0x00, 0x00, 0x00, 0x00]);
  unitPacket[8] = unitPacket.slice(0, 8).reduce((acc, b) => (acc + b) & 0xff, 0);

  // Epoch offset from 2000-01-01 00:00:00 UTC in seconds
  const secSince2000 = Math.max(0, Math.floor((now.getTime() - Date.UTC(2000, 0, 1)) / 1000));
  const timePacket = new Uint8Array([
    0x02,
    0x09,
    0x15,
    secSince2000 & 0xff,
    (secSince2000 >> 8) & 0xff,
    (secSince2000 >> 16) & 0xff,
    (secSince2000 >> 24) & 0xff,
    0x00,
    0x00,
  ]);
  timePacket[8] = timePacket.slice(0, 8).reduce((acc, b) => (acc + b) & 0xff, 0);

  return [unitPacket, timePacket];
}

/**
 * Auto-detects and parses a GATT notification payload from any supported scale characteristic.
 */
export function parseScaleGattNotification(
  characteristicUuid: string | number,
  bytes: Uint8Array,
  opts?: { qnWeightDivisor?: number },
): ParsedBleScaleFrame | null {
  const norm =
    typeof characteristicUuid === "number"
      ? characteristicUuid.toString(16).toLowerCase()
      : characteristicUuid.toLowerCase();

  if (norm.includes("2a9d")) {
    return parseSigWeightMeasurement(bytes);
  }
  if (norm.includes("2a9c")) {
    return parseSigBodyComposition(bytes);
  }
  if (norm.includes("fff1") || norm.includes("ffe1") || norm.includes("ffe2")) {
    return parseQnScaleFrame(bytes, opts?.qnWeightDivisor ?? 100) ?? parseOkokCaFrame(bytes) ?? parseChipseaAcFrame(bytes);
  }
  if (norm.includes("ffb2") || norm.includes("ffb3")) {
    return parseOkokCaFrame(bytes) ?? parseChipseaAcFrame(bytes) ?? parseQnScaleFrame(bytes, opts?.qnWeightDivisor ?? 100);
  }

  // Generic fallback order when characteristic UUID is vendor-custom
  return (
    parseOkokCaFrame(bytes) ??
    parseChipseaAcFrame(bytes) ??
    parseQnScaleFrame(bytes, opts?.qnWeightDivisor ?? 100) ??
    parseSigBodyComposition(bytes) ??
    parseSigWeightMeasurement(bytes)
  );
}
