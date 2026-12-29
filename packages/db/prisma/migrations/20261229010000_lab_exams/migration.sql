-- APN-19: Central de Exames Laboratoriais e Pedido de Exames em PDF

-- 1. Create LabResultStatus enum (idempotent)
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'LabResultStatus') THEN
    CREATE TYPE "LabResultStatus" AS ENUM (
      'LOW',
      'OPTIMAL',
      'NORMAL',
      'HIGH'
    );
  END IF;
END $$;

-- 2. Create LabBiomarker catalog table
CREATE TABLE IF NOT EXISTS "LabBiomarker" (
  "id" TEXT NOT NULL,
  "slug" TEXT NOT NULL,
  "name" TEXT NOT NULL,
  "acronym" TEXT NOT NULL,
  "unit" TEXT NOT NULL,
  "category" TEXT NOT NULL,
  "refMinMale" DOUBLE PRECISION,
  "refMaxMale" DOUBLE PRECISION,
  "refMinFemale" DOUBLE PRECISION,
  "refMaxFemale" DOUBLE PRECISION,
  "optMinMale" DOUBLE PRECISION,
  "optMaxMale" DOUBLE PRECISION,
  "optMinFemale" DOUBLE PRECISION,
  "optMaxFemale" DOUBLE PRECISION,
  "sortOrder" INTEGER NOT NULL DEFAULT 0,
  "active" BOOLEAN NOT NULL DEFAULT true,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "LabBiomarker_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "LabBiomarker_slug_key"
  ON "LabBiomarker"("slug");

CREATE INDEX IF NOT EXISTS "LabBiomarker_category_sortOrder_idx"
  ON "LabBiomarker"("category", "sortOrder");

CREATE INDEX IF NOT EXISTS "LabBiomarker_active_sortOrder_idx"
  ON "LabBiomarker"("active", "sortOrder");

-- 3. Create LabExamRecord table
CREATE TABLE IF NOT EXISTS "LabExamRecord" (
  "id" TEXT NOT NULL,
  "patientId" TEXT NOT NULL,
  "collectedAt" TIMESTAMP(3) NOT NULL,
  "labName" TEXT,
  "attachmentPath" TEXT,
  "notes" TEXT,
  "releasedToPatient" BOOLEAN NOT NULL DEFAULT false,
  "uploadedByPatient" BOOLEAN NOT NULL DEFAULT false,
  "reviewedAt" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "LabExamRecord_pkey" PRIMARY KEY ("id")
);

CREATE INDEX IF NOT EXISTS "LabExamRecord_patientId_collectedAt_idx"
  ON "LabExamRecord"("patientId", "collectedAt" DESC);

CREATE INDEX IF NOT EXISTS "LabExamRecord_patientId_releasedToPatient_idx"
  ON "LabExamRecord"("patientId", "releasedToPatient");

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'LabExamRecord_patientId_fkey'
  ) THEN
    ALTER TABLE "LabExamRecord"
      ADD CONSTRAINT "LabExamRecord_patientId_fkey"
      FOREIGN KEY ("patientId") REFERENCES "user"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
  END IF;
END $$;

-- 4. Create LabExamResult table
CREATE TABLE IF NOT EXISTS "LabExamResult" (
  "id" TEXT NOT NULL,
  "recordId" TEXT NOT NULL,
  "biomarkerId" TEXT NOT NULL,
  "value" DOUBLE PRECISION NOT NULL,
  "unit" TEXT NOT NULL,
  "status" "LabResultStatus" NOT NULL,
  "note" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "LabExamResult_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "LabExamResult_recordId_biomarkerId_key"
  ON "LabExamResult"("recordId", "biomarkerId");

CREATE INDEX IF NOT EXISTS "LabExamResult_recordId_idx"
  ON "LabExamResult"("recordId");

CREATE INDEX IF NOT EXISTS "LabExamResult_biomarkerId_idx"
  ON "LabExamResult"("biomarkerId");

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'LabExamResult_recordId_fkey'
  ) THEN
    ALTER TABLE "LabExamResult"
      ADD CONSTRAINT "LabExamResult_recordId_fkey"
      FOREIGN KEY ("recordId") REFERENCES "LabExamRecord"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'LabExamResult_biomarkerId_fkey'
  ) THEN
    ALTER TABLE "LabExamResult"
      ADD CONSTRAINT "LabExamResult_biomarkerId_fkey"
      FOREIGN KEY ("biomarkerId") REFERENCES "LabBiomarker"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
  END IF;
END $$;

-- 5. Create LabExamOrder table
CREATE TABLE IF NOT EXISTS "LabExamOrder" (
  "id" TEXT NOT NULL,
  "patientId" TEXT NOT NULL,
  "authorId" TEXT NOT NULL,
  "title" TEXT NOT NULL,
  "presetKey" TEXT,
  "clinicalIndication" TEXT,
  "itemsJson" JSONB NOT NULL,
  "professionalName" TEXT,
  "professionalCrn" TEXT,
  "issuedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "sentWhatsappAt" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "LabExamOrder_pkey" PRIMARY KEY ("id")
);

CREATE INDEX IF NOT EXISTS "LabExamOrder_patientId_issuedAt_idx"
  ON "LabExamOrder"("patientId", "issuedAt" DESC);

CREATE INDEX IF NOT EXISTS "LabExamOrder_authorId_idx"
  ON "LabExamOrder"("authorId");

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'LabExamOrder_patientId_fkey'
  ) THEN
    ALTER TABLE "LabExamOrder"
      ADD CONSTRAINT "LabExamOrder_patientId_fkey"
      FOREIGN KEY ("patientId") REFERENCES "user"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'LabExamOrder_authorId_fkey'
  ) THEN
    ALTER TABLE "LabExamOrder"
      ADD CONSTRAINT "LabExamOrder_authorId_fkey"
      FOREIGN KEY ("authorId") REFERENCES "user"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
  END IF;
END $$;
