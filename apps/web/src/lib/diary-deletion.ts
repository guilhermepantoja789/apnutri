import { prisma } from "@apnutri/db";
import { deleteUploadFile } from "./uploads";

export interface DeleteFoodLogsCriteria {
  id?: string;
  ids?: string[];
  photoPath?: string;
  mealName?: string;
  date?: string; // YYYY-MM-DD
}

export interface DeleteFoodLogsResult {
  deletedCount: number;
  deletedIds: string[];
  cleanedPhotos: string[];
}

function buildDayRange(dateIso: string): { start: Date; end: Date } | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateIso)) return null;
  const start = new Date(`${dateIso}T00:00:00`);
  if (Number.isNaN(start.getTime())) return null;
  start.setHours(0, 0, 0, 0);
  const end = new Date(start.getTime() + 86_400_000);
  return { start, end };
}

/**
 * Deletes FoodLogEntry records strictly scoped to `patientId` and removes any
 * orphaned meal photos in `/api/files/meals/` that are no longer referenced.
 * Intentionally does NOT remove AiUsageLog rows so daily AI quotas remain tamper-proof (APN-18).
 */
export async function deletePatientFoodLogs(
  patientId: string,
  criteria: DeleteFoodLogsCriteria,
): Promise<DeleteFoodLogsResult> {
  const where: Record<string, unknown> = { patientId };

  if (criteria.id) {
    where.id = criteria.id;
  } else if (criteria.ids && criteria.ids.length > 0) {
    const cleanIds = Array.from(
      new Set(criteria.ids.map((s) => s.trim()).filter(Boolean)),
    ).slice(0, 100);
    if (cleanIds.length === 0) {
      return { deletedCount: 0, deletedIds: [], cleanedPhotos: [] };
    }
    where.id = { in: cleanIds };
  } else if (criteria.photoPath) {
    where.photoPath = criteria.photoPath;
  } else if (criteria.mealName && criteria.date) {
    const range = buildDayRange(criteria.date);
    if (!range) {
      return { deletedCount: 0, deletedIds: [], cleanedPhotos: [] };
    }
    where.mealName = criteria.mealName;
    where.loggedAt = { gte: range.start, lt: range.end };
  } else {
    return { deletedCount: 0, deletedIds: [], cleanedPhotos: [] };
  }

  const targets = await prisma.foodLogEntry.findMany({
    where,
    select: { id: true, photoPath: true },
  });

  if (targets.length === 0) {
    return { deletedCount: 0, deletedIds: [], cleanedPhotos: [] };
  }

  const deletedIds = targets.map((t) => t.id);
  const mealPhotos = Array.from(
    new Set(
      targets
        .map((t) => t.photoPath)
        .filter((p): p is string => typeof p === "string" && p.startsWith("/api/files/meals/")),
    ),
  );

  const deleted = await prisma.foodLogEntry.deleteMany({
    where: { id: { in: deletedIds }, patientId },
  });

  const cleanedPhotos: string[] = [];
  for (const photoPath of mealPhotos) {
    const [otherLog, feedRef, communityRef] = await Promise.all([
      prisma.foodLogEntry
        .findFirst({ where: { photoPath }, select: { id: true } })
        .catch(() => null),
      prisma.feedPost
        ?.findFirst({ where: { coverPath: photoPath }, select: { id: true } })
        .catch(() => null),
      prisma.communityPost
        ?.findFirst({ where: { photoPath }, select: { id: true } })
        .catch(() => null),
    ]);

    if (!otherLog && !feedRef && !communityRef) {
      await deleteUploadFile(photoPath, "meals").catch(() => null);
      cleanedPhotos.push(photoPath);
    }
  }

  return {
    deletedCount: deleted.count,
    deletedIds,
    cleanedPhotos,
  };
}
