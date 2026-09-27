-- CreateSchema
CREATE SCHEMA IF NOT EXISTS "public";

-- CreateEnum
CREATE TYPE "SiteStatus" AS ENUM ('ONBOARDING', 'ACTIVE', 'SUSPENDED', 'CLOSED');

-- CreateEnum
CREATE TYPE "SiteStyle" AS ENUM ('MODERN', 'CLASSIC', 'WARM');

-- CreateEnum
CREATE TYPE "SiteMemberRole" AS ENUM ('OWNER', 'EDITOR');

-- CreateEnum
CREATE TYPE "SiteContentStatus" AS ENUM ('DRAFT', 'PUBLISHED', 'ARCHIVED');

-- CreateEnum
CREATE TYPE "DomainType" AS ENUM ('SUBDOMAIN', 'CUSTOM');

-- CreateEnum
CREATE TYPE "DomainStatus" AS ENUM ('PENDING_VERIFICATION', 'VERIFIED', 'ACTIVE', 'FAILED', 'EXPIRED');

-- CreateEnum
CREATE TYPE "LeadStatus" AS ENUM ('NEW', 'TO_CALL', 'QUOTE_SENT', 'WON', 'LOST');

-- CreateEnum
CREATE TYPE "LeadChannel" AS ENUM ('QUOTE_FORM', 'CONTACT_FORM', 'PHONE_CALL', 'MISSED_CALL', 'MANUAL');

-- CreateEnum
CREATE TYPE "TrafficSource" AS ENUM ('GOOGLE_SEARCH', 'GOOGLE_MAPS', 'DIRECT', 'SOCIAL', 'OTHER');

-- CreateEnum
CREATE TYPE "CustomerType" AS ENUM ('INDIVIDUAL', 'BUSINESS');

-- CreateEnum
CREATE TYPE "LeadEventType" AS ENUM ('LEAD_RECEIVED', 'CALL_OUTBOUND', 'CALL_INBOUND', 'EMAIL_SENT', 'SMS_SENT', 'QUOTE_SENT', 'QUOTE_VIEWED', 'STATUS_CHANGED', 'NOTE');

-- CreateEnum
CREATE TYPE "AnalyticsEventType" AS ENUM ('PAGE_VIEW', 'CALL_CLICK', 'EMAIL_CLICK', 'FORM_SUBMIT');

-- CreateEnum
CREATE TYPE "DeviceType" AS ENUM ('MOBILE', 'DESKTOP', 'TABLET');

-- CreateEnum
CREATE TYPE "Plan" AS ENUM ('essentiel', 'pro', 'premium');

-- CreateEnum
CREATE TYPE "BillingInterval" AS ENUM ('MONTH', 'YEAR');

-- CreateEnum
CREATE TYPE "SubscriptionStatus" AS ENUM ('TRIALING', 'ACTIVE', 'PAST_DUE', 'PAUSED', 'CANCELED', 'INCOMPLETE');

-- CreateEnum
CREATE TYPE "InvoiceStatus" AS ENUM ('DRAFT', 'OPEN', 'PAID', 'VOID', 'UNCOLLECTIBLE');

-- CreateEnum
CREATE TYPE "AdviceStatus" AS ENUM ('TODO', 'APPLIED', 'IGNORED');

-- CreateEnum
CREATE TYPE "AdviceImpact" AS ENUM ('LOW', 'MEDIUM', 'HIGH');

-- CreateEnum
CREATE TYPE "IntegrationProvider" AS ENUM ('GOOGLE_SEARCH_CONSOLE', 'GOOGLE_BUSINESS_PROFILE');

-- CreateEnum
CREATE TYPE "IntegrationStatus" AS ENUM ('CONNECTED', 'ERROR', 'REVOKED');

