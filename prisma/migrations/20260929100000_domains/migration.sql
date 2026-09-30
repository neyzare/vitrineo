-- AlterTable
ALTER TABLE "Domain" ADD COLUMN     "failingSince" TIMESTAMP(3),
ADD COLUMN     "lastIssue" TEXT,
ADD COLUMN     "registrarCartId" TEXT,
ADD COLUMN     "registrarOrderId" TEXT;

-- CreateIndex
CREATE INDEX "Domain_status_lastCheckedAt_idx" ON "Domain"("status", "lastCheckedAt");

-- Un seul domaine principal par site (le dernier créé est gardé si des doublons existent,
-- l'identifiant départage deux domaines créés au même instant).
UPDATE "Domain" AS d SET "isPrimary" = false
WHERE d."isPrimary" AND EXISTS (
  SELECT 1 FROM "Domain" AS o
  WHERE o."siteId" = d."siteId" AND o."isPrimary"
    AND (o."createdAt", o."id") > (d."createdAt", d."id")
);
CREATE UNIQUE INDEX "Domain_one_primary_per_site" ON "Domain"("siteId") WHERE "isPrimary";

-- Un seul domaine inclus dans la formule (acheté par Vitrio) non échoué par site : un double
-- clic ou deux onglets ne peuvent pas en commander deux.
CREATE UNIQUE INDEX "Domain_one_included_per_site" ON "Domain"("siteId")
WHERE "managedByVitrio" AND "status" NOT IN ('FAILED', 'EXPIRED');
