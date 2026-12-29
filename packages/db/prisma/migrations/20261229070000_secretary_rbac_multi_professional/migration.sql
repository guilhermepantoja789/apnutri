-- APN-31: RBAC de Secretária (SECRETARY) e Suporte Multi-Profissional
-- Idempotent, zero-downtime migration with automatic backfill to earliest active clinical professional.

-- 1. Add SECRETARY role to Role enum (safe with IF NOT EXISTS; backfill below only queries existing enum values)
ALTER TYPE "Role" ADD VALUE IF NOT EXISTS 'SECRETARY';

-- 2. Add optional multi-professional ownership columns
ALTER TABLE "PatientProfile" ADD COLUMN IF NOT EXISTS "primaryNutritionistId" TEXT;
ALTER TABLE "AvailabilityRule" ADD COLUMN IF NOT EXISTS "nutritionistId" TEXT;
ALTER TABLE "BlockedSlot" ADD COLUMN IF NOT EXISTS "nutritionistId" TEXT;
ALTER TABLE "Appointment" ADD COLUMN IF NOT EXISTS "nutritionistId" TEXT;
ALTER TABLE "WaitlistEntry" ADD COLUMN IF NOT EXISTS "nutritionistId" TEXT;
ALTER TABLE "MealPlan" ADD COLUMN IF NOT EXISTS "nutritionistId" TEXT;

-- 3. Add indexes for multi-professional queries & scheduling isolation
CREATE INDEX IF NOT EXISTS "PatientProfile_primaryNutritionistId_idx" ON "PatientProfile"("primaryNutritionistId");
CREATE INDEX IF NOT EXISTS "AvailabilityRule_nutritionistId_idx" ON "AvailabilityRule"("nutritionistId");
CREATE INDEX IF NOT EXISTS "AvailabilityRule_nutritionistId_weekday_idx" ON "AvailabilityRule"("nutritionistId", "weekday");
CREATE INDEX IF NOT EXISTS "BlockedSlot_nutritionistId_idx" ON "BlockedSlot"("nutritionistId");
CREATE INDEX IF NOT EXISTS "BlockedSlot_nutritionistId_start_end_idx" ON "BlockedSlot"("nutritionistId", "start", "end");
CREATE INDEX IF NOT EXISTS "Appointment_nutritionistId_idx" ON "Appointment"("nutritionistId");
CREATE INDEX IF NOT EXISTS "Appointment_nutritionistId_start_end_idx" ON "Appointment"("nutritionistId", "start", "end");
CREATE INDEX IF NOT EXISTS "WaitlistEntry_nutritionistId_idx" ON "WaitlistEntry"("nutritionistId");
CREATE INDEX IF NOT EXISTS "WaitlistEntry_nutritionistId_status_createdAt_idx" ON "WaitlistEntry"("nutritionistId", "status", "createdAt");
CREATE INDEX IF NOT EXISTS "MealPlan_nutritionistId_idx" ON "MealPlan"("nutritionistId");
CREATE INDEX IF NOT EXISTS "MealPlan_nutritionistId_createdAt_idx" ON "MealPlan"("nutritionistId", "createdAt");

-- 4. Add foreign keys idempotently (ON DELETE SET NULL to protect historical records)
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'PatientProfile_primaryNutritionistId_fkey') THEN
    ALTER TABLE "PatientProfile"
      ADD CONSTRAINT "PatientProfile_primaryNutritionistId_fkey"
      FOREIGN KEY ("primaryNutritionistId") REFERENCES "user"("id")
      ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'AvailabilityRule_nutritionistId_fkey') THEN
    ALTER TABLE "AvailabilityRule"
      ADD CONSTRAINT "AvailabilityRule_nutritionistId_fkey"
      FOREIGN KEY ("nutritionistId") REFERENCES "user"("id")
      ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'BlockedSlot_nutritionistId_fkey') THEN
    ALTER TABLE "BlockedSlot"
      ADD CONSTRAINT "BlockedSlot_nutritionistId_fkey"
      FOREIGN KEY ("nutritionistId") REFERENCES "user"("id")
      ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'Appointment_nutritionistId_fkey') THEN
    ALTER TABLE "Appointment"
      ADD CONSTRAINT "Appointment_nutritionistId_fkey"
      FOREIGN KEY ("nutritionistId") REFERENCES "user"("id")
      ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'WaitlistEntry_nutritionistId_fkey') THEN
    ALTER TABLE "WaitlistEntry"
      ADD CONSTRAINT "WaitlistEntry_nutritionistId_fkey"
      FOREIGN KEY ("nutritionistId") REFERENCES "user"("id")
      ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'MealPlan_nutritionistId_fkey') THEN
    ALTER TABLE "MealPlan"
      ADD CONSTRAINT "MealPlan_nutritionistId_fkey"
      FOREIGN KEY ("nutritionistId") REFERENCES "user"("id")
      ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
END $$;

-- 5. Zero-downtime idempotent backfill: assign existing unassigned records to the earliest active NUTRITIONIST or ADMIN
DO $$
DECLARE
  v_primary_id TEXT;
BEGIN
  SELECT "id"
    INTO v_primary_id
    FROM "user"
   WHERE "deletedAt" IS NULL
     AND "role" IN ('NUTRITIONIST', 'ADMIN')
   ORDER BY "createdAt" ASC
   LIMIT 1;

  IF v_primary_id IS NOT NULL THEN
    UPDATE "AvailabilityRule"
       SET "nutritionistId" = v_primary_id
     WHERE "nutritionistId" IS NULL;

    UPDATE "BlockedSlot"
       SET "nutritionistId" = v_primary_id
     WHERE "nutritionistId" IS NULL;

    UPDATE "Appointment"
       SET "nutritionistId" = v_primary_id
     WHERE "nutritionistId" IS NULL;

    UPDATE "WaitlistEntry"
       SET "nutritionistId" = v_primary_id
     WHERE "nutritionistId" IS NULL;

    UPDATE "MealPlan"
       SET "nutritionistId" = v_primary_id
     WHERE "nutritionistId" IS NULL
       AND "isTemplate" = false;

    UPDATE "PatientProfile"
       SET "primaryNutritionistId" = v_primary_id
     WHERE "primaryNutritionistId" IS NULL;
  END IF;
END $$;
