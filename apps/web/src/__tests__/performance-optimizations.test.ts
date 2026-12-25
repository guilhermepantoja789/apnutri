import { afterEach, describe, expect, it, vi } from "vitest";
import fs, { existsSync, mkdtempSync, readdirSync, rmSync, statSync } from "fs";
import { tmpdir } from "os";
import path from "path";
import sharp from "sharp";
import { NextRequest } from "next/server";

vi.mock("@/lib/session", () => ({
  getAuthenticatedApiUser: vi.fn().mockResolvedValue(null),
}));

import { buildPooledDatabaseUrl } from "@apnutri/db";
import { saveUpload } from "../lib/uploads";
import {
  getCacheControlForFolder,
  isOptimizableImagePath,
} from "../lib/image-delivery";
import {
  getOrRenderMealPlanPdf,
  invalidateMealPlanPdfCache,
} from "../lib/pdf-cache";
import type { PdfMealPlanData } from "../lib/meal-plan-pdf";
import { GET as getFileRoute } from "../app/api/files/[folder]/[filename]/route";

const REPO_ROOT = path.resolve(__dirname, "../../../..");

function readRepoFile(relPath: string): string {
  return fs.readFileSync(path.join(REPO_ROOT, relPath), "utf8");
}

async function createLargePhotoBuffer(width = 2400, height = 1800): Promise<Buffer> {
  // Deterministic non-trivial RGB gradient/pattern so PNG/JPEG weights are realistic
  const pixels = Buffer.alloc(width * height * 3);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const idx = (y * width + x) * 3;
      pixels[idx] = (x * 7 + y * 3) & 0xff;
      pixels[idx + 1] = (x * 5 + y * 11 + ((x ^ y) & 0x3f)) & 0xff;
      pixels[idx + 2] = (y * 13 + ((x * y) & 0x7f)) & 0xff;
    }
  }
  return sharp(pixels, { raw: { width, height, channels: 3 } })
    .jpeg({ quality: 95 })
    .toBuffer();
}

