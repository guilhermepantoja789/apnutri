-- Add optional Brazilian macro-region (NORTE, NORDESTE, CENTRO_OESTE, SUDESTE, SUL) to PatientProfile
-- Used for subtle, non-identifying food regionalization in AI meal plans and substitutions.
ALTER TABLE "PatientProfile" ADD COLUMN IF NOT EXISTS "region" TEXT;
