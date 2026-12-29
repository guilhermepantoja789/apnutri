import { NextRequest, NextResponse } from "next/server";
import { createReadStream } from "fs";
import { stat } from "fs/promises";
import path from "path";
import { Readable } from "stream";
import { hashIp, prisma, verifyFileAccessToken } from "@apnutri/db";
import { getAuthenticatedApiUser } from "@/lib/session";
import { canAccessFileFolder, isSecretaryRole, isStaffRole } from "@/lib/rbac";
import { uploadRoot } from "@/lib/uploads";
import { getClientIp } from "@/lib/rate-limit";
import {
  computeWeakEtag,
  ensureImageVariantFile,
  getCacheControlForFolder,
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

const ATTACHMENT_EXT = new Set(["pdf", "csv"]);
const NON_CLINICAL_AUDIT_EXEMPT_FOLDERS = new Set(["foods", "feed", "vitrine", "community", "brand"]);

function createFileWebStream(
  filePath: string,
  range?: { start: number; end: number },
): ReadableStream<Uint8Array> {
  const nodeStream = createReadStream(filePath, range ? { start: range.start, end: range.end } : undefined);
  return Readable.toWeb(nodeStream) as unknown as ReadableStream<Uint8Array>;
}

function parseSingleByteRange(
  rangeHeader: string,
  total: number,
): { start: number; end: number } | "invalid" {
  const match = /^bytes=(\d*)-(\d*)$/.exec(rangeHeader.trim());
  if (!match || total <= 0) return "invalid";
  const rawStart = match[1];
  const rawEnd = match[2];
  if (!rawStart && !rawEnd) return "invalid";

  let start: number;
  let end: number;
  if (!rawStart && rawEnd) {
    // Suffix byte range: bytes=-500
    const suffix = Number.parseInt(rawEnd, 10);
    if (!Number.isFinite(suffix) || suffix <= 0) return "invalid";
    start = Math.max(0, total - suffix);
    end = total - 1;
  } else {
    start = Number.parseInt(rawStart, 10);
    end = rawEnd ? Math.min(Number.parseInt(rawEnd, 10), total - 1) : total - 1;
  }

  if (!Number.isFinite(start) || !Number.isFinite(end) || start < 0 || start > end || start >= total) {
    return "invalid";
  }
  return { start, end };
}

function buildStreamResponse(
  req: NextRequest,
  filePath: string,
  totalSize: number,
  headers: Record<string, string>,
): NextResponse {
  const baseHeaders: Record<string, string> = {
    ...headers,
    "Accept-Ranges": "bytes",
  };

  const rangeHeader = req.headers.get("range");
  if (rangeHeader) {
    const parsed = parseSingleByteRange(rangeHeader, totalSize);
    if (parsed === "invalid") {
      return new NextResponse(null, {
        status: 416,
        headers: { ...baseHeaders, "Content-Range": `bytes */${totalSize}` },
      });
    }
    const chunkSize = parsed.end - parsed.start + 1;
    return new NextResponse(createFileWebStream(filePath, parsed), {
      status: 206,
      headers: {
        ...baseHeaders,
        "Content-Range": `bytes ${parsed.start}-${parsed.end}/${totalSize}`,
        "Content-Length": String(chunkSize),
      },
    });
  }

  return new NextResponse(createFileWebStream(filePath), {
    status: 200,
    headers: {
      ...baseHeaders,
      "Content-Length": String(totalSize),
    },
  });
}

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
  if (folder === "lab-exams") {
    const exam = await prisma.labExamRecord.findFirst({
      where: {
        patientId: userId,
        attachmentPath: { in: candidates },
        OR: [{ releasedToPatient: true }, { uploadedByPatient: true }],
      },
      select: { id: true },
    });
    return Boolean(exam);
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
  if (folder === "vitrine") {
    const item = await prisma.recommendationItem.findFirst({
      where: { coverPath: { in: candidates }, published: true, archived: false },
      select: { id: true },
    });
    return Boolean(item);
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

  // Public branding assets (streamed from disk)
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
        const variant = await ensureImageVariantFile({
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
          return buildStreamResponse(req, variant.filePath, variant.size, {
            ...baseHeaders,
            "Content-Type": variant.contentType,
            ETag: variant.etag,
          });
        }
      }
      return buildStreamResponse(req, target, fileStat.size, {
        ...baseHeaders,
        "Content-Type": contentType,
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
    const isSecretary = isSecretaryRole(auth.user.role);
    if (isSecretary) {
      if (!canAccessFileFolder(auth.user.role, folder)) {
        return NextResponse.json(
          { error: "Acesso restrito à equipe clínica" },
          { status: 403 },
        );
      }
      if (!NON_CLINICAL_AUDIT_EXEMPT_FOLDERS.has(folder)) {
        void prisma.auditLog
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
    } else if (folder === "foods") {
      // Catalog food thumbnails are shared non-PII assets readable by any authenticated user
    } else if (!isStaff) {
      const owns = await patientOwnsFile(auth.user.id, folder, filename);
      if (!owns) {
        return NextResponse.json({ error: "Sem permissão" }, { status: 403 });
      }
    } else if (!NON_CLINICAL_AUDIT_EXEMPT_FOLDERS.has(folder)) {
      // Non-blocking LGPD audit log for clinical document/media downloads by staff
      void prisma.auditLog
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
      const variant = await ensureImageVariantFile({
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
        return buildStreamResponse(req, variant.filePath, variant.size, {
          ...headers,
          "Content-Type": variant.contentType,
          ETag: variant.etag,
        });
      }
    }

    if (ATTACHMENT_EXT.has(ext)) {
      headers["Content-Disposition"] = `attachment; filename="${filename}"`;
    }

    return buildStreamResponse(req, target, fileStat.size, headers);
  } catch {
    return NextResponse.json({ error: "Não encontrado" }, { status: 404 });
  }
}
