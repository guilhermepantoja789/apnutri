-- Daily AI Usage Quota Tracking (APN-18):
-- Durable per-user AI usage log immune to FoodLogEntry deletions (APN-17).

CREATE TABLE IF NOT EXISTS "AiUsageLog" (
  "id" TEXT NOT NULL,
  "userId" TEXT NOT NULL,
  "feature" TEXT NOT NULL,
  "channel" "Channel" NOT NULL DEFAULT 'WEB',
  "model" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "AiUsageLog_pkey" PRIMARY KEY ("id")
);

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'AiUsageLog_userId_fkey'
  ) THEN
    ALTER TABLE "AiUsageLog"
      ADD CONSTRAINT "AiUsageLog_userId_fkey"
      FOREIGN KEY ("userId") REFERENCES "user"("id")
      ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS "AiUsageLog_userId_feature_createdAt_idx"
  ON "AiUsageLog"("userId", "feature", "createdAt");

CREATE INDEX IF NOT EXISTS "AiUsageLog_feature_createdAt_idx"
  ON "AiUsageLog"("feature", "createdAt");
