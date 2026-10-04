-- CreateEnum
CREATE TYPE "DataExportStatus" AS ENUM ('PENDING', 'READY', 'FAILED', 'EXPIRED');

-- AlterTable
ALTER TABLE "Site" ADD COLUMN     "deletionRequestedAt" TIMESTAMP(3);

-- CreateTable
CREATE TABLE "SiteInvitation" (
    "id" UUID NOT NULL,
    "siteId" UUID NOT NULL,
    "email" TEXT NOT NULL,
    "role" "SiteMemberRole" NOT NULL DEFAULT 'EDITOR',
    "tokenHash" TEXT NOT NULL,
    "invitedById" UUID,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "acceptedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "SiteInvitation_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "DataExport" (
    "id" UUID NOT NULL,
    "siteId" UUID NOT NULL,
    "requestedById" UUID,
    "status" "DataExportStatus" NOT NULL DEFAULT 'PENDING',
    "size" INTEGER,
    "error" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "finishedAt" TIMESTAMP(3),
    "expiresAt" TIMESTAMP(3),

    CONSTRAINT "DataExport_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "SiteInvitation_tokenHash_key" ON "SiteInvitation"("tokenHash");

-- CreateIndex
CREATE INDEX "SiteInvitation_expiresAt_idx" ON "SiteInvitation"("expiresAt");

-- CreateIndex
CREATE UNIQUE INDEX "SiteInvitation_id_siteId_key" ON "SiteInvitation"("id", "siteId");

-- CreateIndex
CREATE UNIQUE INDEX "SiteInvitation_siteId_email_key" ON "SiteInvitation"("siteId", "email");

-- CreateIndex
CREATE INDEX "DataExport_siteId_createdAt_idx" ON "DataExport"("siteId", "createdAt");

-- CreateIndex
CREATE INDEX "DataExport_status_expiresAt_idx" ON "DataExport"("status", "expiresAt");

-- CreateIndex
CREATE UNIQUE INDEX "DataExport_id_siteId_key" ON "DataExport"("id", "siteId");

-- AddForeignKey
ALTER TABLE "SiteInvitation" ADD CONSTRAINT "SiteInvitation_siteId_fkey" FOREIGN KEY ("siteId") REFERENCES "Site"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SiteInvitation" ADD CONSTRAINT "SiteInvitation_invitedById_fkey" FOREIGN KEY ("invitedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DataExport" ADD CONSTRAINT "DataExport_siteId_fkey" FOREIGN KEY ("siteId") REFERENCES "Site"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DataExport" ADD CONSTRAINT "DataExport_requestedById_fkey" FOREIGN KEY ("requestedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- Durée de conservation des prospects : valeurs proposées par l'écran Paramètres
-- (`LEAD_RETENTION_MONTHS`), trois ans au plus (recommandation de la CNIL pour les prospects).
ALTER TABLE "Site" ADD CONSTRAINT "Site_leadRetentionMonths_check" CHECK ("leadRetentionMonths" IN (6, 12, 24, 36));
