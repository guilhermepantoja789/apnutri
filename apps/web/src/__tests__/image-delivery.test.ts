import { afterEach, describe, expect, it } from "vitest";
import { existsSync, mkdtempSync, readdirSync, rmSync, statSync } from "fs";
import { tmpdir } from "os";
import path from "path";
import sharp from "sharp";
import {
  buildOptimizedImageUrl,
  buildOptimizedSrcSet,
  computeWeakEtag,
  getCacheControlForFolder,
  getOrCreateImageVariant,
  isOptimizableImagePath,
  matchesIfNoneMatch,
  normalizeImageFit,
  normalizeImageWidth,
} from "../lib/image-delivery";
import { deleteUploadFile, saveBufferUpload } from "../lib/uploads";

describe("Image URL helpers & LGPD cache policy", () => {
  it("snaps requested widths to safe whitelist presets and rejects invalid values", () => {
    expect(normalizeImageWidth(null)).toBeNull();
    expect(normalizeImageWidth("")).toBeNull();
    expect(normalizeImageWidth("0")).toBeNull();
    expect(normalizeImageWidth("-50")).toBeNull();
    expect(normalizeImageWidth("abc")).toBeNull();
    expect(normalizeImageWidth("48")).toBe(96);
    expect(normalizeImageWidth("96")).toBe(96);
    expect(normalizeImageWidth("150")).toBe(200);
    expect(normalizeImageWidth("350")).toBe(400);
    expect(normalizeImageWidth("799")).toBe(800);
    expect(normalizeImageWidth("9999")).toBe(1200);
    expect(normalizeImageFit("cover")).toBe("cover");
    expect(normalizeImageFit("anything")).toBe("inside");
  });

  it("rewrites only optimizable internal /api/files image paths and preserves external or clinical URLs", () => {
    const foodPath = "/api/files/foods/0123456789abcdef01234567.webp";
    const feedPath = "/api/files/feed/abcdef0123456789abcdef01.jpg";
    const planPath = "/api/files/plans/0123456789abcdef01234567.pdf";
    const extUrl = "https://lh3.googleusercontent.com/photo.jpg";

    expect(isOptimizableImagePath(foodPath)).toBe(true);
    expect(isOptimizableImagePath(feedPath)).toBe(true);
    expect(isOptimizableImagePath(planPath)).toBe(false);
    expect(isOptimizableImagePath(extUrl)).toBe(false);

    expect(buildOptimizedImageUrl(foodPath, { width: 200, fit: "cover" })).toBe(
      `${foodPath}?w=200&fit=cover`,
    );
    expect(buildOptimizedImageUrl(feedPath, { width: 800, fit: "inside" })).toBe(
      `${feedPath}?w=800`,
    );
    expect(buildOptimizedImageUrl(extUrl, { width: 400 })).toBe(extUrl);

    expect(buildOptimizedSrcSet(foodPath, 200, "cover")).toBe(
      `${foodPath}?w=200&fit=cover 1x, ${foodPath}?w=400&fit=cover 2x`,
    );
    expect(buildOptimizedSrcSet(foodPath, 1200, "inside")).toBeUndefined();
    expect(buildOptimizedSrcSet(extUrl, 200, "cover")).toBeUndefined();
  });

  it("keeps strict private no-store cache headers for clinical LGPD folders", () => {
    expect(getCacheControlForFolder("foods")).toContain("immutable");
    expect(getCacheControlForFolder("feed")).toContain("immutable");
    expect(getCacheControlForFolder("meals")).toContain("private");
    expect(getCacheControlForFolder("meals")).toContain("must-revalidate");
    expect(getCacheControlForFolder("brand")).toContain("public");

    for (const clinicalFolder of ["plans", "bia-reports", "proofs", "chat-media", "chat-audio"]) {
      expect(getCacheControlForFolder(clinicalFolder)).toBe("private, no-store");
    }
  });

  it("matches weak ETags accurately against If-None-Match headers", () => {
    const etag = computeWeakEtag(2048, 1700000000000, "w400-cover-webp");
    expect(etag).toMatch(/^W\/"[a-f0-9]+-[a-f0-9]+-w400-cover-webp"$/);
    expect(matchesIfNoneMatch(etag, etag)).toBe(true);
    expect(matchesIfNoneMatch(etag.replace(/^W\//, ""), etag)).toBe(true);
    expect(matchesIfNoneMatch(`"other", ${etag}`, etag)).toBe(true);
    expect(matchesIfNoneMatch("*", etag)).toBe(true);
    expect(matchesIfNoneMatch('"mismatch"', etag)).toBe(false);
    expect(matchesIfNoneMatch(null, etag)).toBe(false);
  });
});

describe("On-demand sharp WebP variant cache & cleanup", () => {
  const prevUploadDir = process.env.UPLOAD_DIR;
  let tempDir: string | null = null;

  afterEach(() => {
    process.env.UPLOAD_DIR = prevUploadDir;
    if (tempDir) {
      rmSync(tempDir, { recursive: true, force: true });
      tempDir = null;
    }
  });

  it("generates, caches, and cleans up WebP variants on deleteUploadFile", async () => {
    tempDir = mkdtempSync(path.join(tmpdir(), "apnutri-img-delivery-"));
    process.env.UPLOAD_DIR = tempDir;

    const rawJpeg = await sharp({
      create: { width: 1200, height: 900, channels: 3, background: { r: 72, g: 132, b: 92 } },
    })
      .jpeg({ quality: 90 })
      .toBuffer();

    const apiPath = await saveBufferUpload(rawJpeg, "jpg", "feed");
    const filename = path.basename(apiPath);
    const originalPath = path.join(tempDir, "feed", filename);
    const originalStat = statSync(originalPath);

    // First call: cache miss -> generates WebP variant
    const first = await getOrCreateImageVariant({
      root: tempDir,
      folder: "feed",
      filename,
      ext: "jpg",
      originalPath,
      originalSize: originalStat.size,
      originalMtimeMs: originalStat.mtimeMs,
      width: 400,
      fit: "inside",
    });

    expect(first).not.toBeNull();
    expect(first!.fromCache).toBe(false);
    expect(first!.contentType).toBe("image/webp");
    const meta = await sharp(first!.buffer).metadata();
    expect(meta.format).toBe("webp");
    expect(meta.width).toBe(400);
    expect(meta.height).toBe(300);

    // Second call: cache hit from disk
    const second = await getOrCreateImageVariant({
      root: tempDir,
      folder: "feed",
      filename,
      ext: "jpg",
      originalPath,
      originalSize: originalStat.size,
      originalMtimeMs: originalStat.mtimeMs,
      width: 400,
      fit: "inside",
    });
    expect(second).not.toBeNull();
    expect(second!.fromCache).toBe(true);
    expect(second!.etag).toBe(first!.etag);

    // Deleting upload removes both original and cached variants
    const cacheDir = path.join(tempDir, ".cache", "feed");
    expect(readdirSync(cacheDir).length).toBeGreaterThan(0);

    await deleteUploadFile(apiPath, "feed");
    expect(existsSync(originalPath)).toBe(false);
    expect(readdirSync(cacheDir).length).toBe(0);
  });

  it("refuses to generate variants for non-optimizable clinical folders", async () => {
    tempDir = mkdtempSync(path.join(tmpdir(), "apnutri-img-delivery-"));
    const result = await getOrCreateImageVariant({
      root: tempDir,
      folder: "plans",
      filename: "0123456789abcdef01234567.png",
      ext: "png",
      originalPath: path.join(tempDir, "plans", "0123456789abcdef01234567.png"),
      originalSize: 100,
      originalMtimeMs: Date.now(),
      width: 400,
      fit: "inside",
    });
    expect(result).toBeNull();
  });
});
