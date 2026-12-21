export interface SegmentalBiaData {
  rightArmKg?: number;
  leftArmKg?: number;
  trunkKg?: number;
  rightLegKg?: number;
  leftLegKg?: number;
}

export interface ParsedBiaRecord {
  recordedAt?: string;
  deviceModel?: string;
  weightKg?: number;
  heightCm?: number;
  bodyFatPct?: number;
  fatMassKg?: number;
  leanMassKg?: number;
  skeletalMuscleKg?: number;
  totalBodyWaterL?: number;
  visceralFatLevel?: number;
  boneMassKg?: number;
  bmrDeviceKcal?: number;
  phaseAngleDeg?: number;
  resistanceOhm?: number;
  waistCm?: number;
  hipCm?: number;
  bmi?: number;
  whr?: number;
  segmentalData?: SegmentalBiaData;
}

function normalizeHeader(h: string): string {
  return h
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .toLowerCase()
    .replace(/%/g, " pct ")
    .replace(/\([^)]*\)/g, " ")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

function headerIndicatesPercent(rawHeader: string): boolean {
  const lower = rawHeader
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .toLowerCase();
  return lower.includes("%") || /\b(pct|percent|percentual|taxa|rate)\b/.test(lower);
}

const MAX_CSV_BYTES = 2 * 1024 * 1024; // 2 MB
const MAX_CSV_ROWS = 1000;

function sanitizeCsvText(val: string, maxLen = 120): string {
  const trimmed = val.trim().slice(0, maxLen);
  // Neutralize CSV formula injection (Excel/Sheets)
  return /^[=+\-@\t\r]/.test(trimmed) ? trimmed.replace(/^[=+\-@\t\r]+/, "").trim() : trimmed;
}

function parseNumber(val: string | undefined): number | undefined {
  if (!val) return undefined;
  let cleaned = val.trim().replace(/[^\d.,-]/g, "");
  if (!cleaned) return undefined;
  const lastDot = cleaned.lastIndexOf(".");
  const lastComma = cleaned.lastIndexOf(",");
  if (lastDot !== -1 && lastComma !== -1) {
    // Both separators present: whichever appears last is the decimal separator
    if (lastComma > lastDot) {
      cleaned = cleaned.replace(/\./g, "").replace(",", ".");
    } else {
      cleaned = cleaned.replace(/,/g, "");
    }
  } else if (lastComma !== -1) {
    // Single or multiple commas: if pattern looks like thousands (e.g. 1,720), drop commas; else decimal
    const parts = cleaned.split(",");
    if (parts.length === 2 && parts[1].length === 3 && /^\d{1,3}$/.test(parts[0].replace("-", ""))) {
      cleaned = cleaned.replace(/,/g, "");
    } else {
      cleaned = cleaned.replace(/,/g, ".");
    }
  }
  const n = Number(cleaned);
  return Number.isFinite(n) ? n : undefined;
}

function splitCsvLine(line: string, delimiter: string): string[] {
  const out: string[] = [];
  let current = "";
  let inQuotes = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        current += '"';
        i++;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === delimiter && !inQuotes) {
      out.push(current.trim());
      current = "";
    } else {
      current += ch;
    }
  }
  out.push(current.trim());
  return out;
}

type ColumnTarget =
  | keyof ParsedBiaRecord
  | `seg.${keyof SegmentalBiaData}`
  | "bodyWaterPct"
  | "skeletalMusclePct";

