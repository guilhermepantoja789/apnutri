import { createHash } from "crypto";
import { readFile } from "fs/promises";
import path from "path";
import sharp from "sharp";
import { ImageResponse } from "next/og";
import { assertSafeUrl } from "@apnutri/db";
import type { Branding } from "@/lib/settings";
import { uploadRoot } from "@/lib/uploads";

export const DEFAULT_BRAND_LOGO_URL = "/brand/icon.png";
export const DEFAULT_BRAND_FULL_LOGO_URL = "/brand/logo.png";
export const DEFAULT_BRAND_MASKABLE_URL = "/brand/icon-maskable.png";

export function getBrandIconVersion(branding: Pick<Branding, "logoUrl" | "primaryColor" | "surfaceColor" | "clinicName">): string {
  return createHash("sha256")
    .update(`${branding.logoUrl || ""}|${branding.primaryColor || ""}|${branding.surfaceColor || ""}|${branding.clinicName || ""}`)
    .digest("hex")
    .slice(0, 10);
}

function getPublicDirs(): string[] {
  const cwd = process.cwd();
  return [path.join(cwd, "public"), path.join(cwd, "apps", "web", "public")];
}

async function readSafeFile(baseDir: string, relativePath: string): Promise<Buffer | null> {
  const cleanRel = relativePath.replace(/^\/+/, "");
  const resolvedBase = path.resolve(baseDir);
  const target = path.resolve(resolvedBase, cleanRel);
  if (!target.startsWith(`${resolvedBase}${path.sep}`)) return null;
  try {
    return await readFile(target);
  } catch {
    return null;
  }
}

async function resolveLogoSource(
  logoUrl: string | undefined | null,
  maskable: boolean,
): Promise<{ buffer: Buffer; isBuiltInIcon: boolean } | null> {
  const raw = (logoUrl || "").trim();
  if (!raw) return null;

  // Map the built-in brand assets to the optimized monogram/maskable versions for crisp app icons
  const isBuiltIn = raw === DEFAULT_BRAND_LOGO_URL || raw === DEFAULT_BRAND_FULL_LOGO_URL || raw === DEFAULT_BRAND_MASKABLE_URL;
  const targetUrl = isBuiltIn ? (maskable ? DEFAULT_BRAND_MASKABLE_URL : DEFAULT_BRAND_LOGO_URL) : raw;

  if (targetUrl.startsWith("/uploads/")) {
    const buf = await readSafeFile(uploadRoot(), targetUrl.slice("/uploads/".length));
    return buf ? { buffer: buf, isBuiltInIcon: false } : null;
  }

  if (targetUrl.startsWith("/api/files/brand/")) {
    const buf = await readSafeFile(uploadRoot(), `brand/${targetUrl.slice("/api/files/brand/".length)}`);
    return buf ? { buffer: buf, isBuiltInIcon: false } : null;
  }

  if (targetUrl.startsWith("/")) {
    for (const dir of getPublicDirs()) {
      const buf = await readSafeFile(dir, targetUrl);
      if (buf) return { buffer: buf, isBuiltInIcon: isBuiltIn };
    }
    return null;
  }

  if (targetUrl.startsWith("https://")) {
    try {
      await assertSafeUrl(targetUrl, { allowHttp: false, allowPrivate: false });
      const res = await fetch(targetUrl, {
        signal: AbortSignal.timeout(4500),
        headers: { Accept: "image/*" },
        redirect: "error",
      });
      if (!res.ok) return null;
      const contentLength = Number(res.headers.get("content-length") || 0);
      if (contentLength > 8 * 1024 * 1024) return null;
      const arrayBuf = await res.arrayBuffer();
      if (arrayBuf.byteLength === 0 || arrayBuf.byteLength > 8 * 1024 * 1024) return null;
      return { buffer: Buffer.from(arrayBuf), isBuiltInIcon: false };
    } catch {
      return null;
    }
  }

  return null;
}

function parseHexColor(hex: string | undefined, fallback: { r: number; g: number; b: number }) {
  const clean = (hex || "").trim().replace(/^#/, "");
  if (/^[0-9a-fA-F]{6}$/.test(clean)) {
    return {
      r: parseInt(clean.slice(0, 2), 16),
      g: parseInt(clean.slice(2, 4), 16),
      b: parseInt(clean.slice(4, 6), 16),
    };
  }
  return fallback;
}

export async function renderBrandIconResponse({
  branding,
  size,
  maskable = false,
  appleTouch = false,
}: {
  branding: Branding;
  size: number;
  maskable?: boolean;
  appleTouch?: boolean;
}): Promise<Response> {
  const n = Math.min(1024, Math.max(16, Math.round(size)));
  const resolved = await resolveLogoSource(branding.logoUrl, maskable);

  if (resolved) {
    try {
      let pngBuffer: Buffer;
      if (resolved.isBuiltInIcon) {
        // Built-in icon.png / icon-maskable.png are already composed on pure black with exact safe margins
        pngBuffer = await sharp(resolved.buffer)
          .resize(n, n, { fit: "cover", position: "centre" })
          .png({ compressionLevel: 9 })
          .toBuffer();
      } else {
        const bgRgb = parseHexColor(branding.surfaceColor || branding.bgColor, { r: 255, g: 252, b: 247 });
        const innerRatio = maskable ? 0.7 : appleTouch ? 0.86 : 0.92;
        const innerSize = Math.max(12, Math.round(n * innerRatio));
        const resized = await sharp(resolved.buffer)
          .resize(innerSize, innerSize, {
            fit: "inside",
            background: { r: 0, g: 0, b: 0, alpha: 0 },
          })
          .png()
          .toBuffer();

        const background =
          maskable || appleTouch
            ? { ...bgRgb, alpha: 1 }
            : { r: 0, g: 0, b: 0, alpha: 0 };

        pngBuffer = await sharp({
          create: { width: n, height: n, channels: 4, background },
        })
          .composite([{ input: resized, gravity: "centre" }])
          .png({ compressionLevel: 9 })
          .toBuffer();
      }

      return new Response(new Uint8Array(pngBuffer), {
        status: 200,
        headers: {
          "Content-Type": "image/png",
          "Cache-Control": "public, max-age=3600, stale-while-revalidate=86400",
        },
      });
    } catch {
      // Fall through to letter-initial fallback
    }
  }

  const initial = (branding.clinicName || "A").slice(0, 1).toUpperCase();
  const radius = maskable || appleTouch ? 0 : Math.round(n * 0.22);

  return new ImageResponse(
    (
      <div
        style={{
          width: n,
          height: n,
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          background: branding.primaryColor || "#3F6B4B",
          color: "#ffffff",
          fontSize: maskable ? Math.round(n * 0.36) : Math.round(n * 0.48),
          fontWeight: 700,
          borderRadius: radius,
          letterSpacing: "-0.04em",
        }}
      >
        {initial}
      </div>
    ),
    { width: n, height: n },
  );
}
