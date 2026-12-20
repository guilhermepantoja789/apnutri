import { assertSafeUrl } from "@apnutri/db";
import { saveBufferUpload } from "./uploads";

export const FOOD_IMAGE_ALLOWED_EXTS = new Set(["png", "jpg", "jpeg", "webp"]);
export const MAX_FOOD_IMAGE_BYTES = 5 * 1024 * 1024; // 5 MB

const CONTENT_TYPE_TO_EXT: Record<string, string> = {
  "image/png": "png",
  "image/jpeg": "jpg",
  "image/jpg": "jpg",
  "image/webp": "webp",
};

export async function downloadAndSaveFoodImage(remoteUrl: string): Promise<string | null> {
  if (!remoteUrl) return null;
  try {
    const safeUrl = await assertSafeUrl(remoteUrl, { allowHttp: false, allowPrivate: false });
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 7000);
    try {
      const res = await fetch(safeUrl, {
        signal: controller.signal,
        headers: { "User-Agent": "Apnutri/1.0 (clinica-nutricao)" },
      });
      if (!res.ok) return null;
      const contentLen = Number(res.headers.get("content-length") || 0);
      if (contentLen > MAX_FOOD_IMAGE_BYTES) return null;

      const baseMime = (res.headers.get("content-type") || "").split(";")[0].trim().toLowerCase();
      const extFromMime = CONTENT_TYPE_TO_EXT[baseMime];
      const extFromUrl = safeUrl.pathname.split(".").pop()?.toLowerCase() || "";
      const ext = extFromMime || (FOOD_IMAGE_ALLOWED_EXTS.has(extFromUrl) ? extFromUrl : "");
      if (!ext) return null;

      const buf = Buffer.from(await res.arrayBuffer());
      if (buf.length === 0 || buf.length > MAX_FOOD_IMAGE_BYTES) return null;

      return await saveBufferUpload(buf, ext, "foods", {
        allowedExts: FOOD_IMAGE_ALLOWED_EXTS,
        maxBytes: MAX_FOOD_IMAGE_BYTES,
        resize: { width: 400, height: 400, fit: "cover", format: "webp", quality: 82 },
      });
    } finally {
      clearTimeout(timer);
    }
  } catch {
    return null;
  }
}
