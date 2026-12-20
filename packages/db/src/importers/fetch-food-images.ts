import { mkdir, writeFile } from "fs/promises";
import path from "path";
import { randomBytes } from "crypto";
import { PrismaClient } from "@prisma/client";

/**
 * Optional batch enrichment script for TACO / IBGE foods without images.
 * Uses Wikimedia Commons free search API and saves local WebP/JPEG thumbnails
 * inside UPLOAD_DIR/foods so CSP `img-src 'self'` remains strict.
 *
 * Usage:
 *   npx tsx packages/db/src/importers/fetch-food-images.ts --limit 30 --dry-run
 *   npx tsx packages/db/src/importers/fetch-food-images.ts --limit 50
 */
function parseArgs(argv: string[]) {
  const limitIdx = argv.indexOf("--limit");
  const limit = limitIdx >= 0 ? Math.max(1, Number(argv[limitIdx + 1]) || 25) : 25;
  const dryRun = argv.includes("--dry-run");
  return { limit, dryRun };
}

function cleanQuery(name: string): string {
  return name
    .split(",")[0]
    .replace(/\([^)]*\)/g, "")
    .trim();
}

async function searchWikimediaImage(term: string): Promise<string | null> {
  const url = new URL("https://commons.wikimedia.org/w/api.php");
  url.searchParams.set("action", "query");
  url.searchParams.set("generator", "search");
  url.searchParams.set("gsrsearch", `${term} food`);
  url.searchParams.set("gsrnamespace", "6");
  url.searchParams.set("gsrlimit", "3");
  url.searchParams.set("prop", "imageinfo");
  url.searchParams.set("iiprop", "url|mime|size");
  url.searchParams.set("iiurlwidth", "400");
  url.searchParams.set("format", "json");

  const res = await fetch(url.toString(), {
    headers: { "User-Agent": "ApnutriFoodEnricher/1.0" },
  }).catch(() => null);
  if (!res || !res.ok) return null;

  const data = (await res.json()) as {
    query?: {
      pages?: Record<string, { imageinfo?: Array<{ thumburl?: string; mime?: string; width?: number }> }>;
    };
  };
  const pages = Object.values(data.query?.pages || {});
  for (const p of pages) {
    const info = p.imageinfo?.[0];
    if (!info?.thumburl) continue;
    if (info.mime === "image/jpeg" || info.mime === "image/png" || info.mime === "image/webp") {
      return info.thumburl;
    }
  }
  return null;
}

async function downloadToFoodsDir(imgUrl: string, uploadDir: string): Promise<string | null> {
  const res = await fetch(imgUrl, { headers: { "User-Agent": "ApnutriFoodEnricher/1.0" } }).catch(() => null);
  if (!res || !res.ok) return null;
  const mime = (res.headers.get("content-type") || "").split(";")[0].trim().toLowerCase();
  const ext = mime === "image/png" ? "png" : mime === "image/webp" ? "webp" : "jpg";
  const buf = Buffer.from(await res.arrayBuffer());
  if (buf.length < 512 || buf.length > 5 * 1024 * 1024) return null;
  const filename = `${randomBytes(12).toString("hex")}.${ext}`;
  const dir = path.join(uploadDir, "foods");
  await mkdir(dir, { recursive: true });
  await writeFile(path.join(dir, filename), buf, { mode: 0o600 });
  return `/api/files/foods/${filename}`;
}

async function main() {
  const { limit, dryRun } = parseArgs(process.argv.slice(2));
  const uploadDir = process.env.UPLOAD_DIR || path.resolve(process.cwd(), "apps/web/uploads");
  const prisma = new PrismaClient();

  try {
    const foods = await prisma.food.findMany({
      where: { active: true, imagePath: null },
      orderBy: [{ priority: "desc" }, { name: "asc" }],
      take: limit,
    });

    console.log(`Encontrados ${foods.length} alimentos sem foto (dryRun=${dryRun}).`);
    let updated = 0;

    for (const food of foods) {
      const term = cleanQuery(food.name);
      if (!term) continue;
      const thumbUrl = await searchWikimediaImage(term);
      if (!thumbUrl) {
        console.log(`[-] Sem imagem para: ${food.name}`);
        continue;
      }
      if (dryRun) {
        console.log(`[dry-run] ${food.name} -> ${thumbUrl}`);
        updated++;
        continue;
      }
      const savedPath = await downloadToFoodsDir(thumbUrl, uploadDir);
      if (savedPath) {
        await prisma.food.update({
          where: { id: food.id },
          data: { imagePath: savedPath, imageSource: "EXTERNAL" },
        });
        console.log(`[+] ${food.name} -> ${savedPath}`);
        updated++;
      }
      // Polite pause to respect Wikimedia Commons rate limits
      await new Promise((r) => setTimeout(r, 350));
    }

    console.log(`Concluído: ${updated}/${foods.length} processado(s).`);
  } finally {
    await prisma.$disconnect();
  }
}

if (require.main === module) {
  main().catch((err) => {
    console.error(err);
    process.exit(1);
  });
}
