-- APN-28: Biblioteca de Questionários Clínicos com Escore Automático (QRM, Disbiose, Bristol, QFA)

ALTER TABLE "AnamnesisForm" ADD COLUMN IF NOT EXISTS "templateKey" TEXT;
ALTER TABLE "AnamnesisForm" ADD COLUMN IF NOT EXISTS "scoringConfig" JSONB;
ALTER TABLE "AnamnesisForm" ADD COLUMN IF NOT EXISTS "shareScoreWithPatient" BOOLEAN NOT NULL DEFAULT false;

CREATE INDEX IF NOT EXISTS "AnamnesisForm_templateKey_idx"
  ON "AnamnesisForm"("templateKey");

ALTER TABLE "AnamnesisResponse" ADD COLUMN IF NOT EXISTS "scoreSummary" JSONB;
