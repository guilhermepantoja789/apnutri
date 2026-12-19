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

function parseNumber(val: string | undefined): number | undefined {
  if (!val) return undefined;
  const cleaned = val.trim().replace(/[^\d.,-]/g, "").replace(",", ".");
  if (!cleaned) return undefined;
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
  const lines = csvText
    .replace(/^\uFEFF/, "")
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  if (lines.length < 2) return [];

  const first = lines[0];
  const delimiter = (first.match(/;/g)?.length || 0) > (first.match(/,/g)?.length || 0) ? ";" : ",";
  const headers = splitCsvLine(first, delimiter).map(normalizeHeader);
  const mapped = headers.map(matchColumn);

  const records: ParsedBiaRecord[] = [];
  for (let i = 1; i < lines.length; i++) {
    const cols = splitCsvLine(lines[i], delimiter);
    const rec: ParsedBiaRecord = {};
    const seg: SegmentalBiaData = {};

    for (let c = 0; c < mapped.length; c++) {
      const target = mapped[c];
      const raw = cols[c];
      if (!target || !raw) continue;

      if (target === "recordedAt") {
        rec.recordedAt = raw;
      } else if (target === "deviceModel") {
        rec.deviceModel = raw;
      } else if (target.startsWith("seg.")) {
        const key = target.slice(4) as keyof SegmentalBiaData;
        const n = parseNumber(raw);
        if (n !== undefined) seg[key] = n;
      } else {
        const n = parseNumber(raw);
        if (n !== undefined) {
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
