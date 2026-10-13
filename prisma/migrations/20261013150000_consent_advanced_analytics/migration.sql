-- Mesure avancée avec consentement (bandeau des sites et de la landing).
ALTER TYPE "AnalyticsEventType" ADD VALUE 'FORM_START';
ALTER TYPE "AnalyticsEventType" ADD VALUE 'CONSENT_ACCEPT';
ALTER TYPE "AnalyticsEventType" ADD VALUE 'CONSENT_REFUSE';

-- Table partitionnée : les colonnes sont ajoutées à toutes les partitions.
ALTER TABLE "AnalyticsEvent"
  ADD COLUMN "visitorId" TEXT,
  ADD COLUMN "sessionId" TEXT,
  ADD COLUMN "isNewVisitor" BOOLEAN,
  ADD COLUMN "utmSource" TEXT,
  ADD COLUMN "utmMedium" TEXT,
  ADD COLUMN "utmCampaign" TEXT;

ALTER TABLE "DailyStat"
  ADD COLUMN "trackedVisits" INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN "bouncedVisits" INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN "formStarts" INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN "consentAccepted" INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN "consentRefused" INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN "visitsByCampaign" JSONB NOT NULL DEFAULT '{}',
  ADD COLUMN "exitsByPath" JSONB NOT NULL DEFAULT '{}';

ALTER TABLE "Lead"
  ADD COLUMN "campaign" TEXT,
  ADD COLUMN "visitCount" INTEGER,
  ADD COLUMN "firstVisitAt" TIMESTAMP(3);
