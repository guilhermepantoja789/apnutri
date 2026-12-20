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
    .replace(/\([^)]*\)/g, " ")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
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

function matchColumn(norm: string): keyof ParsedBiaRecord | `seg.${keyof SegmentalBiaData}` | null {
  if (/^(test date|date|data|data exame|data avaliacao|recorded at|recordedat)$/.test(norm)) return "recordedAt";
  if (/^(device|aparelho|modelo|inbody type)$/.test(norm)) return "deviceModel";
  if (/^(weight|peso|peso kg|weight kg)$/.test(norm) || norm.startsWith("weight ") || norm.startsWith("peso "))
    return "weightKg";
  if (/^(height|altura|estatura|height cm|altura cm)$/.test(norm)) return "heightCm";
  if (/^(pbf|pgc|percent body fat|body fat|body fat pct|gordura corporal|percentual de gordura)$/.test(norm) || norm.includes("pbf") || norm.includes("percent body fat"))
    return "bodyFatPct";
  if (/^(bfm|body fat mass|fat mass|massa de gordura|massa gorda)$/.test(norm) || norm.includes("body fat mass"))
    return "fatMassKg";
  if (/^(ffm|fat free mass|lean mass|massa magra|massa livre de gordura|mlg)$/.test(norm) || norm.includes("fat free mass"))
    return "leanMassKg";
  if (/^(smm|skeletal muscle mass|massa muscular esqueletica|mme|muscle mass)$/.test(norm) || norm.includes("skeletal muscle"))
    return "skeletalMuscleKg";
  if (/^(tbw|total body water|agua corporal total|agua corporal)$/.test(norm) || norm.includes("total body water"))
    return "totalBodyWaterL";
  if (/^(vfl|visceral fat level|visceral fat|gordura visceral|nivel de gordura visceral)$/.test(norm) || norm.includes("visceral"))
    return "visceralFatLevel";
  if (/^(bmc|bone mineral content|bone mass|massa ossea)$/.test(norm) || norm.includes("mineral"))
    return "boneMassKg";
  if (/^(bmr|basal metabolic rate|tmb|taxa metabolica basal)$/.test(norm) || norm.includes("basal metabolic"))
    return "bmrDeviceKcal";
  if (/^(phase angle|angulo de fase|whole body phase angle)$/.test(norm) || norm.includes("phase angle"))
    return "phaseAngleDeg";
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
  const headers = splitCsvLine(first, delimiter).slice(0, 100).map(normalizeHeader);
  const mapped = headers.map(matchColumn);

  const records: ParsedBiaRecord[] = [];
  const limit = Math.min(lines.length, MAX_CSV_ROWS + 1);
  for (let i = 1; i < limit; i++) {
    const cols = splitCsvLine(lines[i], delimiter);
    const rec: ParsedBiaRecord = {};
    const seg: SegmentalBiaData = {};

    for (let c = 0; c < mapped.length; c++) {
      const target = mapped[c];
      const raw = cols[c];
      if (!target || !raw) continue;

      if (target === "recordedAt") {
        rec.recordedAt = sanitizeCsvText(raw, 40);
      } else if (target === "deviceModel") {
        rec.deviceModel = sanitizeCsvText(raw, 80);
      } else if (target.startsWith("seg.")) {
        const key = target.slice(4) as keyof SegmentalBiaData;
        const n = parseNumber(raw);
        if (n !== undefined && n >= 0 && n <= 150) seg[key] = n;
      } else {
        const n = parseNumber(raw);
        if (n !== undefined && n >= 0 && n <= 10000) {
          (rec as Record<string, unknown>)[target] = n;
        }
      }
    }

    if (Object.keys(seg).length > 0) rec.segmentalData = seg;
    if (rec.weightKg !== undefined || rec.bodyFatPct !== undefined || rec.skeletalMuscleKg !== undefined) {
      records.push(rec);
    }
  }
  return records;
}
