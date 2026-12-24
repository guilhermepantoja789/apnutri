-- Evolutionary AI Food Catalog (APN-16):
-- Allows persisting AI-estimated foods pending nutritionist curation with usage/confidence tracking.

ALTER TYPE "FoodSource" ADD VALUE IF NOT EXISTS 'AI_ESTIMATED';

ALTER TABLE "Food"
  ADD COLUMN IF NOT EXISTS "aiUsageCount" INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS "aiConfidence" TEXT;

CREATE INDEX IF NOT EXISTS "Food_source_verified_active_idx"
  ON "Food"("source", "verified", "active");
