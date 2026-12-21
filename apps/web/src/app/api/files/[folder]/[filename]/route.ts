import { NextRequest, NextResponse } from "next/server";
import { readFile, stat } from "fs/promises";
import path from "path";
import { hashIp, prisma, verifyFileAccessToken } from "@apnutri/db";
import { getAuthenticatedApiUser } from "@/lib/session";
import { isStaffRole } from "@/lib/admin-labels";
import { uploadRoot } from "@/lib/uploads";
import { getClientIp } from "@/lib/rate-limit";
import {
  computeWeakEtag,
  getCacheControlForFolder,
  getOrCreateImageVariant,
  matchesIfNoneMatch,
  normalizeImageFit,
  normalizeImageWidth,
  OPTIMIZABLE_IMAGE_FOLDERS,
  RASTER_IMAGE_EXTS,
} from "@/lib/image-delivery";

const MIME_BY_EXT: Record<string, string> = {
  png: "image/png",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  webp: "image/webp",
  heic: "image/heic",
  pdf: "application/pdf",
  csv: "text/csv; charset=utf-8",
  webm: "audio/webm",
  ogg: "audio/ogg",
  mp4: "video/mp4",
  m4a: "audio/mp4",
  mp3: "audio/mpeg",
  wav: "audio/wav",
  aac: "audio/aac",
};

const AUDIO_EXT = new Set(["webm", "ogg", "m4a", "mp3", "wav", "aac", "mp4"]);

const ATTACHMENT_EXT = new Set(["pdf", "csv"]);

async function patientOwnsFile(userId: string, folder: string, filename: string): Promise<boolean> {
  const apiPath = `/api/files/${folder}/${filename}`;
  const legacyPath = `/uploads/${folder}/${filename}`;
  const candidates = [apiPath, legacyPath];

  if (folder === "plans") {
    const plan = await prisma.mealPlan.findFirst({
      where: { patientId: userId, publishedAt: { not: null }, filePath: { in: candidates } },
      select: { id: true },
    });
    return Boolean(plan);
  }
  if (folder === "bia-reports") {
    const m = await prisma.measurement.findFirst({
      where: { patientId: userId, reportFilePath: { in: candidates } },
      select: { id: true },
    });
    return Boolean(m);
  }
  if (folder === "meals") {
    const f = await prisma.foodLogEntry.findFirst({
      where: { patientId: userId, photoPath: { in: candidates } },
      select: { id: true },
    });
    return Boolean(f);
  }
  if (folder === "proofs") {
    const [p, f] = await Promise.all([
      prisma.paymentProof.findFirst({
        where: { userId, filePath: { in: candidates } },
        select: { id: true },
      }),
      prisma.foodLogEntry.findFirst({
        where: { patientId: userId, photoPath: { in: candidates } },
        select: { id: true },
      }),
    ]);
    return Boolean(p || f);
  }
  if (folder === "chat-media" || folder === "chat-audio") {
    const msg = await prisma.directMessage.findFirst({
      where: {
        thread: { patientId: userId },
        mediaPath: { in: candidates },
      },
      select: { id: true },
    });
    return Boolean(msg);
  }
  if (folder === "community") {
    const post = await prisma.communityPost.findFirst({
      where: {
        photoPath: { in: candidates },
        OR: [{ hidden: false }, { patientId: userId }],
      },
      select: { id: true },
    });
    return Boolean(post);
  }
  if (folder === "feed") {
    const [post, loggedDish] = await Promise.all([
      prisma.feedPost.findFirst({
        where: { coverPath: { in: candidates }, published: true, archived: false },
        select: { id: true },
      }),
      prisma.foodLogEntry.findFirst({
        where: { patientId: userId, photoPath: { in: candidates } },
        select: { id: true },
      }),
    ]);
    return Boolean(post || loggedDish);
  }
  return false;
}

