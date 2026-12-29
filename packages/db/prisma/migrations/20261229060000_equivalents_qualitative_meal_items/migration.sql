-- APN-29: Modo Lista de Equivalentes/Qualitativo em MealItem

DO $$ BEGIN
  CREATE TYPE "MealItemMode" AS ENUM ('QUANTITATIVE', 'EQUIVALENT_GROUP', 'QUALITATIVE');
EXCEPTION
  WHEN duplicate_object THEN null;
END $$;

ALTER TABLE "MealItem"
  ADD COLUMN IF NOT EXISTS "mode" "MealItemMode" NOT NULL DEFAULT 'QUANTITATIVE',
  ADD COLUMN IF NOT EXISTS "substitutionGroupId" TEXT,
  ADD COLUMN IF NOT EXISTS "qualitativeText" TEXT,
  ADD COLUMN IF NOT EXISTS "estimatedKcal" DOUBLE PRECISION,
  ADD COLUMN IF NOT EXISTS "estimatedProteinG" DOUBLE PRECISION,
  ADD COLUMN IF NOT EXISTS "estimatedCarbsG" DOUBLE PRECISION,
  ADD COLUMN IF NOT EXISTS "estimatedFatG" DOUBLE PRECISION,
  ADD COLUMN IF NOT EXISTS "estimatedFiberG" DOUBLE PRECISION;

ALTER TABLE "MealItem"
  ALTER COLUMN "foodId" DROP NOT NULL,
  ALTER COLUMN "grams" SET DEFAULT 0;

DO $$ BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'MealItem_substitutionGroupId_fkey'
  ) THEN
    ALTER TABLE "MealItem"
      ADD CONSTRAINT "MealItem_substitutionGroupId_fkey"
      FOREIGN KEY ("substitutionGroupId") REFERENCES "SubstitutionGroup"("id")
      ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS "MealItem_substitutionGroupId_idx"
  ON "MealItem"("substitutionGroupId");
