-- Add optional image metadata to Food catalog items
ALTER TABLE "Food" ADD COLUMN IF NOT EXISTS "imagePath" TEXT;
ALTER TABLE "Food" ADD COLUMN IF NOT EXISTS "imageSource" TEXT;