export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ folder: string; filename: string }> },
) {
  const { folder, filename } = await params;
  if (!/^[a-zA-Z0-9_-]{1,40}$/.test(folder) || !/^[a-f0-9]{24}\.[a-z0-9]{2,5}$/.test(filename)) {
    return NextResponse.json({ error: "Arquivo inválido" }, { status: 400 });
  }

  const ext = filename.split(".").pop()?.toLowerCase() || "";
  const contentType = MIME_BY_EXT[ext] || "application/octet-stream";

  const root = path.resolve(uploadRoot());
  const target = path.resolve(root, folder, filename);
  if (!target.startsWith(`${root}${path.sep}`)) {
    return NextResponse.json({ error: "Caminho inválido" }, { status: 400 });
  }

  const requestedWidth = normalizeImageWidth(req.nextUrl.searchParams.get("w"));
  const requestedFit = normalizeImageFit(req.nextUrl.searchParams.get("fit"));
  const canOptimizeVariant = Boolean(
    requestedWidth && OPTIMIZABLE_IMAGE_FOLDERS.has(folder) && RASTER_IMAGE_EXTS.has(ext),
  );
  const cacheControl = getCacheControlForFolder(folder);
  const ifNoneMatch = req.headers.get("if-none-match");

  // Public branding assets
  if (folder === "brand") {
    try {
      const fileStat = await stat(target);
      const variantKey = canOptimizeVariant ? `w${requestedWidth}-${requestedFit}-webp` : "orig";
      const etag = computeWeakEtag(fileStat.size, fileStat.mtimeMs, variantKey);
      const baseHeaders: Record<string, string> = {
        "X-Content-Type-Options": "nosniff",
        "Cache-Control": cacheControl,
        ETag: etag,
      };
      if (matchesIfNoneMatch(ifNoneMatch, etag)) {
        return new NextResponse(null, { status: 304, headers: baseHeaders });
      }
      if (canOptimizeVariant && requestedWidth) {
        const variant = await getOrCreateImageVariant({
          root,
          folder,
          filename,
          ext,
          originalPath: target,
          originalSize: fileStat.size,
          originalMtimeMs: fileStat.mtimeMs,
          width: requestedWidth,
          fit: requestedFit,
        });
        if (variant) {
          return new NextResponse(new Uint8Array(variant.buffer), {
            status: 200,
            headers: {
              ...baseHeaders,
              "Content-Type": variant.contentType,
              ETag: variant.etag,
            },
          });
        }
      }
      const buf = await readFile(target);
      return new NextResponse(new Uint8Array(buf), {
        status: 200,
        headers: {
          ...baseHeaders,
          "Content-Type": contentType,
        },
      });
    } catch {
      return NextResponse.json({ error: "Não encontrado" }, { status: 404 });
    }
  }

  // Short-lived signed token (e.g., temporary WhatsApp attachment fallback)
  const signedToken = req.nextUrl.searchParams.get("token");
  const hasValidToken = verifyFileAccessToken(signedToken, `${folder}/${filename}`);

  if (!hasValidToken) {
    const auth = await getAuthenticatedApiUser();
    if (!auth) {
      return NextResponse.json({ error: "Não autenticado" }, { status: 401 });
    }

    const isStaff = isStaffRole(auth.user.role);
    if (folder === "foods") {
      // Catalog food thumbnails are shared non-PII assets readable by any authenticated user
    } else if (!isStaff) {
      const owns = await patientOwnsFile(auth.user.id, folder, filename);
      if (!owns) {
        return NextResponse.json({ error: "Sem permissão" }, { status: 403 });
      }
    } else {
      await prisma.auditLog
        .create({
          data: {
            userId: auth.user.id,
            actorRole: auth.user.role,
            ipHash: hashIp(getClientIp(req)),
            userAgent: req.headers.get("user-agent")?.slice(0, 200) || null,
            action: "file.download",
            entity: "UploadFile",
            entityId: `${folder}/${filename}`,
          },
        })
        .catch((err) => {
          console.error("[files] falha ao registrar AuditLog de download:", err);
        });
    }
  }

  try {
    const fileStat = await stat(target);
    const supportsEtag = OPTIMIZABLE_IMAGE_FOLDERS.has(folder);
    const variantKey = canOptimizeVariant ? `w${requestedWidth}-${requestedFit}-webp` : "orig";
    const etag = supportsEtag ? computeWeakEtag(fileStat.size, fileStat.mtimeMs, variantKey) : null;

    const resolvedContentType =
      folder === "chat-audio" && ext === "mp4" ? "audio/mp4" : contentType;
    const headers: Record<string, string> = {
      "Content-Type": resolvedContentType,
      "X-Content-Type-Options": "nosniff",
      "Cache-Control": cacheControl,
      "Content-Security-Policy": "sandbox",
      "Cross-Origin-Resource-Policy": "same-origin",
    };
    if (etag) {
      headers.ETag = etag;
      if (matchesIfNoneMatch(ifNoneMatch, etag)) {
        return new NextResponse(null, { status: 304, headers });
      }
    }

    if (canOptimizeVariant && requestedWidth) {
      const variant = await getOrCreateImageVariant({
        root,
        folder,
        filename,
        ext,
        originalPath: target,
        originalSize: fileStat.size,
        originalMtimeMs: fileStat.mtimeMs,
        width: requestedWidth,
        fit: requestedFit,
      });
      if (variant) {
        return new NextResponse(new Uint8Array(variant.buffer), {
          status: 200,
          headers: {
            ...headers,
            "Content-Type": variant.contentType,
            ETag: variant.etag,
            "Content-Length": String(variant.buffer.length),
          },
        });
      }
    }

    const buf = await readFile(target);
    if (ATTACHMENT_EXT.has(ext)) {
      headers["Content-Disposition"] = `attachment; filename="${filename}"`;
    }
    if (AUDIO_EXT.has(ext)) {
      headers["Accept-Ranges"] = "bytes";
      const rangeHeader = req.headers.get("range");
      if (rangeHeader) {
        const match = /^bytes=(\d*)-(\d*)$/.exec(rangeHeader.trim());
        const total = buf.length;
        if (!match || total === 0) {
          return new NextResponse(null, {
            status: 416,
            headers: { ...headers, "Content-Range": `bytes */${total}` },
          });
        }
        const start = match[1] ? Number.parseInt(match[1], 10) : 0;
        const end = match[2] ? Math.min(Number.parseInt(match[2], 10), total - 1) : total - 1;
        if (!Number.isFinite(start) || !Number.isFinite(end) || start > end || start >= total) {
          return new NextResponse(null, {
            status: 416,
            headers: { ...headers, "Content-Range": `bytes */${total}` },
          });
        }
        const slice = buf.subarray(start, end + 1);
        return new NextResponse(new Uint8Array(slice), {
          status: 206,
          headers: {
            ...headers,
            "Content-Range": `bytes ${start}-${end}/${total}`,
            "Content-Length": String(slice.length),
          },
        });
      }
      headers["Content-Length"] = String(buf.length);
    }
    return new NextResponse(new Uint8Array(buf), { status: 200, headers });
  } catch {
    return NextResponse.json({ error: "Não encontrado" }, { status: 404 });
  }
}
