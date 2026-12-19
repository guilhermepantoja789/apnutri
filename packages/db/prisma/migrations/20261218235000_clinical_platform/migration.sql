CREATE EXTENSION IF NOT EXISTS pg_trgm;
CREATE EXTENSION IF NOT EXISTS unaccent;

-- CreateEnum
CREATE TYPE "BiologicalSex" AS ENUM ('MALE', 'FEMALE');

-- CreateEnum
CREATE TYPE "FoodSource" AS ENUM ('TACO', 'IBGE', 'OFF', 'USDA', 'CUSTOM');

-- CreateEnum
CREATE TYPE "MeasurementSource" AS ENUM ('MANUAL', 'INBODY_CSV', 'BIA_REPORT_AI', 'WITHINGS', 'WEB_BLUETOOTH');

-- CreateEnum
CREATE TYPE "FoodLogSource" AS ENUM ('PLAN', 'SEARCH', 'BARCODE', 'AI_PHOTO', 'RECALL_24H');

-- CreateEnum
CREATE TYPE "ThreadMode" AS ENUM ('BOT', 'HUMAN');

-- CreateEnum
CREATE TYPE "DirectMessageType" AS ENUM ('TEXT', 'IMAGE', 'AUDIO', 'MEAL_PHOTO');

-- CreateEnum
CREATE TYPE "FeedPostKind" AS ENUM ('TIP', 'RECIPE', 'VIDEO', 'NOTICE');

-- CreateEnum
CREATE TYPE "ChallengeKind" AS ENUM ('HYDRATION', 'ADHERENCE', 'RECIPE', 'CUSTOM');

-- AlterTable
ALTER TABLE "MealPlan" ADD COLUMN     "calculationId" TEXT,
ADD COLUMN     "isTemplate" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "notes" TEXT,
ADD COLUMN     "recipesJson" JSONB,
ADD COLUMN     "targetCarbsG" DOUBLE PRECISION,
ADD COLUMN     "targetFatG" DOUBLE PRECISION,
ADD COLUMN     "targetFiberG" DOUBLE PRECISION,
ADD COLUMN     "targetKcal" DOUBLE PRECISION,
ADD COLUMN     "targetProteinG" DOUBLE PRECISION,
ADD COLUMN     "waterMl" INTEGER,
ALTER COLUMN "patientId" DROP NOT NULL;

-- AlterTable
ALTER TABLE "Measurement" ADD COLUMN     "abdominalMm" DOUBLE PRECISION,
ADD COLUMN     "armFlexedCm" DOUBLE PRECISION,
ADD COLUMN     "armRelaxedCm" DOUBLE PRECISION,
ADD COLUMN     "bicepsMm" DOUBLE PRECISION,
ADD COLUMN     "bmi" DOUBLE PRECISION,
ADD COLUMN     "bmrDeviceKcal" DOUBLE PRECISION,
ADD COLUMN     "boneMassKg" DOUBLE PRECISION,
ADD COLUMN     "calfCm" DOUBLE PRECISION,
ADD COLUMN     "calfMm" DOUBLE PRECISION,
ADD COLUMN     "chestCm" DOUBLE PRECISION,
ADD COLUMN     "chestMm" DOUBLE PRECISION,
ADD COLUMN     "deviceModel" TEXT,
ADD COLUMN     "fatMassKg" DOUBLE PRECISION,
ADD COLUMN     "forearmCm" DOUBLE PRECISION,
ADD COLUMN     "leanMassKg" DOUBLE PRECISION,
ADD COLUMN     "midaxillaryMm" DOUBLE PRECISION,
ADD COLUMN     "neckCm" DOUBLE PRECISION,
ADD COLUMN     "phaseAngleDeg" DOUBLE PRECISION,
ADD COLUMN     "protocol" TEXT,
ADD COLUMN     "reactanceOhm" DOUBLE PRECISION,
ADD COLUMN     "reportFilePath" TEXT,
ADD COLUMN     "resistanceOhm" DOUBLE PRECISION,
ADD COLUMN     "segmentalData" JSONB,
ADD COLUMN     "skeletalMuscleKg" DOUBLE PRECISION,
ADD COLUMN     "source" "MeasurementSource" NOT NULL DEFAULT 'MANUAL',
ADD COLUMN     "subscapularMm" DOUBLE PRECISION,
ADD COLUMN     "suprailiacMm" DOUBLE PRECISION,
ADD COLUMN     "thighCm" DOUBLE PRECISION,
ADD COLUMN     "thighMm" DOUBLE PRECISION,
ADD COLUMN     "totalBodyWaterL" DOUBLE PRECISION,
ADD COLUMN     "tricepsMm" DOUBLE PRECISION,
ADD COLUMN     "visceralFatLevel" DOUBLE PRECISION,
ADD COLUMN     "whr" DOUBLE PRECISION,
ADD COLUMN     "whtr" DOUBLE PRECISION;