-- CreateTable
CREATE TABLE "User" (
    "id" UUID NOT NULL,
    "email" TEXT NOT NULL,
    "passwordHash" TEXT,
    "firstName" TEXT NOT NULL,
    "lastName" TEXT NOT NULL,
    "phone" TEXT,
    "emailVerifiedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "User_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Session" (
    "id" UUID NOT NULL,
    "userId" UUID NOT NULL,
    "tokenHash" TEXT NOT NULL,
    "userAgent" TEXT,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "revokedAt" TIMESTAMP(3),
    "lastUsedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Session_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Site" (
    "id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "slug" TEXT NOT NULL,
    "trade" TEXT NOT NULL,
    "style" "SiteStyle" NOT NULL DEFAULT 'MODERN',
    "primaryColor" TEXT NOT NULL DEFAULT '#0e7c66',
    "status" "SiteStatus" NOT NULL DEFAULT 'ONBOARDING',
    "leadRetentionMonths" INTEGER NOT NULL DEFAULT 36,
    "onboardingStep" INTEGER NOT NULL DEFAULT 1,
    "publishedContentId" UUID,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Site_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SiteMember" (
    "siteId" UUID NOT NULL,
    "userId" UUID NOT NULL,
    "role" "SiteMemberRole" NOT NULL DEFAULT 'OWNER',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "SiteMember_pkey" PRIMARY KEY ("siteId","userId")
);

-- CreateTable
CREATE TABLE "SiteContent" (
    "id" UUID NOT NULL,
    "siteId" UUID NOT NULL,
    "version" INTEGER NOT NULL,
    "status" "SiteContentStatus" NOT NULL DEFAULT 'DRAFT',
    "schemaVersion" INTEGER NOT NULL,
    "data" JSONB NOT NULL,
    "publishedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "SiteContent_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Domain" (
    "id" UUID NOT NULL,
    "siteId" UUID NOT NULL,
    "hostname" TEXT NOT NULL,
    "type" "DomainType" NOT NULL,
    "status" "DomainStatus" NOT NULL DEFAULT 'PENDING_VERIFICATION',
    "isPrimary" BOOLEAN NOT NULL DEFAULT false,
    "managedByVitrio" BOOLEAN NOT NULL DEFAULT false,
    "verificationToken" TEXT,
    "verifiedAt" TIMESTAMP(3),
    "lastCheckedAt" TIMESTAMP(3),
    "registeredAt" TIMESTAMP(3),
    "expiresAt" TIMESTAMP(3),
    "autoRenew" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Domain_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Lead" (
    "id" UUID NOT NULL,
    "siteId" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "customerType" "CustomerType" NOT NULL DEFAULT 'INDIVIDUAL',
    "email" TEXT,
    "phone" TEXT,
    "city" TEXT,
    "postalCode" TEXT,
    "subject" TEXT NOT NULL,
    "message" TEXT,
    "isUrgent" BOOLEAN NOT NULL DEFAULT false,
    "channel" "LeadChannel" NOT NULL,
    "trafficSource" "TrafficSource",
    "searchQuery" TEXT,
    "landingPath" TEXT,
    "pagesViewed" TEXT[],
    "status" "LeadStatus" NOT NULL DEFAULT 'NEW',
    "amountCents" INTEGER,
    "nextFollowUpAt" TIMESTAMP(3),
    "lostReason" TEXT,
    "note" TEXT,
    "receivedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "firstContactAt" TIMESTAMP(3),
    "statusChangedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "lastActivityAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Lead_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "LeadEvent" (
    "id" UUID NOT NULL,
    "siteId" UUID NOT NULL,
    "leadId" UUID NOT NULL,
    "type" "LeadEventType" NOT NULL,
    "data" JSONB,
    "authorId" UUID,
    "occurredAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "LeadEvent_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AnalyticsEvent" (
    "id" UUID NOT NULL,
    "siteId" UUID NOT NULL,
    "type" "AnalyticsEventType" NOT NULL,
    "path" TEXT NOT NULL,
    "trafficSource" "TrafficSource" NOT NULL,
    "device" "DeviceType" NOT NULL,
    "isEntry" BOOLEAN NOT NULL DEFAULT false,
    "city" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AnalyticsEvent_pkey" PRIMARY KEY ("id","createdAt")
) PARTITION BY RANGE ("createdAt"); -- Ajout manuel : partitionnement mensuel (voir fin du fichier).

-- CreateTable
CREATE TABLE "DailyStat" (
    "siteId" UUID NOT NULL,
    "date" DATE NOT NULL,
    "visits" INTEGER NOT NULL DEFAULT 0,
    "pageViews" INTEGER NOT NULL DEFAULT 0,
    "callClicks" INTEGER NOT NULL DEFAULT 0,
    "emailClicks" INTEGER NOT NULL DEFAULT 0,
    "formSubmits" INTEGER NOT NULL DEFAULT 0,
    "leads" INTEGER NOT NULL DEFAULT 0,
    "mobileVisits" INTEGER NOT NULL DEFAULT 0,
    "desktopVisits" INTEGER NOT NULL DEFAULT 0,
    "tabletVisits" INTEGER NOT NULL DEFAULT 0,
    "visitsBySource" JSONB NOT NULL DEFAULT '{}',
    "pageViewsByPath" JSONB NOT NULL DEFAULT '{}',
    "visitsByCity" JSONB NOT NULL DEFAULT '{}',
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "DailyStat_pkey" PRIMARY KEY ("siteId","date")
);

-- CreateTable
CREATE TABLE "SearchQueryStat" (
    "siteId" UUID NOT NULL,
    "date" DATE NOT NULL,
    "query" TEXT NOT NULL,
    "impressions" INTEGER NOT NULL,
    "clicks" INTEGER NOT NULL,
    "position" DOUBLE PRECISION NOT NULL,

    CONSTRAINT "SearchQueryStat_pkey" PRIMARY KEY ("siteId","date","query")
);

-- CreateTable
CREATE TABLE "Subscription" (
    "id" UUID NOT NULL,
    "siteId" UUID NOT NULL,
    "plan" "Plan" NOT NULL,
    "interval" "BillingInterval" NOT NULL DEFAULT 'MONTH',
    "status" "SubscriptionStatus" NOT NULL,
    "stripeCustomerId" TEXT NOT NULL,
    "stripeSubscriptionId" TEXT,
    "currentPeriodStart" TIMESTAMP(3),
    "currentPeriodEnd" TIMESTAMP(3),
    "cancelAtPeriodEnd" BOOLEAN NOT NULL DEFAULT false,
    "canceledAt" TIMESTAMP(3),
    "cardBrand" TEXT,
    "cardLast4" TEXT,
    "cardExpMonth" INTEGER,
    "cardExpYear" INTEGER,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Subscription_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Invoice" (
    "id" UUID NOT NULL,
    "siteId" UUID NOT NULL,
    "subscriptionId" UUID,
    "stripeInvoiceId" TEXT NOT NULL,
    "number" TEXT,
    "status" "InvoiceStatus" NOT NULL,
    "currency" TEXT NOT NULL DEFAULT 'eur',
    "amountExclTaxCents" INTEGER NOT NULL,
    "taxCents" INTEGER NOT NULL,
    "amountInclTaxCents" INTEGER NOT NULL,
    "issuedAt" TIMESTAMP(3) NOT NULL,
    "paidAt" TIMESTAMP(3),
    "pdfUrl" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Invoice_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Advice" (
    "id" UUID NOT NULL,
    "siteId" UUID NOT NULL,
    "reportId" UUID,
    "key" TEXT,
    "title" TEXT NOT NULL,
    "body" TEXT NOT NULL,
    "expectedEffect" TEXT NOT NULL,
    "impact" "AdviceImpact" NOT NULL DEFAULT 'MEDIUM',
    "status" "AdviceStatus" NOT NULL DEFAULT 'TODO',
    "action" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "resolvedAt" TIMESTAMP(3),

    CONSTRAINT "Advice_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "MonthlyReport" (
    "id" UUID NOT NULL,
    "siteId" UUID NOT NULL,
    "month" DATE NOT NULL,
    "headline" TEXT NOT NULL,
    "summary" TEXT NOT NULL,
    "metrics" JSONB NOT NULL,
    "sentAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "MonthlyReport_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "NotificationSettings" (
    "siteId" UUID NOT NULL,
    "emailOnLead" BOOLEAN NOT NULL DEFAULT true,
    "smsOnUrgentLead" BOOLEAN NOT NULL DEFAULT false,
    "pushOnLead" BOOLEAN NOT NULL DEFAULT true,
    "smsPhone" TEXT,
    "followUpReminder" BOOLEAN NOT NULL DEFAULT true,
    "followUpDelayMinutes" INTEGER NOT NULL DEFAULT 120,
    "weeklyDigest" BOOLEAN NOT NULL DEFAULT true,
    "monthlyReport" BOOLEAN NOT NULL DEFAULT true,
    "adHocAdvice" BOOLEAN NOT NULL DEFAULT true,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "NotificationSettings_pkey" PRIMARY KEY ("siteId")
);

-- CreateTable
CREATE TABLE "Integration" (
    "id" UUID NOT NULL,
    "siteId" UUID NOT NULL,
    "provider" "IntegrationProvider" NOT NULL,
    "status" "IntegrationStatus" NOT NULL DEFAULT 'CONNECTED',
    "accountEmail" TEXT,
    "externalId" TEXT,
    "scopes" TEXT[],
    "accessTokenEncrypted" BYTEA,
    "refreshTokenEncrypted" BYTEA,
    "encryptionKeyVersion" INTEGER NOT NULL DEFAULT 1,
    "tokenExpiresAt" TIMESTAMP(3),
    "lastSyncedAt" TIMESTAMP(3),
    "lastError" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Integration_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "User_email_key" ON "User"("email");

-- CreateIndex
CREATE UNIQUE INDEX "Session_tokenHash_key" ON "Session"("tokenHash");

-- CreateIndex
CREATE INDEX "Session_userId_idx" ON "Session"("userId");

-- CreateIndex
CREATE UNIQUE INDEX "Site_slug_key" ON "Site"("slug");

-- CreateIndex
CREATE UNIQUE INDEX "Site_publishedContentId_id_key" ON "Site"("publishedContentId", "id");

-- CreateIndex
CREATE INDEX "SiteMember_userId_idx" ON "SiteMember"("userId");

-- CreateIndex
CREATE INDEX "SiteContent_siteId_status_idx" ON "SiteContent"("siteId", "status");

-- CreateIndex
CREATE UNIQUE INDEX "SiteContent_id_siteId_key" ON "SiteContent"("id", "siteId");

-- CreateIndex
CREATE UNIQUE INDEX "SiteContent_siteId_version_key" ON "SiteContent"("siteId", "version");

-- CreateIndex
CREATE UNIQUE INDEX "Domain_hostname_key" ON "Domain"("hostname");

-- CreateIndex
CREATE INDEX "Domain_siteId_idx" ON "Domain"("siteId");

-- CreateIndex
CREATE INDEX "Domain_status_expiresAt_idx" ON "Domain"("status", "expiresAt");

-- CreateIndex
CREATE UNIQUE INDEX "Domain_id_siteId_key" ON "Domain"("id", "siteId");

-- CreateIndex
CREATE INDEX "Lead_siteId_status_receivedAt_idx" ON "Lead"("siteId", "status", "receivedAt");

-- CreateIndex
CREATE INDEX "Lead_siteId_receivedAt_idx" ON "Lead"("siteId", "receivedAt");

-- CreateIndex
CREATE INDEX "Lead_siteId_nextFollowUpAt_idx" ON "Lead"("siteId", "nextFollowUpAt");

-- CreateIndex
CREATE INDEX "Lead_siteId_lastActivityAt_idx" ON "Lead"("siteId", "lastActivityAt");

-- CreateIndex
CREATE UNIQUE INDEX "Lead_id_siteId_key" ON "Lead"("id", "siteId");

-- CreateIndex
CREATE INDEX "LeadEvent_siteId_leadId_occurredAt_idx" ON "LeadEvent"("siteId", "leadId", "occurredAt");

-- CreateIndex
CREATE INDEX "AnalyticsEvent_siteId_createdAt_idx" ON "AnalyticsEvent"("siteId", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "Subscription_siteId_key" ON "Subscription"("siteId");

-- CreateIndex
CREATE UNIQUE INDEX "Subscription_stripeSubscriptionId_key" ON "Subscription"("stripeSubscriptionId");

-- CreateIndex
CREATE INDEX "Subscription_stripeCustomerId_idx" ON "Subscription"("stripeCustomerId");

-- CreateIndex
CREATE UNIQUE INDEX "Subscription_id_siteId_key" ON "Subscription"("id", "siteId");

-- CreateIndex
CREATE UNIQUE INDEX "Invoice_stripeInvoiceId_key" ON "Invoice"("stripeInvoiceId");

-- CreateIndex
CREATE INDEX "Invoice_siteId_issuedAt_idx" ON "Invoice"("siteId", "issuedAt");

-- CreateIndex
CREATE UNIQUE INDEX "Invoice_id_siteId_key" ON "Invoice"("id", "siteId");

-- CreateIndex
CREATE INDEX "Advice_siteId_status_createdAt_idx" ON "Advice"("siteId", "status", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "Advice_id_siteId_key" ON "Advice"("id", "siteId");

-- CreateIndex
CREATE UNIQUE INDEX "Advice_siteId_key_key" ON "Advice"("siteId", "key");

-- CreateIndex
CREATE UNIQUE INDEX "MonthlyReport_id_siteId_key" ON "MonthlyReport"("id", "siteId");

-- CreateIndex
CREATE UNIQUE INDEX "MonthlyReport_siteId_month_key" ON "MonthlyReport"("siteId", "month");

-- CreateIndex
CREATE UNIQUE INDEX "Integration_id_siteId_key" ON "Integration"("id", "siteId");

-- CreateIndex
CREATE UNIQUE INDEX "Integration_siteId_provider_key" ON "Integration"("siteId", "provider");

-- AddForeignKey
ALTER TABLE "Session" ADD CONSTRAINT "Session_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Site" ADD CONSTRAINT "Site_publishedContentId_id_fkey" FOREIGN KEY ("publishedContentId", "id") REFERENCES "SiteContent"("id", "siteId") ON DELETE NO ACTION ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SiteMember" ADD CONSTRAINT "SiteMember_siteId_fkey" FOREIGN KEY ("siteId") REFERENCES "Site"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SiteMember" ADD CONSTRAINT "SiteMember_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SiteContent" ADD CONSTRAINT "SiteContent_siteId_fkey" FOREIGN KEY ("siteId") REFERENCES "Site"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Domain" ADD CONSTRAINT "Domain_siteId_fkey" FOREIGN KEY ("siteId") REFERENCES "Site"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Lead" ADD CONSTRAINT "Lead_siteId_fkey" FOREIGN KEY ("siteId") REFERENCES "Site"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "LeadEvent" ADD CONSTRAINT "LeadEvent_siteId_fkey" FOREIGN KEY ("siteId") REFERENCES "Site"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "LeadEvent" ADD CONSTRAINT "LeadEvent_leadId_siteId_fkey" FOREIGN KEY ("leadId", "siteId") REFERENCES "Lead"("id", "siteId") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "LeadEvent" ADD CONSTRAINT "LeadEvent_authorId_fkey" FOREIGN KEY ("authorId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AnalyticsEvent" ADD CONSTRAINT "AnalyticsEvent_siteId_fkey" FOREIGN KEY ("siteId") REFERENCES "Site"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DailyStat" ADD CONSTRAINT "DailyStat_siteId_fkey" FOREIGN KEY ("siteId") REFERENCES "Site"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SearchQueryStat" ADD CONSTRAINT "SearchQueryStat_siteId_fkey" FOREIGN KEY ("siteId") REFERENCES "Site"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Subscription" ADD CONSTRAINT "Subscription_siteId_fkey" FOREIGN KEY ("siteId") REFERENCES "Site"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Invoice" ADD CONSTRAINT "Invoice_siteId_fkey" FOREIGN KEY ("siteId") REFERENCES "Site"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Invoice" ADD CONSTRAINT "Invoice_subscriptionId_siteId_fkey" FOREIGN KEY ("subscriptionId", "siteId") REFERENCES "Subscription"("id", "siteId") ON DELETE NO ACTION ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Advice" ADD CONSTRAINT "Advice_siteId_fkey" FOREIGN KEY ("siteId") REFERENCES "Site"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Advice" ADD CONSTRAINT "Advice_reportId_siteId_fkey" FOREIGN KEY ("reportId", "siteId") REFERENCES "MonthlyReport"("id", "siteId") ON DELETE NO ACTION ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MonthlyReport" ADD CONSTRAINT "MonthlyReport_siteId_fkey" FOREIGN KEY ("siteId") REFERENCES "Site"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "NotificationSettings" ADD CONSTRAINT "NotificationSettings_siteId_fkey" FOREIGN KEY ("siteId") REFERENCES "Site"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Integration" ADD CONSTRAINT "Integration_siteId_fkey" FOREIGN KEY ("siteId") REFERENCES "Site"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- ---------------------------------------------------------------------------
-- Partitionnement mensuel de "AnalyticsEvent" (ajout manuel, non généré par Prisma).
-- Explications : docs/architecture/donnees.md, section « Partitionnement ».
--
-- Les partitions vivent dans le schéma "analytics_partitions", que Prisma n'introspecte
-- pas : elles n'apparaissent donc jamais comme une dérive du schéma.
-- ---------------------------------------------------------------------------

CREATE SCHEMA IF NOT EXISTS analytics_partitions;

-- Crée les partitions manquantes du mois précédent jusqu'à `months_ahead` mois à venir.
-- Idempotente et sûre si plusieurs workers l'appellent en même temps (verrou consultatif
-- + IF NOT EXISTS). Appelée ici, puis chaque jour par un job du worker (étape 08).
CREATE OR REPLACE FUNCTION analytics_partitions.ensure_analytics_event_partitions(months_ahead integer DEFAULT 3)
RETURNS void
LANGUAGE plpgsql
AS $$
DECLARE
  current_month date := date_trunc('month', now())::date;
  month_start date;
BEGIN
  PERFORM pg_advisory_xact_lock(hashtext('analytics_partitions.AnalyticsEvent'));
  FOR i IN -1..months_ahead LOOP
    month_start := (current_month + make_interval(months => i))::date;
    EXECUTE format(
      'CREATE TABLE IF NOT EXISTS analytics_partitions.%I PARTITION OF public."AnalyticsEvent" FOR VALUES FROM (%L) TO (%L)',
      'AnalyticsEvent_' || to_char(month_start, 'YYYY_MM'),
      month_start,
      (month_start + interval '1 month')::date
    );
  END LOOP;
END;
$$;

-- Liste les partitions entièrement antérieures à `keep_months` mois (événements bruts déjà
-- résumés dans "DailyStat"). Ne supprime rien : le job du worker (étape 08) détache chaque
-- partition avec `ALTER TABLE "AnalyticsEvent" DETACH PARTITION ... CONCURRENTLY` (hors
-- transaction, sans bloquer l'ingestion), puis la supprime.
CREATE OR REPLACE FUNCTION analytics_partitions.expired_analytics_event_partitions(keep_months integer DEFAULT 13)
RETURNS SETOF text
LANGUAGE plpgsql
STABLE
AS $$
DECLARE
  cutoff date;
BEGIN
  IF keep_months IS NULL OR keep_months < 2 THEN
    RAISE EXCEPTION 'keep_months doit valoir au moins 2 (reçu : %)', keep_months;
  END IF;
  cutoff := (date_trunc('month', now()) - make_interval(months => keep_months))::date;
  RETURN QUERY
    SELECT format('analytics_partitions.%I', c.relname)
    FROM pg_inherits i
    JOIN pg_class c ON c.oid = i.inhrelid
    JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE i.inhparent = 'public."AnalyticsEvent"'::regclass
      AND n.nspname = 'analytics_partitions'
      AND c.relname ~ '^AnalyticsEvent_[0-9]{4}_[0-9]{2}$'
      AND to_date(substring(c.relname from '[0-9]{4}_[0-9]{2}$'), 'YYYY_MM') < cutoff
    ORDER BY c.relname;
END;
$$;

SELECT analytics_partitions.ensure_analytics_event_partitions(3);
