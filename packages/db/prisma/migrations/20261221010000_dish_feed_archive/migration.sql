-- APN-2: Comunidade / Menu / Feed de Pratos (Archive + Daily Meal Recommendations + Full Nutrition)

-- 1. Add DISH to FeedPostKind enum (idempotent)
ALTER TYPE "FeedPostKind" ADD VALUE IF NOT EXISTS 'DISH';

-- 2. Create MealSlot enum (idempotent)
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'MealSlot') THEN
    CREATE TYPE "MealSlot" AS ENUM (
      'BREAKFAST',
      'MORNING_SNACK',
      'LUNCH',
      'AFTERNOON_SNACK',
      'DINNER',
      'SUPPER'
    );
  END IF;
END $$;

-- 3. Extend FeedPost with archive flag, meal slot, portion metadata, tags, and nutritional facts
ALTER TABLE "FeedPost"
  ADD COLUMN IF NOT EXISTS "mealSlot" "MealSlot",
  ADD COLUMN IF NOT EXISTS "archived" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS "portionLabel" TEXT,
  ADD COLUMN IF NOT EXISTS "servings" INTEGER DEFAULT 1,
  ADD COLUMN IF NOT EXISTS "prepTimeMin" INTEGER,
  ADD COLUMN IF NOT EXISTS "totalGrams" DOUBLE PRECISION,
  ADD COLUMN IF NOT EXISTS "energyKcal" DOUBLE PRECISION,
  ADD COLUMN IF NOT EXISTS "proteinG" DOUBLE PRECISION,
  ADD COLUMN IF NOT EXISTS "carbsG" DOUBLE PRECISION,
  ADD COLUMN IF NOT EXISTS "fatG" DOUBLE PRECISION,
  ADD COLUMN IF NOT EXISTS "fiberG" DOUBLE PRECISION,
  ADD COLUMN IF NOT EXISTS "sodiumMg" DOUBLE PRECISION,
  ADD COLUMN IF NOT EXISTS "sugarG" DOUBLE PRECISION,
  ADD COLUMN IF NOT EXISTS "saturatedFatG" DOUBLE PRECISION,
  ADD COLUMN IF NOT EXISTS "tags" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[];

CREATE INDEX IF NOT EXISTS "FeedPost_kind_published_archived_mealSlot_idx"
  ON "FeedPost"("kind", "published", "archived", "mealSlot");

-- 4. Create FeedPostIngredient table for detailed dish ingredients linked to Food catalog
CREATE TABLE IF NOT EXISTS "FeedPostIngredient" (
  "id" TEXT NOT NULL,
  "postId" TEXT NOT NULL,
  "foodId" TEXT,
  "measureId" TEXT,
  "label" TEXT NOT NULL,
  "measureLabel" TEXT,
  "quantity" DOUBLE PRECISION NOT NULL DEFAULT 1,
  "grams" DOUBLE PRECISION NOT NULL DEFAULT 100,
  "energyKcal" DOUBLE PRECISION NOT NULL DEFAULT 0,
  "proteinG" DOUBLE PRECISION NOT NULL DEFAULT 0,
  "carbsG" DOUBLE PRECISION NOT NULL DEFAULT 0,
  "fatG" DOUBLE PRECISION NOT NULL DEFAULT 0,
  "fiberG" DOUBLE PRECISION NOT NULL DEFAULT 0,
  "sodiumMg" DOUBLE PRECISION,
  "sugarG" DOUBLE PRECISION,
  "saturatedFatG" DOUBLE PRECISION,
  "sortOrder" INTEGER NOT NULL DEFAULT 0,

  CONSTRAINT "FeedPostIngredient_pkey" PRIMARY KEY ("id")
);

CREATE INDEX IF NOT EXISTS "FeedPostIngredient_postId_sortOrder_idx"
  ON "FeedPostIngredient"("postId", "sortOrder");

CREATE INDEX IF NOT EXISTS "FeedPostIngredient_foodId_idx"
  ON "FeedPostIngredient"("foodId");

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'FeedPostIngredient_postId_fkey'
  ) THEN
    ALTER TABLE "FeedPostIngredient"
      ADD CONSTRAINT "FeedPostIngredient_postId_fkey"
      FOREIGN KEY ("postId") REFERENCES "FeedPost"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'FeedPostIngredient_foodId_fkey'
  ) THEN
    ALTER TABLE "FeedPostIngredient"
      ADD CONSTRAINT "FeedPostIngredient_foodId_fkey"
      FOREIGN KEY ("foodId") REFERENCES "Food"("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'FeedPostIngredient_measureId_fkey'
  ) THEN
    ALTER TABLE "FeedPostIngredient"
      ADD CONSTRAINT "FeedPostIngredient_measureId_fkey"
      FOREIGN KEY ("measureId") REFERENCES "HouseholdMeasure"("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
END $$;
