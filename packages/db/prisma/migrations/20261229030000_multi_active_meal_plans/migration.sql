-- Support multiple active meal plans per patient with routine labels, weekdays, and ordering (APN-23)
ALTER TABLE "MealPlan" ADD COLUMN IF NOT EXISTS "variantLabel" TEXT;
ALTER TABLE "MealPlan" ADD COLUMN IF NOT EXISTS "weekdays" INTEGER[] NOT NULL DEFAULT ARRAY[]::INTEGER[];
ALTER TABLE "MealPlan" ADD COLUMN IF NOT EXISTS "displayOrder" INTEGER NOT NULL DEFAULT 0;

CREATE INDEX IF NOT EXISTS "MealPlan_patientId_isActive_displayOrder_idx"
  ON "MealPlan"("patientId", "isActive", "displayOrder");
