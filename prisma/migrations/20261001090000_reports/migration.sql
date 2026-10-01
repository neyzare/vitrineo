-- AlterTable
ALTER TABLE "MonthlyReport" ADD COLUMN     "highlights" TEXT[],
ADD COLUMN     "model" TEXT;
-- CreateTable
CREATE TABLE "Review" (
    "id" UUID NOT NULL,
    "siteId" UUID NOT NULL,
    "externalId" TEXT NOT NULL,
    "authorName" TEXT NOT NULL,
    "rating" INTEGER NOT NULL,
    "comment" TEXT,
    "publishedAt" TIMESTAMP(3) NOT NULL,
    "reply" TEXT,
    "repliedAt" TIMESTAMP(3),
    "replyDraft" TEXT,
    "replyDraftedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "Review_pkey" PRIMARY KEY ("id")
);
-- CreateIndex
CREATE INDEX "Review_siteId_publishedAt_idx" ON "Review"("siteId", "publishedAt");
-- CreateIndex
CREATE UNIQUE INDEX "Review_id_siteId_key" ON "Review"("id", "siteId");
-- CreateIndex
CREATE UNIQUE INDEX "Review_siteId_externalId_key" ON "Review"("siteId", "externalId");
-- AddForeignKey
ALTER TABLE "Review" ADD CONSTRAINT "Review_siteId_fkey" FOREIGN KEY ("siteId") REFERENCES "Site"("id") ON DELETE CASCADE ON UPDATE CASCADE;
