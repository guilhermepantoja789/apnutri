ALTER TABLE "account" ADD COLUMN IF NOT EXISTS "issuer" TEXT NOT NULL DEFAULT 'local:credential';