function matchColumn(norm: string, rawHeader: string): ColumnTarget | null {
  const isPct = headerIndicatesPercent(rawHeader);
  if (/^(test date|date|time|measurement time|time of measurement|data|data exame|data avaliacao|data da medicao|data hora|horario|recorded at|recordedat)$/.test(norm))
    return "recordedAt";
  if (/^(device|aparelho|modelo|balanca|scale|inbody type)$/.test(norm)) return "deviceModel";
  if (/^(weight|peso|peso kg|weight kg|peso corporal)$/.test(norm) || norm.startsWith("weight ") || norm.startsWith("peso "))
    return "weightKg";
  if (/^(height|altura|estatura|height cm|altura cm)$/.test(norm)) return "heightCm";
  if (
    /^(pbf|pgc|percent body fat|body fat|body fat pct|fat|fat rate|gordura|gordura corporal|percentual de gordura|taxa de gordura)$/.test(norm) ||
    norm.includes("pbf") ||
    norm.includes("percent body fat") ||
    norm.includes("taxa de gordura") ||
    (norm.includes("body fat") && !norm.includes("mass"))
  )
    return "bodyFatPct";
  if (/^(bfm|body fat mass|fat mass|massa de gordura|massa gorda)$/.test(norm) || norm.includes("body fat mass"))
    return "fatMassKg";
  if (
    /^(ffm|fat free mass|fat free weight|fat free body weight|lean mass|lean body mass|massa magra|massa livre de gordura|peso livre de gordura|mlg)$/.test(norm) ||
    norm.includes("fat free") ||
    norm.includes("livre de gordura")
  )
    return "leanMassKg";
  if (
    /^(smm|skeletal muscle mass|skeletal muscle|massa muscular esqueletica|massa muscular|mme|muscle mass|muscle|musculo|musculo esqueletico|taxa muscular|muscle rate)$/.test(norm) ||
    norm.includes("skeletal muscle") ||
    norm.includes("massa muscular") ||
    norm.includes("muscle rate")
  ) {
    return isPct || norm.includes("rate") || norm.includes("taxa") ? "skeletalMusclePct" : "skeletalMuscleKg";
  }
  if (
    /^(tbw|total body water|body water|water|agua corporal total|agua corporal|agua|umidade|hidratacao|water rate)$/.test(norm) ||
    norm.includes("total body water") ||
    norm.includes("body water") ||
    norm.includes("agua corporal") ||
    norm.includes("umidade")
  ) {
    return isPct || norm === "umidade" || norm.includes("water rate") ? "bodyWaterPct" : "totalBodyWaterL";
  }
  if (/^(vfl|visceral fat level|visceral fat|visceral|gordura visceral|nivel de gordura visceral|indice visceral)$/.test(norm) || norm.includes("visceral"))
    return "visceralFatLevel";
  if (/^(bmc|bone mineral content|bone mass|bone|massa ossea|osso|ossos)$/.test(norm) || norm.includes("mineral") || norm.includes("massa ossea"))
    return "boneMassKg";
  if (
    /^(bmr|basal metabolic rate|basal metabolism|metabolism|metabolismo|metabolismo basal|tmb|taxa metabolica basal)$/.test(norm) ||
    norm.includes("basal metabolic") ||
    norm.includes("metabolismo")
  )
    return "bmrDeviceKcal";
  if (/^(phase angle|angulo de fase|whole body phase angle)$/.test(norm) || norm.includes("phase angle"))
    return "phaseAngleDeg";
  if (/^(impedance|resistance|impedancia|resistencia|bioimpedancia ohm)$/.test(norm) || norm.includes("impedanc") || norm.includes("resistenc"))
    return "resistanceOhm";
  if (/^(bmi|imc)$/.test(norm)) return "bmi";
  if (/^(whr|rcq|waist hip ratio|relacao cintura quadril)$/.test(norm)) return "whr";
  if (/^(waist|cintura|waist cm)$/.test(norm)) return "waistCm";
  if (/^(hip|quadril|hip cm)$/.test(norm)) return "hipCm";
  if (norm.includes("right arm") || norm.includes("braco direito")) return "seg.rightArmKg";
  if (norm.includes("left arm") || norm.includes("braco esquerdo")) return "seg.leftArmKg";
  if (norm.includes("trunk") || norm.includes("tronco")) return "seg.trunkKg";
  if (norm.includes("right leg") || norm.includes("perna direita")) return "seg.rightLegKg";
  if (norm.includes("left leg") || norm.includes("perna esquerda")) return "seg.leftLegKg";
  return null;
}