-- AlterTable
ALTER TABLE "PatientProfile" ADD COLUMN     "activityLevel" TEXT DEFAULT 'moderate',
ADD COLUMN     "biologicalSex" "BiologicalSex",
ADD COLUMN     "communityAlias" TEXT,
ADD COLUMN     "communityOptIn" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "withingsAccessToken" TEXT,
ADD COLUMN     "withingsRefreshToken" TEXT,
ADD COLUMN     "withingsTokenExpiry" TIMESTAMP(3),
ADD COLUMN     "withingsUserId" TEXT;

-- CreateTable
CREATE TABLE "EnergyCalculation" (
    "id" TEXT NOT NULL,
    "patientId" TEXT NOT NULL,
    "measurementId" TEXT,
    "formula" TEXT NOT NULL,
    "activityFactor" DOUBLE PRECISION NOT NULL DEFAULT 1.55,
    "injuryFactor" DOUBLE PRECISION NOT NULL DEFAULT 1.0,
    "goalDeltaKcal" INTEGER NOT NULL DEFAULT 0,
    "bmrKcal" DOUBLE PRECISION NOT NULL,
    "tdeeKcal" DOUBLE PRECISION NOT NULL,
    "targetKcal" DOUBLE PRECISION NOT NULL,
    "proteinG" DOUBLE PRECISION NOT NULL,
    "carbsG" DOUBLE PRECISION NOT NULL,
    "fatG" DOUBLE PRECISION NOT NULL,
    "fiberG" DOUBLE PRECISION NOT NULL DEFAULT 25,
    "waterMl" INTEGER NOT NULL DEFAULT 2000,
    "notes" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "EnergyCalculation_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SubstitutionGroup" (
    "id" TEXT NOT NULL,
    "slug" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "primaryMacro" TEXT NOT NULL DEFAULT 'kcal',
    "sortOrder" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "SubstitutionGroup_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Food" (
    "id" TEXT NOT NULL,
    "source" "FoodSource" NOT NULL,
    "externalId" TEXT,
    "barcode" TEXT,
    "name" TEXT NOT NULL,
    "searchName" TEXT NOT NULL,
    "brand" TEXT,
    "category" TEXT NOT NULL,
    "substitutionGroupId" TEXT,
    "canonicalId" TEXT,
    "priority" INTEGER NOT NULL DEFAULT 50,
    "energyKcal" DOUBLE PRECISION NOT NULL,
    "proteinG" DOUBLE PRECISION NOT NULL,
    "carbsG" DOUBLE PRECISION NOT NULL,
    "fatG" DOUBLE PRECISION NOT NULL,
    "fiberG" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "sodiumMg" DOUBLE PRECISION,
    "saturatedFatG" DOUBLE PRECISION,
    "sugarG" DOUBLE PRECISION,
    "micronutrients" JSONB,
    "verified" BOOLEAN NOT NULL DEFAULT true,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "createdById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Food_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "HouseholdMeasure" (
    "id" TEXT NOT NULL,
    "foodId" TEXT NOT NULL,
    "label" TEXT NOT NULL,
    "grams" DOUBLE PRECISION NOT NULL,
    "isDefault" BOOLEAN NOT NULL DEFAULT false,
    "source" TEXT NOT NULL DEFAULT 'IBGE',

    CONSTRAINT "HouseholdMeasure_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "FoodAlias" (
    "id" TEXT NOT NULL,
    "foodId" TEXT NOT NULL,
    "term" TEXT NOT NULL,

    CONSTRAINT "FoodAlias_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Meal" (
    "id" TEXT NOT NULL,
    "mealPlanId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "time" TEXT,
    "notes" TEXT,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "Meal_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "MealItem" (
    "id" TEXT NOT NULL,
    "mealId" TEXT NOT NULL,
    "foodId" TEXT NOT NULL,
    "measureId" TEXT,
    "quantity" DOUBLE PRECISION NOT NULL DEFAULT 1,
    "grams" DOUBLE PRECISION NOT NULL,
    "notes" TEXT,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "MealItem_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "MealItemSubstitution" (
    "id" TEXT NOT NULL,
    "mealItemId" TEXT NOT NULL,
    "foodId" TEXT NOT NULL,
    "measureId" TEXT,
    "quantity" DOUBLE PRECISION NOT NULL,
    "grams" DOUBLE PRECISION NOT NULL,

    CONSTRAINT "MealItemSubstitution_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "FoodLogEntry" (
    "id" TEXT NOT NULL,
    "patientId" TEXT NOT NULL,
    "loggedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "mealName" TEXT NOT NULL,
    "foodId" TEXT,
    "measureId" TEXT,
    "customLabel" TEXT,
    "quantity" DOUBLE PRECISION NOT NULL DEFAULT 1,
    "grams" DOUBLE PRECISION NOT NULL DEFAULT 100,
    "energyKcal" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "proteinG" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "carbsG" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "fatG" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "fiberG" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "photoPath" TEXT,
    "source" "FoodLogSource" NOT NULL DEFAULT 'SEARCH',
    "confirmed" BOOLEAN NOT NULL DEFAULT true,
    "notes" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "FoodLogEntry_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "HydrationLog" (
    "id" TEXT NOT NULL,
    "patientId" TEXT NOT NULL,
    "loggedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "amountMl" INTEGER NOT NULL,

    CONSTRAINT "HydrationLog_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "DirectThread" (
    "id" TEXT NOT NULL,
    "patientId" TEXT NOT NULL,
    "mode" "ThreadMode" NOT NULL DEFAULT 'HUMAN',
    "lastMessageAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "unreadByAdmin" INTEGER NOT NULL DEFAULT 0,
    "unreadByPatient" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "DirectThread_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "DirectMessage" (
    "id" TEXT NOT NULL,
    "threadId" TEXT NOT NULL,
    "senderId" TEXT,
    "senderRole" TEXT NOT NULL,
    "type" "DirectMessageType" NOT NULL DEFAULT 'TEXT',
    "text" TEXT,
    "mediaPath" TEXT,
    "mediaDurationSec" INTEGER,
    "readAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "DirectMessage_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "FeedPost" (
    "id" TEXT NOT NULL,
    "authorId" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "bodyMd" TEXT NOT NULL,
    "kind" "FeedPostKind" NOT NULL DEFAULT 'TIP',
    "coverPath" TEXT,
    "videoUrl" TEXT,
    "pinned" BOOLEAN NOT NULL DEFAULT false,
    "published" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "FeedPost_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "FeedReaction" (
    "id" TEXT NOT NULL,
    "postId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "emoji" TEXT NOT NULL DEFAULT 'heart',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "FeedReaction_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "FeedBookmark" (
    "id" TEXT NOT NULL,
    "postId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "FeedBookmark_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "FeedComment" (
    "id" TEXT NOT NULL,
    "postId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "body" TEXT NOT NULL,
    "hidden" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "FeedComment_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Challenge" (
    "id" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "description" TEXT NOT NULL,
    "kind" "ChallengeKind" NOT NULL DEFAULT 'HYDRATION',
    "targetValue" DOUBLE PRECISION NOT NULL DEFAULT 7,
    "unit" TEXT NOT NULL DEFAULT 'dias',
    "startDate" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "endDate" TIMESTAMP(3) NOT NULL,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Challenge_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ChallengeParticipation" (
    "id" TEXT NOT NULL,
    "challengeId" TEXT NOT NULL,
    "patientId" TEXT NOT NULL,
    "progress" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "streakDays" INTEGER NOT NULL DEFAULT 0,
    "joinedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ChallengeParticipation_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CommunityPost" (
    "id" TEXT NOT NULL,
    "patientId" TEXT NOT NULL,
    "challengeId" TEXT,
    "body" TEXT NOT NULL,
    "photoPath" TEXT,
    "hidden" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "CommunityPost_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CommunityReaction" (
    "id" TEXT NOT NULL,
    "postId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "emoji" TEXT NOT NULL DEFAULT 'clap',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "CommunityReaction_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "WebhookEndpoint" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "url" TEXT NOT NULL,
    "secret" TEXT NOT NULL,
    "events" TEXT[],
    "active" BOOLEAN NOT NULL DEFAULT true,
    "lastStatus" INTEGER,
    "lastError" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "WebhookEndpoint_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "EnergyCalculation_patientId_createdAt_idx" ON "EnergyCalculation"("patientId", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "SubstitutionGroup_slug_key" ON "SubstitutionGroup"("slug");

-- CreateIndex
CREATE UNIQUE INDEX "Food_barcode_key" ON "Food"("barcode");

-- CreateIndex
CREATE INDEX "Food_searchName_idx" ON "Food"("searchName");

-- CreateIndex
CREATE INDEX "Food_category_idx" ON "Food"("category");

-- CreateIndex
CREATE INDEX "Food_priority_idx" ON "Food"("priority");

-- CreateIndex
CREATE INDEX "Food_substitutionGroupId_idx" ON "Food"("substitutionGroupId");

-- CreateIndex
CREATE UNIQUE INDEX "Food_source_externalId_key" ON "Food"("source", "externalId");

-- CreateIndex
CREATE INDEX "HouseholdMeasure_foodId_idx" ON "HouseholdMeasure"("foodId");

-- CreateIndex
CREATE INDEX "FoodAlias_term_idx" ON "FoodAlias"("term");

-- CreateIndex
CREATE INDEX "FoodAlias_foodId_idx" ON "FoodAlias"("foodId");

-- CreateIndex
CREATE INDEX "Meal_mealPlanId_sortOrder_idx" ON "Meal"("mealPlanId", "sortOrder");

-- CreateIndex
CREATE INDEX "MealItem_mealId_sortOrder_idx" ON "MealItem"("mealId", "sortOrder");

-- CreateIndex
CREATE INDEX "MealItemSubstitution_mealItemId_idx" ON "MealItemSubstitution"("mealItemId");

-- CreateIndex
CREATE INDEX "FoodLogEntry_patientId_loggedAt_idx" ON "FoodLogEntry"("patientId", "loggedAt");

-- CreateIndex
CREATE INDEX "FoodLogEntry_patientId_source_idx" ON "FoodLogEntry"("patientId", "source");

-- CreateIndex
CREATE INDEX "HydrationLog_patientId_loggedAt_idx" ON "HydrationLog"("patientId", "loggedAt");

-- CreateIndex
CREATE UNIQUE INDEX "DirectThread_patientId_key" ON "DirectThread"("patientId");

-- CreateIndex
CREATE INDEX "DirectThread_lastMessageAt_idx" ON "DirectThread"("lastMessageAt");

-- CreateIndex
CREATE INDEX "DirectMessage_threadId_createdAt_idx" ON "DirectMessage"("threadId", "createdAt");

-- CreateIndex
CREATE INDEX "FeedPost_published_pinned_createdAt_idx" ON "FeedPost"("published", "pinned", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "FeedReaction_postId_userId_key" ON "FeedReaction"("postId", "userId");

-- CreateIndex
CREATE UNIQUE INDEX "FeedBookmark_postId_userId_key" ON "FeedBookmark"("postId", "userId");

-- CreateIndex
CREATE INDEX "FeedComment_postId_createdAt_idx" ON "FeedComment"("postId", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "ChallengeParticipation_challengeId_patientId_key" ON "ChallengeParticipation"("challengeId", "patientId");

-- CreateIndex
CREATE INDEX "CommunityPost_hidden_createdAt_idx" ON "CommunityPost"("hidden", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "CommunityReaction_postId_userId_key" ON "CommunityReaction"("postId", "userId");

-- CreateIndex
CREATE INDEX "MealPlan_patientId_createdAt_idx" ON "MealPlan"("patientId", "createdAt");

-- CreateIndex
CREATE INDEX "MealPlan_isTemplate_idx" ON "MealPlan"("isTemplate");

-- CreateIndex
CREATE INDEX "Measurement_patientId_recordedAt_idx" ON "Measurement"("patientId", "recordedAt");

-- AddForeignKey
ALTER TABLE "EnergyCalculation" ADD CONSTRAINT "EnergyCalculation_patientId_fkey" FOREIGN KEY ("patientId") REFERENCES "user"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "EnergyCalculation" ADD CONSTRAINT "EnergyCalculation_measurementId_fkey" FOREIGN KEY ("measurementId") REFERENCES "Measurement"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Food" ADD CONSTRAINT "Food_substitutionGroupId_fkey" FOREIGN KEY ("substitutionGroupId") REFERENCES "SubstitutionGroup"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "HouseholdMeasure" ADD CONSTRAINT "HouseholdMeasure_foodId_fkey" FOREIGN KEY ("foodId") REFERENCES "Food"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FoodAlias" ADD CONSTRAINT "FoodAlias_foodId_fkey" FOREIGN KEY ("foodId") REFERENCES "Food"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MealPlan" ADD CONSTRAINT "MealPlan_calculationId_fkey" FOREIGN KEY ("calculationId") REFERENCES "EnergyCalculation"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Meal" ADD CONSTRAINT "Meal_mealPlanId_fkey" FOREIGN KEY ("mealPlanId") REFERENCES "MealPlan"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MealItem" ADD CONSTRAINT "MealItem_mealId_fkey" FOREIGN KEY ("mealId") REFERENCES "Meal"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MealItem" ADD CONSTRAINT "MealItem_foodId_fkey" FOREIGN KEY ("foodId") REFERENCES "Food"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MealItem" ADD CONSTRAINT "MealItem_measureId_fkey" FOREIGN KEY ("measureId") REFERENCES "HouseholdMeasure"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MealItemSubstitution" ADD CONSTRAINT "MealItemSubstitution_mealItemId_fkey" FOREIGN KEY ("mealItemId") REFERENCES "MealItem"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MealItemSubstitution" ADD CONSTRAINT "MealItemSubstitution_foodId_fkey" FOREIGN KEY ("foodId") REFERENCES "Food"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MealItemSubstitution" ADD CONSTRAINT "MealItemSubstitution_measureId_fkey" FOREIGN KEY ("measureId") REFERENCES "HouseholdMeasure"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FoodLogEntry" ADD CONSTRAINT "FoodLogEntry_patientId_fkey" FOREIGN KEY ("patientId") REFERENCES "user"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FoodLogEntry" ADD CONSTRAINT "FoodLogEntry_foodId_fkey" FOREIGN KEY ("foodId") REFERENCES "Food"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FoodLogEntry" ADD CONSTRAINT "FoodLogEntry_measureId_fkey" FOREIGN KEY ("measureId") REFERENCES "HouseholdMeasure"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "HydrationLog" ADD CONSTRAINT "HydrationLog_patientId_fkey" FOREIGN KEY ("patientId") REFERENCES "user"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DirectThread" ADD CONSTRAINT "DirectThread_patientId_fkey" FOREIGN KEY ("patientId") REFERENCES "user"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DirectMessage" ADD CONSTRAINT "DirectMessage_threadId_fkey" FOREIGN KEY ("threadId") REFERENCES "DirectThread"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DirectMessage" ADD CONSTRAINT "DirectMessage_senderId_fkey" FOREIGN KEY ("senderId") REFERENCES "user"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FeedPost" ADD CONSTRAINT "FeedPost_authorId_fkey" FOREIGN KEY ("authorId") REFERENCES "user"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FeedReaction" ADD CONSTRAINT "FeedReaction_postId_fkey" FOREIGN KEY ("postId") REFERENCES "FeedPost"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FeedReaction" ADD CONSTRAINT "FeedReaction_userId_fkey" FOREIGN KEY ("userId") REFERENCES "user"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FeedBookmark" ADD CONSTRAINT "FeedBookmark_postId_fkey" FOREIGN KEY ("postId") REFERENCES "FeedPost"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FeedBookmark" ADD CONSTRAINT "FeedBookmark_userId_fkey" FOREIGN KEY ("userId") REFERENCES "user"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FeedComment" ADD CONSTRAINT "FeedComment_postId_fkey" FOREIGN KEY ("postId") REFERENCES "FeedPost"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FeedComment" ADD CONSTRAINT "FeedComment_userId_fkey" FOREIGN KEY ("userId") REFERENCES "user"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ChallengeParticipation" ADD CONSTRAINT "ChallengeParticipation_challengeId_fkey" FOREIGN KEY ("challengeId") REFERENCES "Challenge"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ChallengeParticipation" ADD CONSTRAINT "ChallengeParticipation_patientId_fkey" FOREIGN KEY ("patientId") REFERENCES "user"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CommunityPost" ADD CONSTRAINT "CommunityPost_patientId_fkey" FOREIGN KEY ("patientId") REFERENCES "user"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CommunityPost" ADD CONSTRAINT "CommunityPost_challengeId_fkey" FOREIGN KEY ("challengeId") REFERENCES "Challenge"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CommunityReaction" ADD CONSTRAINT "CommunityReaction_postId_fkey" FOREIGN KEY ("postId") REFERENCES "CommunityPost"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CommunityReaction" ADD CONSTRAINT "CommunityReaction_userId_fkey" FOREIGN KEY ("userId") REFERENCES "user"("id") ON DELETE CASCADE ON UPDATE CASCADE;


CREATE INDEX IF NOT EXISTS "Food_searchName_trgm_idx" ON "Food" USING GIN ("searchName" gin_trgm_ops);
CREATE INDEX IF NOT EXISTS "FoodAlias_term_trgm_idx" ON "FoodAlias" USING GIN ("term" gin_trgm_ops);
