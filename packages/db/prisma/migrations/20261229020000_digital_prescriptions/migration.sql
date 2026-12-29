-- APN-20: Receituário Digital em PDF (Suplementos/Manipulados) + Biblioteca de Fórmulas

-- 1. Create PrescriptionItemType enum (idempotent)
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'PrescriptionItemType') THEN
    CREATE TYPE "PrescriptionItemType" AS ENUM (
      'SUPPLEMENT',
      'COMPOUNDED',
      'PHYTOTHERAPIC',
      'OTHER'
    );
  END IF;
END $$;

-- 2. Create Prescription table
CREATE TABLE IF NOT EXISTS "Prescription" (
  "id" TEXT NOT NULL,
  "patientId" TEXT NOT NULL,
  "authorId" TEXT NOT NULL,
  "appointmentId" TEXT,
  "title" TEXT NOT NULL,
  "validityDays" INTEGER,
  "validUntil" TIMESTAMP(3),
  "durationLabel" TEXT,
  "generalNotes" TEXT,
  "professionalName" TEXT,
  "professionalCrn" TEXT,
  "isActive" BOOLEAN NOT NULL DEFAULT true,
  "issuedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "sentWhatsappAt" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "Prescription_pkey" PRIMARY KEY ("id")
);

CREATE INDEX IF NOT EXISTS "Prescription_patientId_isActive_issuedAt_idx"
  ON "Prescription"("patientId", "isActive", "issuedAt" DESC);

CREATE INDEX IF NOT EXISTS "Prescription_patientId_issuedAt_idx"
  ON "Prescription"("patientId", "issuedAt" DESC);

CREATE INDEX IF NOT EXISTS "Prescription_authorId_idx"
  ON "Prescription"("authorId");

CREATE INDEX IF NOT EXISTS "Prescription_appointmentId_idx"
  ON "Prescription"("appointmentId");

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'Prescription_patientId_fkey'
  ) THEN
    ALTER TABLE "Prescription"
      ADD CONSTRAINT "Prescription_patientId_fkey"
      FOREIGN KEY ("patientId") REFERENCES "user"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'Prescription_authorId_fkey'
  ) THEN
    ALTER TABLE "Prescription"
      ADD CONSTRAINT "Prescription_authorId_fkey"
      FOREIGN KEY ("authorId") REFERENCES "user"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'Prescription_appointmentId_fkey'
  ) THEN
    ALTER TABLE "Prescription"
      ADD CONSTRAINT "Prescription_appointmentId_fkey"
      FOREIGN KEY ("appointmentId") REFERENCES "Appointment"("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
END $$;

-- 3. Create PrescriptionItem table
CREATE TABLE IF NOT EXISTS "PrescriptionItem" (
  "id" TEXT NOT NULL,
  "prescriptionId" TEXT NOT NULL,
  "type" "PrescriptionItemType" NOT NULL DEFAULT 'SUPPLEMENT',
  "name" TEXT NOT NULL,
  "compositionJson" JSONB,
  "dose" TEXT,
  "posology" TEXT NOT NULL,
  "timingLabel" TEXT,
  "route" TEXT,
  "quantityLabel" TEXT,
  "duration" TEXT,
  "suggestedBrand" TEXT,
  "recommendationItemId" TEXT,
  "notes" TEXT,
  "sortOrder" INTEGER NOT NULL DEFAULT 0,

  CONSTRAINT "PrescriptionItem_pkey" PRIMARY KEY ("id")
);

CREATE INDEX IF NOT EXISTS "PrescriptionItem_prescriptionId_sortOrder_idx"
  ON "PrescriptionItem"("prescriptionId", "sortOrder");

CREATE INDEX IF NOT EXISTS "PrescriptionItem_recommendationItemId_idx"
  ON "PrescriptionItem"("recommendationItemId");

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'PrescriptionItem_prescriptionId_fkey'
  ) THEN
    ALTER TABLE "PrescriptionItem"
      ADD CONSTRAINT "PrescriptionItem_prescriptionId_fkey"
      FOREIGN KEY ("prescriptionId") REFERENCES "Prescription"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'PrescriptionItem_recommendationItemId_fkey'
  ) THEN
    ALTER TABLE "PrescriptionItem"
      ADD CONSTRAINT "PrescriptionItem_recommendationItemId_fkey"
      FOREIGN KEY ("recommendationItemId") REFERENCES "RecommendationItem"("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
END $$;

-- 4. Create PrescriptionTemplate table
CREATE TABLE IF NOT EXISTS "PrescriptionTemplate" (
  "id" TEXT NOT NULL,
  "slug" TEXT NOT NULL,
  "title" TEXT NOT NULL,
  "clinicalGoal" TEXT NOT NULL,
  "description" TEXT,
  "generalNotes" TEXT,
  "itemsJson" JSONB NOT NULL,
  "active" BOOLEAN NOT NULL DEFAULT true,
  "isSystem" BOOLEAN NOT NULL DEFAULT false,
  "createdById" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "PrescriptionTemplate_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "PrescriptionTemplate_slug_key"
  ON "PrescriptionTemplate"("slug");

CREATE INDEX IF NOT EXISTS "PrescriptionTemplate_active_clinicalGoal_idx"
  ON "PrescriptionTemplate"("active", "clinicalGoal");

CREATE INDEX IF NOT EXISTS "PrescriptionTemplate_clinicalGoal_idx"
  ON "PrescriptionTemplate"("clinicalGoal");

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'PrescriptionTemplate_createdById_fkey'
  ) THEN
    ALTER TABLE "PrescriptionTemplate"
      ADD CONSTRAINT "PrescriptionTemplate_createdById_fkey"
      FOREIGN KEY ("createdById") REFERENCES "user"("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
END $$;
