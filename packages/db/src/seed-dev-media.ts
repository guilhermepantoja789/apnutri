import { createHash } from "crypto";
import { mkdir, writeFile, stat } from "fs/promises";
import { createRequire } from "module";
import path from "path";

const localRequire = createRequire(path.join(process.cwd(), "package.json"));

type SharpPipeline = {
  webp(opts: { quality: number }): { toBuffer(): Promise<Buffer> };
  jpeg(opts: { quality: number; mozjpeg?: boolean }): { toBuffer(): Promise<Buffer> };
  png(): { toBuffer(): Promise<Buffer> };
};
type SharpFn = (input: Buffer) => SharpPipeline;

let cachedSharp: SharpFn | null = null;
function getSharp(): SharpFn {
  if (!cachedSharp) {
    cachedSharp = localRequire("sharp") as SharpFn;
  }
  return cachedSharp;
}

export function resolveUploadRoot(): string {
  return process.env.UPLOAD_DIR || path.join(process.cwd(), "uploads");
}

function deterministicHex24(seedKey: string): string {
  return createHash("sha256").update(seedKey).digest("hex").slice(0, 24);
}

function hashNum(seed: string, salt = 0): number {
  const buf = createHash("sha256").update(`${seed}:${salt}`).digest();
  return buf.readUInt32BE(0);
}

async function writeAssetIfMissing(
  folder: string,
  filename: string,
  build: () => Promise<Buffer>,
  force = process.env.SEED_DEV_REGEN_MEDIA === "1",
): Promise<string> {
  const root = resolveUploadRoot();
  const dir = path.join(root, folder);
  await mkdir(dir, { recursive: true });
  const target = path.join(dir, filename);
  if (!force) {
    try {
      const s = await stat(target);
      if (s.size > 0) {
        return folder === "brand" ? `/uploads/brand/${filename}` : `/api/files/${folder}/${filename}`;
      }
    } catch {
      // create fresh
    }
  }
  const buf = await build();
  await writeFile(target, buf, { mode: 0o644 });
  return folder === "brand" ? `/uploads/brand/${filename}` : `/api/files/${folder}/${filename}`;
}

export interface DishVisualSpec {
  key: string;
  title: string;
  subtitle: string;
  kcal: number;
  proteinG: number;
  bgA: string;
  bgB: string;
  plateColor: string;
  primaryColor: string;
  secondaryColor: string;
  accentColor: string;
  herbColor: string;
  style?: "plate" | "bowl" | "board" | "cup" | "editorial";
}