describe("Performance optimizations — Image upload variants & /api/files streaming (APN-7)", () => {
  const prevUploadDir = process.env.UPLOAD_DIR;
  let tempDir: string | null = null;

  afterEach(() => {
    process.env.UPLOAD_DIR = prevUploadDir;
    if (tempDir) {
      rmSync(tempDir, { recursive: true, force: true });
      tempDir = null;
    }
  });

  it("auto-derives WebP thumb & medium variants on upload for feed, community and chat-media with >=70% weight reduction", async () => {
    tempDir = mkdtempSync(path.join(tmpdir(), "apnutri-perf-upload-"));
    process.env.UPLOAD_DIR = tempDir;

    const largePhoto = await createLargePhotoBuffer(2400, 1800);

    for (const folder of ["feed", "community", "chat-media"] as const) {
      const file = new File([new Uint8Array(largePhoto)], `sample-${folder}.jpg`, { type: "image/jpeg" });
      const apiPath = await saveUpload(file, folder);

      expect(apiPath).toMatch(new RegExp(`^/api/files/${folder}/[a-f0-9]{24}\\.webp$`));
      expect(isOptimizableImagePath(apiPath)).toBe(true);

      const filename = path.basename(apiPath);
      const storedOriginal = path.join(tempDir, folder, filename);
      const origMeta = await sharp(storedOriginal).metadata();
      expect(origMeta.format).toBe("webp");
      expect(origMeta.width).toBeLessThanOrEqual(1920);
      expect(origMeta.height).toBeLessThanOrEqual(1920);

      const thumbFile = path.join(tempDir, ".cache", folder, `${filename}.w400-inside-webp.webp`);
      const mediumFile = path.join(tempDir, ".cache", folder, `${filename}.w800-inside-webp.webp`);
      expect(existsSync(thumbFile)).toBe(true);
      expect(existsSync(mediumFile)).toBe(true);

      const thumbSize = statSync(thumbFile).size;
      const mediumSize = statSync(mediumFile).size;
      const reductionThumb = 1 - thumbSize / largePhoto.length;
      const reductionMedium = 1 - mediumSize / largePhoto.length;

      expect(reductionThumb).toBeGreaterThanOrEqual(0.7);
      expect(reductionMedium).toBeGreaterThanOrEqual(0.7);
    }

    // LGPD cache policies preserved while enabling community immutable private caching
    expect(getCacheControlForFolder("community")).toBe("private, max-age=604800, immutable");
    expect(getCacheControlForFolder("chat-media")).toBe("private, no-store");
  });

  it("streams /api/files strictly without fs.readFile and supports ETag/304, WebP variants and Range 206", async () => {
    const routeSource = readRepoFile("apps/web/src/app/api/files/[folder]/[filename]/route.ts");
    expect(routeSource).not.toMatch(/\breadFile(?:Sync)?\b/);
    expect(routeSource).toContain("createReadStream");
    expect(routeSource).toContain("Readable.toWeb");

    tempDir = mkdtempSync(path.join(tmpdir(), "apnutri-perf-stream-"));
    process.env.UPLOAD_DIR = tempDir;

    const rawImg = await sharp({
      create: { width: 1000, height: 600, channels: 3, background: { r: 63, g: 107, b: 75 } },
    })
      .jpeg({ quality: 90 })
      .toBuffer();

    const file = new File([new Uint8Array(rawImg)], "logo.jpg", { type: "image/jpeg" });
    const uploadedPath = await saveUpload(file, "brand");
    const filename = path.basename(uploadedPath);

    // 1. Full streamed variant response
    const reqVariant = new NextRequest(`http://localhost:3000/api/files/brand/${filename}?w=400`);
    const resVariant = await getFileRoute(reqVariant, {
      params: Promise.resolve({ folder: "brand", filename }),
    });
    expect(resVariant.status).toBe(200);
    expect(resVariant.headers.get("content-type")).toBe("image/webp");
    expect(resVariant.headers.get("accept-ranges")).toBe("bytes");
    const etag = resVariant.headers.get("etag");
    expect(etag).toBeTruthy();
    const variantBytes = Buffer.from(await resVariant.arrayBuffer());
    expect(variantBytes.length).toBe(Number(resVariant.headers.get("content-length")));

    // 2. Conditional 304 Not Modified
    const req304 = new NextRequest(`http://localhost:3000/api/files/brand/${filename}?w=400`, {
      headers: { "if-none-match": etag! },
    });
    const res304 = await getFileRoute(req304, {
      params: Promise.resolve({ folder: "brand", filename }),
    });
    expect(res304.status).toBe(304);

    // 3. Streamed HTTP Range 206 Partial Content
    const reqRange = new NextRequest(`http://localhost:3000/api/files/brand/${filename}`, {
      headers: { range: "bytes=0-15" },
    });
    const resRange = await getFileRoute(reqRange, {
      params: Promise.resolve({ folder: "brand", filename }),
    });
    expect(resRange.status).toBe(206);
    expect(resRange.headers.get("content-range")).toMatch(/^bytes 0-15\/\d+$/);
    expect(resRange.headers.get("content-length")).toBe("16");
    const rangeBytes = Buffer.from(await resRange.arrayBuffer());
    expect(rangeBytes.length).toBe(16);
  });
});

describe("Performance optimizations — PDF cache & concurrency limiter (APN-7)", () => {
  const prevUploadDir = process.env.UPLOAD_DIR;
  let tempDir: string | null = null;

  afterEach(() => {
    process.env.UPLOAD_DIR = prevUploadDir;
    if (tempDir) {
      rmSync(tempDir, { recursive: true, force: true });
      tempDir = null;
    }
  });

  function samplePlanData(title = "Plano Base"): PdfMealPlanData {
    return {
      clinicName: "Ap Nutri",
      tagline: "Clínica",
      primaryColor: "#3F6B4B",
      accentColor: "#C4785A",
      patientName: "Paciente Teste",
      title,
      createdAt: new Date("2026-12-21T10:00:00.000Z"),
      meals: [],
    };
  }

  it("caches rendered PDFs by version hash, coalesces identical in-flight renders, and bounds concurrency", async () => {
    tempDir = mkdtempSync(path.join(tmpdir(), "apnutri-perf-pdf-"));
    process.env.UPLOAD_DIR = tempDir;

    let renderCalls = 0;
    const fakeRenderer = async (d: PdfMealPlanData) => {
      renderCalls += 1;
      await new Promise((r) => setTimeout(r, 40));
      return Buffer.from(`%PDF-1.4 ${d.title}`);
    };

    // Coalesce 4 parallel requests for the same plan
    const parallelSame = await Promise.all(
      Array.from({ length: 4 }, () => getOrRenderMealPlanPdf("plan-coalesce", samplePlanData(), fakeRenderer)),
    );
    expect(renderCalls).toBe(1);
    expect(parallelSame.every((r) => r.hash === parallelSame[0].hash)).toBe(true);

    // Subsequent request hits disk cache
    const cached = await getOrRenderMealPlanPdf("plan-coalesce", samplePlanData(), fakeRenderer);
    expect(cached.fromCache).toBe(true);
    expect(renderCalls).toBe(1);

    // Concurrency limiter bounds simultaneous distinct renders to <= 2
    let currentConcurrent = 0;
    let maxConcurrent = 0;
    const trackedRenderer = async (d: PdfMealPlanData) => {
      currentConcurrent += 1;
      maxConcurrent = Math.max(maxConcurrent, currentConcurrent);
      await new Promise((r) => setTimeout(r, 35));
      currentConcurrent -= 1;
      return Buffer.from(`%PDF-1.4 ${d.title}`);
    };

    await Promise.all([
      getOrRenderMealPlanPdf("plan-a", samplePlanData("A"), trackedRenderer),
      getOrRenderMealPlanPdf("plan-b", samplePlanData("B"), trackedRenderer),
      getOrRenderMealPlanPdf("plan-c", samplePlanData("C"), trackedRenderer),
      getOrRenderMealPlanPdf("plan-d", samplePlanData("D"), trackedRenderer),
    ]);
    expect(maxConcurrent).toBeLessThanOrEqual(2);

    // Invalidation cleans up cached PDF files for that plan
    await invalidateMealPlanPdfCache("plan-coalesce");
    const pdfDir = path.join(tempDir, ".cache", "pdfs");
    expect(readdirSync(pdfDir).some((f) => f.startsWith("plan-coalesce-"))).toBe(false);
  });
});