export function parseBiaCsv(csvText: string): ParsedBiaRecord[] {
  if (csvText.length > MAX_CSV_BYTES) {
    throw new Error("CSV excede o limite máximo permitido de 2 MB.");
  }
  const lines = csvText
    .replace(/^\uFEFF/, "")
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  if (lines.length < 2) return [];

  const first = lines[0];
  const delimiter = (first.match(/;/g)?.length || 0) > (first.match(/,/g)?.length || 0) ? ";" : ",";
  const rawHeaders = splitCsvLine(first, delimiter).slice(0, 100);
  const headers = rawHeaders.map(normalizeHeader);
  const mapped = headers.map((h, idx) => matchColumn(h, rawHeaders[idx] || ""));
  const looksLikeOkok = headers.some((h) => h.includes("okok") || h === "umidade" || h === "metabolismo" || h.includes("measurement time"));

  const records: ParsedBiaRecord[] = [];
  const limit = Math.min(lines.length, MAX_CSV_ROWS + 1);
  for (let i = 1; i < limit; i++) {
    const cols = splitCsvLine(lines[i], delimiter);
    const rec: ParsedBiaRecord = {};
    const seg: SegmentalBiaData = {};
    let bodyWaterPct: number | undefined;
    let skeletalMusclePct: number | undefined;

    for (let c = 0; c < mapped.length; c++) {
      const target = mapped[c];
      const raw = cols[c];
      if (!target || !raw) continue;

      if (target === "recordedAt") {
        rec.recordedAt = sanitizeCsvText(raw, 40);
      } else if (target === "deviceModel") {
        rec.deviceModel = sanitizeCsvText(raw, 80);
      } else if (target === "bodyWaterPct") {
        const n = parseNumber(raw);
        if (n !== undefined && n > 0 && n <= 100) bodyWaterPct = n;
      } else if (target === "skeletalMusclePct") {
        const n = parseNumber(raw);
        if (n !== undefined && n > 0 && n <= 100) skeletalMusclePct = n;
      } else if (target.startsWith("seg.")) {
        const key = target.slice(4) as keyof SegmentalBiaData;
        const n = parseNumber(raw);
        if (n !== undefined && n >= 0 && n <= 150) seg[key] = n;
      } else {
        const n = parseNumber(raw);
        if (n !== undefined && n >= 0 && n <= 10000) {
          // If cell itself carries a "%" on water or muscle columns, treat as percentage
          if (target === "totalBodyWaterL" && raw.includes("%") && n <= 100) {
            bodyWaterPct = n;
          } else if (target === "skeletalMuscleKg" && raw.includes("%") && n <= 100) {
            skeletalMusclePct = n;
          } else {
            (rec as Record<string, unknown>)[target] = n;
          }
        }
      }
    }

    if (rec.weightKg !== undefined) {
      if (rec.totalBodyWaterL === undefined && bodyWaterPct !== undefined) {
        rec.totalBodyWaterL = Math.round(rec.weightKg * (bodyWaterPct / 100) * 10) / 10;
      }
      if (rec.skeletalMuscleKg === undefined && skeletalMusclePct !== undefined) {
        rec.skeletalMuscleKg = Math.round(rec.weightKg * (skeletalMusclePct / 100) * 10) / 10;
      }
      if (rec.bodyFatPct !== undefined) {
        if (rec.fatMassKg === undefined) {
          rec.fatMassKg = Math.round(rec.weightKg * (rec.bodyFatPct / 100) * 10) / 10;
        }
        if (rec.leanMassKg === undefined && rec.fatMassKg !== undefined) {
          rec.leanMassKg = Math.round((rec.weightKg - rec.fatMassKg) * 10) / 10;
        }
      }
    }
    if (!rec.deviceModel && looksLikeOkok) {
      rec.deviceModel = "B-Max BM-A15 / OKOK (CSV)";
    }

    if (Object.keys(seg).length > 0) rec.segmentalData = seg;
    if (rec.weightKg !== undefined || rec.bodyFatPct !== undefined || rec.skeletalMuscleKg !== undefined) {
      records.push(rec);
    }
  }
  return records;
}
