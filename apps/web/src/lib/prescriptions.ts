import { hashIp, prisma, seedPrescriptionTemplates } from "@apnutri/db";

export * from "./prescriptions-shared";

let templatesReadyPromise: Promise<void> | null = null;

/**
 * Ensures the initial clinical PrescriptionTemplate library exists in the database
 * without requiring a manual re-seed after running migrations.
 */
export async function ensurePrescriptionTemplatesSeeded(): Promise<void> {
  if (templatesReadyPromise) return templatesReadyPromise;
  templatesReadyPromise = (async () => {
    const count = await prisma.prescriptionTemplate.count();
    if (count === 0) {
      await seedPrescriptionTemplates(prisma);
    }
  })().catch((err) => {
    templatesReadyPromise = null;
    throw err;
  });
  return templatesReadyPromise;
}

export async function recordPrescriptionAuditLog(input: {
  userId: string;
  actorRole: string;
  ip?: string | null;
  userAgent?: string | null;
  action: string;
  entity: "Prescription" | "PrescriptionTemplate";
  entityId: string;
  meta?: Record<string, unknown>;
}): Promise<void> {
  await prisma.auditLog
    .create({
      data: {
        userId: input.userId,
        actorRole: input.actorRole,
        ipHash: input.ip ? hashIp(input.ip) : null,
        userAgent: input.userAgent?.slice(0, 200) || null,
        action: input.action,
        entity: input.entity,
        entityId: input.entityId,
        meta: input.meta ? (input.meta as object) : undefined,
      },
    })
    .catch((err) => {
      console.error("[prescriptions] falha ao registrar AuditLog:", err);
    });
}
