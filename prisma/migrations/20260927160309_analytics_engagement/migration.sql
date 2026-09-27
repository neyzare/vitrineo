-- Statistiques sans cookies (étape 08) : temps passé sur les pages, index d'agrégation.

-- AlterEnum
ALTER TYPE "AnalyticsEventType" ADD VALUE 'ENGAGEMENT';

-- AlterTable
ALTER TABLE "AnalyticsEvent" ADD COLUMN     "engagedSeconds" INTEGER;

-- AlterTable
ALTER TABLE "DailyStat" ADD COLUMN     "engagedSeconds" INTEGER NOT NULL DEFAULT 0;

-- CreateIndex
CREATE INDEX "AnalyticsEvent_createdAt_idx" ON "AnalyticsEvent" USING BRIN ("createdAt");

-- CreateIndex
CREATE INDEX "Lead_receivedAt_idx" ON "Lead"("receivedAt");

-- Contrainte de plausibilité (ajout manuel) : au plus 30 minutes par envoi.
ALTER TABLE "AnalyticsEvent"
  ADD CONSTRAINT "AnalyticsEvent_engagedSeconds_range" CHECK ("engagedSeconds" IS NULL OR "engagedSeconds" BETWEEN 1 AND 1800);