function buildDishSvg(spec: DishVisualSpec): string {
  const w = 960;
  const h = 640;
  const n = hashNum(spec.key, 1);
  const style = spec.style || "plate";
  const cx = 480 + ((n % 36) - 18);
  const cy = 320 + (((n >> 4) % 20) - 10);

  // Subtle folded linen napkin + cutlery accents on table
  const tableAccents = `
    <g opacity="0.22">
      <rect x="-40" y="390" width="280" height="310" rx="22" transform="rotate(-14 100 545)" fill="#FFFDF8"/>
      <line x1="18" y1="435" x2="210" y2="390" stroke="#1C2B24" stroke-width="2" stroke-opacity="0.22"/>
      <line x1="28" y1="452" x2="220" y2="407" stroke="#1C2B24" stroke-width="2" stroke-opacity="0.16"/>
    </g>
    <g opacity="0.28">
      <rect x="816" y="130" width="14" height="350" rx="7" fill="#FFFDF8"/>
      <ellipse cx="823" cy="148" rx="18" ry="38" fill="#FFFDF8"/>
    </g>
  `;

  let centerArt = "";
  if (style === "bowl") {
    centerArt = `
      ${tableAccents}
      <ellipse cx="${cx}" cy="${cy + 26}" rx="252" ry="230" fill="#000000" opacity="0.18" filter="url(#blur)"/>
      <circle cx="${cx}" cy="${cy}" r="242" fill="${spec.plateColor}" stroke="#FFFFFF" stroke-opacity="0.75" stroke-width="6"/>
      <circle cx="${cx}" cy="${cy}" r="218" fill="${spec.bgB}" opacity="0.14"/>
      <circle cx="${cx}" cy="${cy}" r="204" fill="${spec.primaryColor}"/>
      <!-- Layered bowl segments -->
      <path d="M ${cx} ${cy} L ${cx - 196} ${cy - 44} A 200 200 0 0 1 ${cx + 24} ${cy - 198} Z" fill="${spec.secondaryColor}" opacity="0.94"/>
      <path d="M ${cx} ${cy} L ${cx + 24} ${cy - 198} A 200 200 0 0 1 ${cx + 196} ${cy + 14} Z" fill="${spec.accentColor}" opacity="0.9"/>
      <!-- Sliced creamy / egg / fruit centerpiece -->
      <ellipse cx="${cx - 72}" cy="${cy + 64}" rx="76" ry="50" transform="rotate(-18 ${cx - 72} ${cy + 64})" fill="#FFFDF8" opacity="0.96"/>
      <circle cx="${cx - 68}" cy="${cy + 62}" r="26" fill="#F2A631"/>
      <circle cx="${cx - 74}" cy="${cy + 56}" r="7" fill="#FFFDF8" opacity="0.55"/>
      <!-- Fresh greens & berries -->
      <circle cx="${cx + 80}" cy="${cy + 76}" r="34" fill="${spec.herbColor}"/>
      <circle cx="${cx + 118}" cy="${cy + 42}" r="26" fill="${spec.herbColor}" opacity="0.88"/>
      <circle cx="${cx + 50}" cy="${cy + 108}" r="24" fill="${spec.herbColor}" opacity="0.82"/>
      <circle cx="${cx - 102}" cy="${cy - 78}" r="18" fill="#FFFDF8" opacity="0.88"/>
      <circle cx="${cx - 54}" cy="${cy - 114}" r="15" fill="#FFFDF8" opacity="0.88"/>
      <circle cx="${cx - 14}" cy="${cy - 84}" r="14" fill="#FFFDF8" opacity="0.88"/>
      <circle cx="${cx + 86}" cy="${cy - 78}" r="20" fill="#E85D4A" opacity="0.92"/>
      <circle cx="${cx + 126}" cy="${cy - 36}" r="17" fill="#E85D4A" opacity="0.88"/>
      <circle cx="${cx + 46}" cy="${cy - 106}" r="16" fill="#E85D4A" opacity="0.86"/>
      <!-- Creamy yogurt / tahini drizzle + seeds -->
      <path d="M ${cx - 124} ${cy + 12} Q ${cx - 34} ${cy - 54} ${cx + 46} ${cy + 14} T ${cx + 138} ${cy - 16}" fill="none" stroke="#FFF9EE" stroke-width="6" stroke-linecap="round" opacity="0.78"/>
      <circle cx="${cx - 12}" cy="${cy - 18}" r="4" fill="#2A241E" opacity="0.65"/>
      <circle cx="${cx + 14}" cy="${cy - 4}" r="4" fill="#2A241E" opacity="0.65"/>
      <circle cx="${cx + 2}" cy="${cy + 22}" r="4" fill="#2A241E" opacity="0.65"/>
      <circle cx="${cx - 28}" cy="${cy + 12}" r="4" fill="#2A241E" opacity="0.65"/>
    `;
  } else if (style === "board") {
    centerArt = `
      ${tableAccents}
      <rect x="${cx - 310}" y="${cy - 185}" width="620" height="370" rx="48" fill="#000000" opacity="0.19" filter="url(#blur)" transform="translate(0 20)"/>
      <rect x="${cx - 310}" y="${cy - 185}" width="620" height="370" rx="48" fill="#8C5A3C"/>
      <rect x="${cx - 290}" y="${cy - 166}" width="580" height="332" rx="38" fill="#A56F4C" opacity="0.76"/>
      <circle cx="${cx + 258}" cy="${cy}" r="16" fill="#70462C" opacity="0.65"/>
      <!-- Artisan toasts / wraps -->
      <rect x="${cx - 245}" y="${cy - 118}" width="225" height="236" rx="34" fill="${spec.primaryColor}" stroke="#FFF7EA" stroke-width="7"/>
      <rect x="${cx - 2}" y="${cy - 118}" width="225" height="236" rx="34" fill="${spec.primaryColor}" stroke="#FFF7EA" stroke-width="7"/>
      <!-- Toppings -->
      <ellipse cx="${cx - 132}" cy="${cy - 10}" rx="78" ry="60" fill="${spec.secondaryColor}"/>
      <ellipse cx="${cx + 110}" cy="${cy + 8}" rx="82" ry="62" fill="${spec.accentColor}"/>
      <circle cx="${cx - 144}" cy="${cy - 22}" r="28" fill="#FFFDF8"/>
      <circle cx="${cx - 144}" cy="${cy - 22}" r="15" fill="#F2B134"/>
      <circle cx="${cx + 88}" cy="${cy - 12}" r="20" fill="${spec.herbColor}"/>
      <circle cx="${cx + 134}" cy="${cy + 22}" r="22" fill="${spec.herbColor}" opacity="0.9"/>
      <circle cx="${cx - 88}" cy="${cy + 54}" r="16" fill="${spec.herbColor}" opacity="0.92"/>
      <circle cx="${cx + 118}" cy="${cy - 44}" r="13" fill="#E85D4A"/>
      <circle cx="${cx + 68}" cy="${cy + 42}" r="12" fill="#E85D4A"/>
    `;
  } else if (style === "cup") {
    centerArt = `
      ${tableAccents}
      <ellipse cx="${cx}" cy="${cy + 30}" rx="215" ry="200" fill="#000000" opacity="0.16" filter="url(#blur)"/>
      <circle cx="${cx}" cy="${cy}" r="210" fill="${spec.plateColor}" stroke="#FFFFFF" stroke-opacity="0.75" stroke-width="5"/>
      <circle cx="${cx}" cy="${cy}" r="172" fill="${spec.primaryColor}"/>
      <circle cx="${cx}" cy="${cy}" r="138" fill="${spec.secondaryColor}" opacity="0.88"/>
      <path d="M ${cx - 94} ${cy - 24} Q ${cx} ${cy - 110} ${cx + 94} ${cy - 24} Q ${cx} ${cy + 68} ${cx - 94} ${cy - 24} Z" fill="${spec.accentColor}" opacity="0.78"/>
      <circle cx="${cx - 38}" cy="${cy - 28}" r="22" fill="#FFFDF8" opacity="0.88"/>
      <circle cx="${cx + 32}" cy="${cy + 18}" r="18" fill="${spec.herbColor}"/>
      <circle cx="${cx + 62}" cy="${cy - 18}" r="14" fill="${spec.herbColor}" opacity="0.85"/>
      <circle cx="${cx - 52}" cy="${cy + 44}" r="12" fill="#FFFDF8" opacity="0.75"/>
    `;
  } else if (style === "editorial") {
    centerArt = `
      <rect x="78" y="64" width="804" height="512" rx="40" fill="#FFFDF8" opacity="0.14"/>
      <circle cx="670" cy="270" r="185" fill="${spec.primaryColor}" opacity="0.9"/>
      <circle cx="560" cy="390" r="135" fill="${spec.secondaryColor}" opacity="0.86"/>
      <circle cx="745" cy="400" r="98" fill="${spec.accentColor}" opacity="0.88"/>
      <circle cx="515" cy="210" r="58" fill="${spec.herbColor}" opacity="0.88"/>
      <!-- Minimalist visual card motif (no text) -->
      <rect x="132" y="168" width="248" height="24" rx="12" fill="#FFFDF8" opacity="0.9"/>
      <rect x="132" y="214" width="196" height="16" rx="8" fill="#FFFDF8" opacity="0.62"/>
      <rect x="132" y="248" width="224" height="16" rx="8" fill="#FFFDF8" opacity="0.48"/>
      <rect x="132" y="308" width="150" height="44" rx="22" fill="${spec.accentColor}"/>
      <circle cx="158" cy="330" r="10" fill="#FFFDF8" opacity="0.85"/>
      <rect x="178" y="324" width="76" height="12" rx="6" fill="#FFFDF8" opacity="0.85"/>
    `;
  } else {
    centerArt = `
      ${tableAccents}
      <ellipse cx="${cx}" cy="${cy + 28}" rx="262" ry="234" fill="#000000" opacity="0.18" filter="url(#blur)"/>
      <circle cx="${cx}" cy="${cy}" r="250" fill="${spec.plateColor}"/>
      <circle cx="${cx}" cy="${cy}" r="222" fill="none" stroke="#1C2B24" stroke-opacity="0.08" stroke-width="2.5"/>
      <circle cx="${cx}" cy="${cy}" r="208" fill="#FFFFFF" opacity="0.48"/>
      <!-- Leafy salad bed -->
      <circle cx="${cx - 96}" cy="${cy - 58}" r="72" fill="${spec.herbColor}" opacity="0.88"/>
      <circle cx="${cx - 134}" cy="${cy + 18}" r="60" fill="${spec.herbColor}" opacity="0.8"/>
      <circle cx="${cx - 60}" cy="${cy - 114}" r="54" fill="${spec.herbColor}" opacity="0.92"/>
      <!-- Main protein fillet with sear marks -->
      <rect x="${cx - 18}" y="${cy - 122}" width="192" height="114" rx="50" transform="rotate(14 ${cx + 78} ${cy - 65})" fill="${spec.primaryColor}"/>
      <line x1="${cx + 16}" y1="${cy - 102}" x2="${cx + 50}" y2="${cy - 18}" stroke="#5A2E1A" stroke-opacity="0.28" stroke-width="7" stroke-linecap="round"/>
      <line x1="${cx + 60}" y1="${cy - 94}" x2="${cx + 94}" y2="${cy - 10}" stroke="#5A2E1A" stroke-opacity="0.28" stroke-width="7" stroke-linecap="round"/>
      <line x1="${cx + 104}" y1="${cy - 86}" x2="${cx + 138}" y2="${cy - 2}" stroke="#5A2E1A" stroke-opacity="0.28" stroke-width="7" stroke-linecap="round"/>
      <!-- Grain / Carb side -->
      <ellipse cx="${cx - 68}" cy="${cy + 88}" rx="94" ry="68" fill="${spec.secondaryColor}"/>
      <circle cx="${cx - 96}" cy="${cy + 74}" r="8" fill="#FFFDF8" opacity="0.78"/>
      <circle cx="${cx - 56}" cy="${cy + 98}" r="7" fill="#FFFDF8" opacity="0.78"/>
      <circle cx="${cx - 34}" cy="${cy + 70}" r="7" fill="#FFFDF8" opacity="0.78"/>
      <circle cx="${cx - 78}" cy="${cy + 114}" r="6" fill="#FFFDF8" opacity="0.7"/>
      <!-- Roasted veggies / beans / sweet potato -->
      <circle cx="${cx + 84}" cy="${cy + 74}" r="50" fill="${spec.accentColor}"/>
      <circle cx="${cx + 134}" cy="${cy + 36}" r="32" fill="${spec.accentColor}" opacity="0.9"/>
      <circle cx="${cx + 28}" cy="${cy + 114}" r="28" fill="${spec.accentColor}" opacity="0.84"/>
      <!-- Cherry tomatoes, lemon & herb garnish -->
      <circle cx="${cx + 54}" cy="${cy - 48}" r="11" fill="${spec.herbColor}"/>
      <circle cx="${cx + 94}" cy="${cy - 36}" r="9" fill="${spec.herbColor}"/>
      <circle cx="${cx - 96}" cy="${cy - 48}" r="16" fill="#E85D4A"/>
      <circle cx="${cx - 126}" cy="${cy + 8}" r="14" fill="#E85D4A"/>
      <circle cx="${cx - 64}" cy="${cy - 8}" r="13" fill="#F4C152"/>
      <circle cx="${cx + 118}" cy="${cy + 94}" r="14" fill="#F4C152" opacity="0.92"/>
    `;
  }

  return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}">
  <defs>
    <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="${spec.bgA}"/>
      <stop offset="100%" stop-color="${spec.bgB}"/>
    </linearGradient>
    <radialGradient id="spot" cx="50%" cy="46%" r="62%">
      <stop offset="0%" stop-color="#FFFFFF" stop-opacity="0.34"/>
      <stop offset="100%" stop-color="#000000" stop-opacity="0.18"/>
    </radialGradient>
    <filter id="blur" x="-20%" y="-20%" width="140%" height="140%">
      <feGaussianBlur stdDeviation="15"/>
    </filter>
  </defs>

  <rect width="${w}" height="${h}" fill="url(#bg)"/>
  <rect width="${w}" height="${h}" fill="url(#spot)"/>
  <circle cx="110" cy="95" r="145" fill="#FFFFFF" opacity="0.08"/>
  <circle cx="860" cy="540" r="175" fill="#FFFFFF" opacity="0.08"/>

  ${centerArt}
