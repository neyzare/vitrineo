-- CreateEnum
CREATE TYPE "SuspensionReason" AS ENUM ('UNPAID', 'CANCELED');

-- AlterEnum (PostgreSQL 12+ : plusieurs valeurs dans une même migration)
ALTER TYPE "SubscriptionStatus" ADD VALUE 'UNPAID';
ALTER TYPE "SubscriptionStatus" ADD VALUE 'INCOMPLETE_EXPIRED';

-- AlterTable : le client Stripe est porté par le site (source du rattachement des webhooks)
ALTER TABLE "Site" ADD COLUMN     "stripeCustomerId" TEXT,
ADD COLUMN     "suspendedReason" "SuspensionReason";

-- Données existantes : le client de l'abonnement passe sur le site avant la suppression.
UPDATE "Site" AS s
SET "stripeCustomerId" = sub."stripeCustomerId"
FROM "Subscription" AS sub
WHERE sub."siteId" = s."id";

-- DropIndex
DROP INDEX "Subscription_stripeCustomerId_idx";

-- AlterTable
ALTER TABLE "Subscription" DROP COLUMN "stripeCustomerId",
ADD COLUMN     "pastDueSince" TIMESTAMP(3),
ADD COLUMN     "stripePriceId" TEXT;

-- CreateTable
CREATE TABLE "StripeEvent" (
    "id" TEXT NOT NULL,
    "type" TEXT NOT NULL,
    "objectId" TEXT NOT NULL,
    "receivedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "processedAt" TIMESTAMP(3),
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "error" TEXT,

    CONSTRAINT "StripeEvent_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "StripeEvent_processedAt_receivedAt_idx" ON "StripeEvent"("processedAt", "receivedAt");

-- CreateIndex
CREATE UNIQUE INDEX "Site_stripeCustomerId_key" ON "Site"("stripeCustomerId");

-- CreateIndex
CREATE INDEX "Subscription_status_pastDueSince_idx" ON "Subscription"("status", "pastDueSince");
