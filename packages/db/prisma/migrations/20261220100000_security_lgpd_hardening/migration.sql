-- Security & LGPD Hardening Migration
-- 1. Drop plaintext secret B-tree index on TwoFactor
DROP INDEX IF EXISTS "twoFactor_secret_idx";

-- 2. Add LGPD ConsentRecord table for granular consent proof & revocation (Art. 8)
CREATE TABLE "ConsentRecord" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "purpose" TEXT NOT NULL,
    "version" TEXT NOT NULL DEFAULT '1.0',
    "granted" BOOLEAN NOT NULL DEFAULT true,
    "ipHash" TEXT,
    "userAgent" TEXT,
    "grantedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "revokedAt" TIMESTAMP(3),

    CONSTRAINT "ConsentRecord_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "ConsentRecord_userId_purpose_idx" ON "ConsentRecord"("userId", "purpose");
ALTER TABLE "ConsentRecord" ADD CONSTRAINT "ConsentRecord_userId_fkey" FOREIGN KEY ("userId") REFERENCES "user"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- 3. Enrich AuditLog for LGPD Art. 37/46 accountability and add indexes
ALTER TABLE "AuditLog" ADD COLUMN "actorRole" TEXT;
ALTER TABLE "AuditLog" ADD COLUMN "ipHash" TEXT;
ALTER TABLE "AuditLog" ADD COLUMN "userAgent" TEXT;

CREATE INDEX "AuditLog_createdAt_idx" ON "AuditLog"("createdAt");
CREATE INDEX "AuditLog_userId_createdAt_idx" ON "AuditLog"("userId", "createdAt");
CREATE INDEX "AuditLog_entity_entityId_idx" ON "AuditLog"("entity", "entityId");

-- 4. Add missing operational, retention & security indexes
CREATE INDEX "user_deletedAt_idx" ON "user"("deletedAt");
CREATE INDEX "session_expiresAt_idx" ON "session"("expiresAt");
CREATE INDEX "verification_expiresAt_idx" ON "verification"("expiresAt");
CREATE INDEX "OtpCode_expiresAt_idx" ON "OtpCode"("expiresAt");
CREATE INDEX "BlockedSlot_start_end_idx" ON "BlockedSlot"("start", "end");
CREATE INDEX "BlockedSlot_source_idx" ON "BlockedSlot"("source");
CREATE INDEX "PaymentProof_appointmentId_idx" ON "PaymentProof"("appointmentId");
CREATE INDEX "PaymentProof_userId_idx" ON "PaymentProof"("userId");
CREATE INDEX "WaitlistEntry_status_offerExpiresAt_idx" ON "WaitlistEntry"("status", "offerExpiresAt");
CREATE INDEX "WaitlistEntry_typeId_status_createdAt_idx" ON "WaitlistEntry"("typeId", "status", "createdAt");
CREATE INDEX "AnamnesisResponse_patientId_submittedAt_idx" ON "AnamnesisResponse"("patientId", "submittedAt");
CREATE INDEX "ClinicalNote_patientId_createdAt_idx" ON "ClinicalNote"("patientId", "createdAt");
CREATE INDEX "FollowUp_status_dueAt_idx" ON "FollowUp"("status", "dueAt");
CREATE INDEX "FollowUp_patientId_dueAt_idx" ON "FollowUp"("patientId", "dueAt");
CREATE INDEX "PushSubscription_userId_idx" ON "PushSubscription"("userId");

-- 5. Protect mandatory 20-year clinical records (Lei 13.787/2018 + LGPD Art. 16 I) from accidental CASCADE deletion
ALTER TABLE "Appointment" DROP CONSTRAINT "Appointment_patientId_fkey";
ALTER TABLE "Appointment" ADD CONSTRAINT "Appointment_patientId_fkey" FOREIGN KEY ("patientId") REFERENCES "user"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "PaymentProof" DROP CONSTRAINT "PaymentProof_appointmentId_fkey";
ALTER TABLE "PaymentProof" ADD CONSTRAINT "PaymentProof_appointmentId_fkey" FOREIGN KEY ("appointmentId") REFERENCES "Appointment"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "PaymentProof" DROP CONSTRAINT "PaymentProof_userId_fkey";
ALTER TABLE "PaymentProof" ADD CONSTRAINT "PaymentProof_userId_fkey" FOREIGN KEY ("userId") REFERENCES "user"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "AnamnesisResponse" DROP CONSTRAINT "AnamnesisResponse_patientId_fkey";
ALTER TABLE "AnamnesisResponse" ADD CONSTRAINT "AnamnesisResponse_patientId_fkey" FOREIGN KEY ("patientId") REFERENCES "user"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "ClinicalNote" DROP CONSTRAINT "ClinicalNote_patientId_fkey";
ALTER TABLE "ClinicalNote" ADD CONSTRAINT "ClinicalNote_patientId_fkey" FOREIGN KEY ("patientId") REFERENCES "user"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "Measurement" DROP CONSTRAINT "Measurement_patientId_fkey";
ALTER TABLE "Measurement" ADD CONSTRAINT "Measurement_patientId_fkey" FOREIGN KEY ("patientId") REFERENCES "user"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "MealPlan" DROP CONSTRAINT "MealPlan_patientId_fkey";
ALTER TABLE "MealPlan" ADD CONSTRAINT "MealPlan_patientId_fkey" FOREIGN KEY ("patientId") REFERENCES "user"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
