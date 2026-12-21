-- Add explicit active meal plan designation per patient
ALTER TABLE "MealPlan" ADD COLUMN IF NOT EXISTS "isActive" BOOLEAN NOT NULL DEFAULT false;

-- Backfill: mark each patient's most recently published non-template plan as active
WITH latest_active AS (
  SELECT DISTINCT ON ("patientId") "id"
  FROM "MealPlan"
  WHERE "patientId" IS NOT NULL
    AND "isTemplate" = false
    AND "publishedAt" IS NOT NULL
  ORDER BY "patientId", "publishedAt" DESC, "updatedAt" DESC
)
UPDATE "MealPlan"
SET "isActive" = true
WHERE "id" IN (SELECT "id" FROM latest_active);

CREATE INDEX IF NOT EXISTS "MealPlan_patientId_isActive_idx" ON "MealPlan"("patientId", "isActive");
