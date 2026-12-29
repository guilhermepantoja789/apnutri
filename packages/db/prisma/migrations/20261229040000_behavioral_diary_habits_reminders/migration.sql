-- APN-26: Diário Comportamental, Check-in de Hábitos e Lembretes Push (Água/Suplementos)

-- 1. Create enums (idempotent)
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'FoodLogMood') THEN
    CREATE TYPE "FoodLogMood" AS ENUM (
      'CALM',
      'ANXIOUS',
      'STRESSED',
      'TIRED',
      'HAPPY',
      'RUSHED'
    );
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'FoodLogAdherence') THEN
    CREATE TYPE "FoodLogAdherence" AS ENUM (
      'ON_PLAN',
      'PARTIAL',
      'OFF_PLAN'
    );
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'PatientReminderKind') THEN
    CREATE TYPE "PatientReminderKind" AS ENUM (
      'HYDRATION',
      'SUPPLEMENT',
      'MEAL',
      'HABIT'
    );
  END IF;
END $$;

-- 2. Extend FoodLogEntry with optional behavioral fields
ALTER TABLE "FoodLogEntry" ADD COLUMN IF NOT EXISTS "hungerBefore" INTEGER;
ALTER TABLE "FoodLogEntry" ADD COLUMN IF NOT EXISTS "satietyAfter" INTEGER;
ALTER TABLE "FoodLogEntry" ADD COLUMN IF NOT EXISTS "mood" "FoodLogMood";
ALTER TABLE "FoodLogEntry" ADD COLUMN IF NOT EXISTS "symptoms" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[];
ALTER TABLE "FoodLogEntry" ADD COLUMN IF NOT EXISTS "adherence" "FoodLogAdherence";

-- 3. Extend Goal with frequency & icon
ALTER TABLE "Goal" ADD COLUMN IF NOT EXISTS "frequency" TEXT NOT NULL DEFAULT 'daily';
ALTER TABLE "Goal" ADD COLUMN IF NOT EXISTS "icon" TEXT;

CREATE INDEX IF NOT EXISTS "Goal_patientId_status_idx"
  ON "Goal"("patientId", "status");

-- 4. Create GoalCheckIn table
CREATE TABLE IF NOT EXISTS "GoalCheckIn" (
  "id" TEXT NOT NULL,
  "goalId" TEXT NOT NULL,
  "patientId" TEXT NOT NULL,
  "date" TEXT NOT NULL,
  "completed" BOOLEAN NOT NULL DEFAULT true,
  "value" DOUBLE PRECISION,
  "note" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "GoalCheckIn_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "GoalCheckIn_goalId_date_key"
  ON "GoalCheckIn"("goalId", "date");

CREATE INDEX IF NOT EXISTS "GoalCheckIn_patientId_date_idx"
  ON "GoalCheckIn"("patientId", "date");

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'GoalCheckIn_goalId_fkey'
  ) THEN
    ALTER TABLE "GoalCheckIn"
      ADD CONSTRAINT "GoalCheckIn_goalId_fkey"
      FOREIGN KEY ("goalId") REFERENCES "Goal"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'GoalCheckIn_patientId_fkey'
  ) THEN
    ALTER TABLE "GoalCheckIn"
      ADD CONSTRAINT "GoalCheckIn_patientId_fkey"
      FOREIGN KEY ("patientId") REFERENCES "user"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
END $$;

-- 5. Create PatientReminder table
CREATE TABLE IF NOT EXISTS "PatientReminder" (
  "id" TEXT NOT NULL,
  "patientId" TEXT NOT NULL,
  "kind" "PatientReminderKind" NOT NULL,
  "label" TEXT NOT NULL,
  "times" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
  "intervalMin" INTEGER,
  "windowStart" TEXT,
  "windowEnd" TEXT,
  "quietStart" TEXT,
  "quietEnd" TEXT,
  "active" BOOLEAN NOT NULL DEFAULT true,
  "lastSentAt" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "PatientReminder_pkey" PRIMARY KEY ("id")
);

CREATE INDEX IF NOT EXISTS "PatientReminder_active_kind_idx"
  ON "PatientReminder"("active", "kind");

CREATE INDEX IF NOT EXISTS "PatientReminder_patientId_active_idx"
  ON "PatientReminder"("patientId", "active");

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'PatientReminder_patientId_fkey'
  ) THEN
    ALTER TABLE "PatientReminder"
      ADD CONSTRAINT "PatientReminder_patientId_fkey"
      FOREIGN KEY ("patientId") REFERENCES "user"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
END $$;
