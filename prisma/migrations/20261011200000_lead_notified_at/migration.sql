-- AlterTable
ALTER TABLE "Lead" ADD COLUMN "notifiedAt" TIMESTAMP(3);

-- Demandes existantes : considérées comme notifiées (aucune notification renvoyée).
UPDATE "Lead" SET "notifiedAt" = "receivedAt" WHERE "notifiedAt" IS NULL;

-- CreateIndex
CREATE INDEX "Lead_notifiedAt_receivedAt_idx" ON "Lead"("notifiedAt", "receivedAt");
