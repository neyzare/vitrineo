-- CreateEnum
CREATE TYPE "SiteFont" AS ENUM ('MODERN', 'ELEGANT', 'ROUNDED');

-- CreateEnum
CREATE TYPE "AiGenerationStatus" AS ENUM ('QUEUED', 'RUNNING', 'SUCCEEDED', 'FAILED');

-- AlterTable
ALTER TABLE "Site" ADD COLUMN     "font" "SiteFont" NOT NULL DEFAULT 'MODERN',
ADD COLUMN     "onboarding" JSONB;

-- AlterTable
ALTER TABLE "SiteContent" ADD COLUMN     "font" "SiteFont" NOT NULL DEFAULT 'MODERN';

-- CreateTable
CREATE TABLE "AiGeneration" (
    "id" UUID NOT NULL,
    "siteId" UUID NOT NULL,
    "status" "AiGenerationStatus" NOT NULL DEFAULT 'QUEUED',
    "input" JSONB NOT NULL,
    "output" JSONB,
    "model" TEXT,
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "inputTokens" INTEGER NOT NULL DEFAULT 0,
    "outputTokens" INTEGER NOT NULL DEFAULT 0,
    "costMicroUsd" INTEGER NOT NULL DEFAULT 0,
    "error" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "startedAt" TIMESTAMP(3),
    "finishedAt" TIMESTAMP(3),

    CONSTRAINT "AiGeneration_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "AiGeneration_siteId_createdAt_idx" ON "AiGeneration"("siteId", "createdAt");

-- CreateIndex
CREATE INDEX "AiGeneration_createdAt_idx" ON "AiGeneration"("createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "AiGeneration_id_siteId_key" ON "AiGeneration"("id", "siteId");

-- AddForeignKey
ALTER TABLE "AiGeneration" ADD CONSTRAINT "AiGeneration_siteId_fkey" FOREIGN KEY ("siteId") REFERENCES "Site"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Une seule génération en cours par site : un double clic ou un rejeu ne lance pas deux
-- appels payants à l'IA.
CREATE UNIQUE INDEX "AiGeneration_one_active_per_site" ON "AiGeneration"("siteId") WHERE "status" IN ('QUEUED', 'RUNNING');