describe("Performance optimizations — DB pooling, trigram CTE, Docker, Caddy & Worker contracts (APN-7)", () => {
  it("injects connection_limit and pool_timeout into PostgreSQL URLs without overriding explicit params", () => {
    const pooled = buildPooledDatabaseUrl("postgresql://u:p@postgres:5432/apnutri?schema=public", {
      connectionLimit: 15,
      poolTimeoutSec: 15,
    });
    expect(pooled).toContain("connection_limit=15");
    expect(pooled).toContain("pool_timeout=15");
    expect(pooled).toContain("schema=public");

    const preserved = buildPooledDatabaseUrl(
      "postgresql://u:p@postgres:5432/apnutri?connection_limit=7&pool_timeout=30",
      { connectionLimit: 15, poolTimeoutSec: 15 },
    );
    expect(preserved).toContain("connection_limit=7");
    expect(preserved).toContain("pool_timeout=30");
  });

  it("uses UNION ALL CTE in food-search for GIN trigram index scans and adds performance migration", () => {
    const foodSearch = readRepoFile("packages/db/src/food-search.ts");
    expect(foodSearch).toContain("WITH matched_food AS");
    expect(foodSearch).toContain("UNION ALL");
    expect(foodSearch).not.toContain('LEFT JOIN "FoodAlias"');

    const migration = readRepoFile(
      "packages/db/prisma/migrations/20261221210000_performance_indexes/migration.sql",
    );
    expect(migration).toContain("pg_trgm");
    expect(migration).toContain("Food_active_searchName_trgm_idx");
    expect(migration).toContain("DirectMessage_threadId_createdAt_desc_idx");
    expect(migration).toContain("FeedPost_published_archived_pinned_createdAt_desc_idx");
    expect(migration).toContain("CommunityPost_hidden_createdAt_desc_idx");
    expect(migration).toContain("AuditLog_createdAt_desc_idx");
  });

  it("configures PostgreSQL slow-query logs, connection pools, Caddy zstd + immutable static cache + keepalive, and worker rate limits", () => {
    for (const composeFile of ["docker-compose.yml", "docker-compose.staging.yml"]) {
      const content = readRepoFile(composeFile);
      expect(content).toContain("log_min_duration_statement=200");
      expect(content).toContain("DATABASE_CONNECTION_LIMIT:");
      expect(content).toContain("NODE_OPTIONS:");
    }

    for (const caddyFile of ["docker/Caddyfile", "docker/Caddyfile.staging"]) {
      const content = readRepoFile(caddyFile);
      expect(content).toContain("encode zstd gzip");
      expect(content).toContain("/_next/static/*");
      expect(content).toContain("max-age=31536000, immutable");
      expect(content).toContain("keepalive 90s");
    }

    const worker = readRepoFile("apps/worker/src/index.ts");
    expect(worker).toContain("limiter:");
    expect(worker).toContain("lockDuration:");
    expect(worker).toContain("runDailyRetentionHygiene");
  });
});
