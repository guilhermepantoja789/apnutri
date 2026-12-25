-- APN-11: Vitrine de Suplementos / Indicações (visual showcase curated by nutritionist)

-- 1. Create RecommendationCategory enum (idempotent)
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'RecommendationCategory') THEN
    CREATE TYPE "RecommendationCategory" AS ENUM (
      'SUPPLEMENT',
      'MEDICATION',
      'PHYTOTHERAPIC',
      'FOOD_PRODUCT',
      'ACCESSORY',
      'OTHER'
    );
  END IF;
END $$;

-- 2. Create RecommendationItem table
CREATE TABLE IF NOT EXISTS "RecommendationItem" (
  "id" TEXT NOT NULL,
  "authorId" TEXT NOT NULL,
  "title" TEXT NOT NULL,
  "brand" TEXT,
  "category" "RecommendationCategory" NOT NULL DEFAULT 'SUPPLEMENT',
  "subtitle" TEXT,
  "description" TEXT NOT NULL,
  "dosageNote" TEXT,
  "timingLabel" TEXT,
  "cautionNote" TEXT,
  "coverPath" TEXT,
  "externalUrl" TEXT,
  "externalLabel" TEXT,
  "couponCode" TEXT,
  "priceHint" TEXT,
  "tags" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
  "featured" BOOLEAN NOT NULL DEFAULT false,
  "published" BOOLEAN NOT NULL DEFAULT true,
  "archived" BOOLEAN NOT NULL DEFAULT false,
  "sortOrder" INTEGER NOT NULL DEFAULT 0,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "RecommendationItem_pkey" PRIMARY KEY ("id")
);

CREATE INDEX IF NOT EXISTS "RecommendationItem_vitrine_active_idx"
  ON "RecommendationItem"("published", "archived", "featured" DESC, "sortOrder", "createdAt" DESC);

CREATE INDEX IF NOT EXISTS "RecommendationItem_category_published_archived_idx"
  ON "RecommendationItem"("category", "published", "archived");

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'RecommendationItem_authorId_fkey'
  ) THEN
    ALTER TABLE "RecommendationItem"
      ADD CONSTRAINT "RecommendationItem_authorId_fkey"
      FOREIGN KEY ("authorId") REFERENCES "user"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
END $$;

-- 3. Create RecommendationBookmark table (patient favorites)
CREATE TABLE IF NOT EXISTS "RecommendationBookmark" (
  "id" TEXT NOT NULL,
  "itemId" TEXT NOT NULL,
  "userId" TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "RecommendationBookmark_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "RecommendationBookmark_itemId_userId_key"
  ON "RecommendationBookmark"("itemId", "userId");

CREATE INDEX IF NOT EXISTS "RecommendationBookmark_userId_createdAt_idx"
  ON "RecommendationBookmark"("userId", "createdAt" DESC);

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'RecommendationBookmark_itemId_fkey'
  ) THEN
    ALTER TABLE "RecommendationBookmark"
      ADD CONSTRAINT "RecommendationBookmark_itemId_fkey"
      FOREIGN KEY ("itemId") REFERENCES "RecommendationItem"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'RecommendationBookmark_userId_fkey'
  ) THEN
    ALTER TABLE "RecommendationBookmark"
      ADD CONSTRAINT "RecommendationBookmark_userId_fkey"
      FOREIGN KEY ("userId") REFERENCES "user"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
END $$;