</svg>`;
}

export async function createDishImage(
  folder: "feed" | "meals" | "community" | "chat-media",
  spec: DishVisualSpec,
): Promise<string> {
  const filename = `${deterministicHex24(`${folder}:${spec.key}`)}.webp`;
  return writeAssetIfMissing(folder, filename, async () => {
    const svg = buildDishSvg(spec);
    return getSharp()(Buffer.from(svg)).webp({ quality: 86 }).toBuffer();
  });
}

const FOOD_CATEGORY_PALETTE: Array<{
  match: RegExp;
  bgA: string;
  bgB: string;
  main: string;
  accent: string;
  shape: "bowl" | "fruit" | "protein" | "leaf" | "dairy" | "nut";
}> = [
  { match: /fruta|banana|maca|mamao|manga|morango|abacate|uva|laranja|melancia|pera|abacaxi|melao/i, bgA: "#FFF1E6", bgB: "#FCD5B5", main: "#E06D3E", accent: "#4E8B52", shape: "fruit" },
  { match: /carne|frango|peixe|salmao|tilapia|atum|patinho|bife|peru|hamburguer/i, bgA: "#FDECE8", bgB: "#F3C6BA", main: "#B8523A", accent: "#3F6B4B", shape: "protein" },
  { match: /verdura|hortalica|legume|brocolis|alface|tomate|espinafre|cenoura|abobrinha|couve|rucula|pepino|beterraba|salada/i, bgA: "#EAF5EC", bgB: "#C2E1C8", main: "#3E7B4C", accent: "#D87A3F", shape: "leaf" },
  { match: /leite|queijo|iogurte|ovo|whey|requeijao|ricota|cottage|skyr|crepioca/i, bgA: "#FBF8EC", bgB: "#EFE2BA", main: "#E5AF3B", accent: "#3F6B4B", shape: "dairy" },
  { match: /gordura|oleo|azeite|castanha|amendoim|nozes|chia|linhaca|amendoa/i, bgA: "#F5EFE4", bgB: "#DFCCB0", main: "#8F6538", accent: "#5A7F44", shape: "nut" },
  { match: /leguminosa|feijao|lentilha|grao|ervilha/i, bgA: "#F6ECE4", bgB: "#DFC3AC", main: "#7D482D", accent: "#4D7C52", shape: "bowl" },
];

function buildFoodThumbSvg(name: string, category: string, key: string): string {
  const palette = FOOD_CATEGORY_PALETTE.find((p) => p.match.test(`${category} ${name}`)) || {
    bgA: "#F4EFE4",
    bgB: "#DDD2BC",
    main: "#C4785A",
    accent: "#3F6B4B",
    shape: "bowl" as const,
  };
  const h = hashNum(key, 3);
  const rot = (h % 24) - 12;

  let art = "";
  if (palette.shape === "fruit") {
    art = `
      <ellipse cx="200" cy="306" rx="102" ry="26" fill="#000" opacity="0.1"/>
      <circle cx="200" cy="212" r="110" fill="${palette.main}"/>
      <ellipse cx="164" cy="174" rx="34" ry="22" transform="rotate(-25 164 174)" fill="#FFFFFF" opacity="0.28"/>
      <path d="M 200 104 Q 242 64 272 92 Q 242 122 200 104 Z" fill="${palette.accent}"/>
      <path d="M 200 106 L 192 70" stroke="#6B4423" stroke-width="8" stroke-linecap="round"/>
    `;
  } else if (palette.shape === "protein") {
    art = `
      <ellipse cx="200" cy="296" rx="126" ry="28" fill="#000" opacity="0.1"/>
      <rect x="66" y="138" width="268" height="138" rx="64" transform="rotate(${rot} 200 207)" fill="${palette.main}"/>
      <line x1="122" y1="158" x2="152" y2="254" stroke="#5A2317" stroke-opacity="0.28" stroke-width="10" stroke-linecap="round"/>
      <line x1="180" y1="154" x2="210" y2="250" stroke="#5A2317" stroke-opacity="0.28" stroke-width="10" stroke-linecap="round"/>
      <line x1="238" y1="156" x2="268" y2="252" stroke="#5A2317" stroke-opacity="0.28" stroke-width="10" stroke-linecap="round"/>
      <circle cx="294" cy="144" r="22" fill="${palette.accent}"/>
      <circle cx="318" cy="166" r="16" fill="${palette.accent}" opacity="0.86"/>
    `;
  } else if (palette.shape === "leaf") {
    art = `
      <ellipse cx="200" cy="306" rx="112" ry="26" fill="#000" opacity="0.1"/>
      <circle cx="148" cy="204" r="70" fill="${palette.main}"/>
      <circle cx="250" cy="212" r="66" fill="${palette.main}" opacity="0.88"/>
      <circle cx="200" cy="160" r="72" fill="#529760"/>
      <circle cx="208" cy="232" r="54" fill="${palette.accent}" opacity="0.92"/>
      <circle cx="156" cy="176" r="18" fill="#FFFDF8" opacity="0.3"/>
    `;
  } else if (palette.shape === "dairy") {
    art = `
      <ellipse cx="200" cy="306" rx="118" ry="28" fill="#000" opacity="0.1"/>
      <circle cx="200" cy="204" r="120" fill="#FFFDF8" stroke="#E4DAC2" stroke-width="5"/>
      <circle cx="200" cy="204" r="54" fill="${palette.main}"/>
      <circle cx="182" cy="188" r="14" fill="#FFFFFF" opacity="0.5"/>
    `;
  } else if (palette.shape === "nut") {
    art = `
      <ellipse cx="200" cy="302" rx="120" ry="26" fill="#000" opacity="0.1"/>
      <ellipse cx="138" cy="206" rx="58" ry="38" transform="rotate(-24 138 206)" fill="${palette.main}"/>
      <ellipse cx="244" cy="192" rx="60" ry="40" transform="rotate(22 244 192)" fill="#A87A46"/>
      <ellipse cx="198" cy="244" rx="56" ry="36" fill="#734E29"/>
      <circle cx="272" cy="142" r="18" fill="${palette.accent}"/>
    `;
  } else {
    art = `
      <ellipse cx="200" cy="302" rx="124" ry="28" fill="#000" opacity="0.1"/>
      <path d="M 74 202 A 126 112 0 0 0 326 202 Z" fill="#FFFDF8" stroke="#E0D5BE" stroke-width="5"/>
      <ellipse cx="200" cy="202" rx="126" ry="42" fill="${palette.main}"/>
      <ellipse cx="200" cy="198" rx="100" ry="26" fill="#FFFDF8" opacity="0.22"/>
      <circle cx="168" cy="196" r="12" fill="${palette.accent}"/>
      <circle cx="226" cy="192" r="10" fill="${palette.accent}" opacity="0.86"/>
      <circle cx="198" cy="210" r="8" fill="#FFFDF8" opacity="0.72"/>
    `;
  }

  return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="400" height="400" viewBox="0 0 400 400">
  <defs>
    <linearGradient id="fbg" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="${palette.bgA}"/>
      <stop offset="100%" stop-color="${palette.bgB}"/>
    </linearGradient>
  </defs>
  <rect width="400" height="400" fill="url(#fbg)"/>
  <circle cx="332" cy="68" r="86" fill="#FFFFFF" opacity="0.34"/>
  <circle cx="68" cy="326" r="98" fill="#FFFFFF" opacity="0.26"/>
  ${art}
</svg>`;
}

