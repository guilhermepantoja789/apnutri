import { describe, expect, it, afterEach } from "vitest";
import { mkdtempSync, readFileSync, rmSync, existsSync } from "fs";
import { tmpdir } from "os";
import path from "path";
import sharp from "sharp";
import { deleteUploadFile, matchesMagicBytes, saveBufferUpload } from "../lib/uploads";
import { FOOD_IMAGE_ALLOWED_EXTS, MAX_FOOD_IMAGE_BYTES } from "../lib/food-images";

describe("Food image uploads", () => {
  const prevUploadDir = process.env.UPLOAD_DIR;
  let tempDir: string | null = null;

  afterEach(() => {
    process.env.UPLOAD_DIR = prevUploadDir;
    if (tempDir) {
      rmSync(tempDir, { recursive: true, force: true });
      tempDir = null;
    }
  });

  it("resizes PNG uploads to 400x400 WebP inside foods folder and deletes cleanly", async () => {
    tempDir = mkdtempSync(path.join(tmpdir(), "apnutri-food-img-"));
    process.env.UPLOAD_DIR = tempDir;

    const rawPng = await sharp({
      create: { width: 800, height: 600, channels: 3, background: { r: 63, g: 107, b: 75 } },
    })
      .png()
      .toBuffer();

    const apiPath = await saveBufferUpload(rawPng, "png", "foods", {
      allowedExts: FOOD_IMAGE_ALLOWED_EXTS,
      maxBytes: MAX_FOOD_IMAGE_BYTES,
      resize: { width: 400, height: 400, fit: "cover", format: "webp", quality: 82 },
    });

    expect(apiPath).toMatch(/^\/api\/files\/foods\/[a-f0-9]{24}\.webp$/);
    const filename = path.basename(apiPath);
    const diskPath = path.join(tempDir, "foods", filename);
    expect(existsSync(diskPath)).toBe(true);

    const savedBuf = readFileSync(diskPath);
    expect(matchesMagicBytes(savedBuf, "webp")).toBe(true);
    const meta = await sharp(savedBuf).metadata();
    expect(meta.width).toBe(400);
    expect(meta.height).toBe(400);
    expect(meta.format).toBe("webp");

    await deleteUploadFile(apiPath, "foods");
    expect(existsSync(diskPath)).toBe(false);
  });

  it("rejects mismatched magic bytes for food images", async () => {
    tempDir = mkdtempSync(path.join(tmpdir(), "apnutri-food-img-"));
    process.env.UPLOAD_DIR = tempDir;

    const fakePng = Buffer.from("<script>alert(1)</script>");
    await expect(
      saveBufferUpload(fakePng, "png", "foods", {
        allowedExts: FOOD_IMAGE_ALLOWED_EXTS,
        maxBytes: MAX_FOOD_IMAGE_BYTES,
        resize: { width: 400, height: 400, format: "webp" },
      }),
    ).rejects.toThrow();
  });

  it("ignores deleteUploadFile outside expected folder", async () => {
    tempDir = mkdtempSync(path.join(tmpdir(), "apnutri-food-img-"));
    process.env.UPLOAD_DIR = tempDir;

    const rawPng = await sharp({
      create: { width: 100, height: 100, channels: 3, background: { r: 200, g: 120, b: 80 } },
    })
      .png()
      .toBuffer();

    const apiPath = await saveBufferUpload(rawPng, "png", "meals", {
      allowedExts: FOOD_IMAGE_ALLOWED_EXTS,
    });
    const diskPath = path.join(tempDir, "meals", path.basename(apiPath));
    await deleteUploadFile(apiPath, "foods");
    expect(existsSync(diskPath)).toBe(true);
  });
});