export async function createFoodThumbnail(foodKey: string, foodName: string, category: string): Promise<string> {
  const filename = `${deterministicHex24(`food:${foodKey}`)}.webp`;
  return writeAssetIfMissing("foods", filename, async () => {
    const svg = buildFoodThumbSvg(foodName, category, foodKey);
    return getSharp()(Buffer.from(svg)).webp({ quality: 84 }).toBuffer();
  });
}

function pdfEscape(text: string): string {
  return text
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .replace(/[^\x20-\x7E]/g, " ")
    .replace(/\\/g, "\\\\")
    .replace(/\(/g, "\\(")
    .replace(/\)/g, "\\)");
}

function buildMinimalPdf(title: string, lines: string[]): Buffer {
  const ops: string[] = [
    "BT",
    "/F1 18 Tf",
    "50 770 Td",
    `(${pdfEscape(title)}) Tj`,
    "/F1 11 Tf",
    "0 -26 Td",
  ];
  for (const line of lines) {
    ops.push(`(${pdfEscape(line)}) Tj`);
    ops.push("0 -18 Td");
  }
  ops.push("ET");
  const stream = ops.join("\n");

  const objects: string[] = [
    "1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n",
    "2 0 obj\n<< /Type /Pages /Kids [3 0 R] /Count 1 >>\nendobj\n",
    "3 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>\nendobj\n",
    `4 0 obj\n<< /Length ${Buffer.byteLength(stream, "utf8")} >>\nstream\n${stream}\nendstream\nendobj\n`,
    "5 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>\nendobj\n",
  ];

  let out = "%PDF-1.4\n";
  const offsets: number[] = [0];
  for (const obj of objects) {
    offsets.push(Buffer.byteLength(out, "utf8"));
    out += obj;
  }
  const xrefPos = Buffer.byteLength(out, "utf8");
  out += `xref\n0 ${objects.length + 1}\n`;
  out += "0000000000 65535 f \n";
  for (let i = 1; i <= objects.length; i++) {
    out += `${String(offsets[i]).padStart(10, "0")} 00000 n \n`;
  }
  out += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefPos}\n%%EOF\n`;
  return Buffer.from(out, "utf8");
}

export async function createPixProofImage(spec: {
  key: string;
  payerName: string;
  amountLabel: string;
  txid: string;
  dateLabel: string;
}): Promise<string> {
  const filename = `${deterministicHex24(`proof:${spec.key}`)}.pdf`;
  return writeAssetIfMissing("proofs", filename, async () =>
    buildMinimalPdf("COMPROVANTE DE TRANSFERENCIA PIX (MOCK DEV)", [
      "Status: TRANSFERENCIA CONCLUIDA",
      `Valor pago: ${spec.amountLabel}`,
      `Data e hora: ${spec.dateLabel}`,
      "----------------------------------------------------------------------",
      `Pagador: ${spec.payerName}`,
      "Destinatario: Clinica Apnutri Nutricao LTDA",
      "Chave Pix: clinica@apnutri.local",
      `Identificador (TXID): ${spec.txid}`,
      "----------------------------------------------------------------------",
      "Documento sintetico gerado automaticamente para ambiente local de testes.",
    ]),
  );
}

export async function createClinicalPdf(
  folder: "bia-reports" | "plans",
  key: string,
  title: string,
  lines: string[],
): Promise<string> {
  const filename = `${deterministicHex24(`${folder}:${key}`)}.pdf`;
  return writeAssetIfMissing(folder, filename, async () => buildMinimalPdf(title, lines));
}

export async function createVoiceNoteWav(key: string, durationSec = 2.4, baseFreq = 392): Promise<string> {
  const filename = `${deterministicHex24(`chat-audio:${key}`)}.wav`;
  return writeAssetIfMissing("chat-audio", filename, async () => {
    const sampleRate = 22050;
    const numSamples = Math.floor(sampleRate * durationSec);
    const dataSize = numSamples * 2;
    const buf = Buffer.alloc(44 + dataSize);

    buf.write("RIFF", 0, "ascii");
    buf.writeUInt32LE(36 + dataSize, 4);
    buf.write("WAVE", 8, "ascii");
    buf.write("fmt ", 12, "ascii");
    buf.writeUInt32LE(16, 16);
    buf.writeUInt16LE(1, 20);
    buf.writeUInt16LE(1, 22);
    buf.writeUInt32LE(sampleRate, 24);
    buf.writeUInt32LE(sampleRate * 2, 28);
    buf.writeUInt16LE(2, 32);
    buf.writeUInt16LE(16, 34);
    buf.write("data", 36, "ascii");
    buf.writeUInt32LE(dataSize, 40);

    const notes = [baseFreq, baseFreq * 1.25, baseFreq * 1.5, baseFreq * 1.25];
    for (let i = 0; i < numSamples; i++) {
      const t = i / sampleRate;
      const seg = Math.min(notes.length - 1, Math.floor((t / durationSec) * notes.length));
      const freq = notes[seg];
      const segPos = ((t / durationSec) * notes.length) % 1;
      const env = Math.sin(Math.PI * segPos) * Math.exp(-segPos * 1.4);
      const val = Math.sin(2 * Math.PI * freq * t) * 0.28 * env;
      buf.writeInt16LE(Math.max(-32767, Math.min(32767, Math.round(val * 32767))), 44 + i * 2);
    }
    return buf;
  });
}
