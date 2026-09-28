-- CreateEnum
CREATE TYPE "MediaStatus" AS ENUM ('UPLOADING', 'PROCESSING', 'READY', 'FAILED');

-- AlterTable
ALTER TABLE "Site" ADD COLUMN     "cachePurgePendingSince" TIMESTAMP(3);

-- AlterTable (manuel : colonnes remplies avec l'apparence actuelle du site, puis obligatoires)
ALTER TABLE "SiteContent" ADD COLUMN     "primaryColor" TEXT,
ADD COLUMN     "restoredFromVersion" INTEGER,
ADD COLUMN     "revision" INTEGER NOT NULL DEFAULT 1,
ADD COLUMN     "style" "SiteStyle";

UPDATE "SiteContent" AS c
SET "primaryColor" = s."primaryColor", "style" = s."style"
FROM "Site" AS s
WHERE s."id" = c."siteId";

ALTER TABLE "SiteContent" ALTER COLUMN "primaryColor" SET NOT NULL,
ALTER COLUMN "style" SET NOT NULL;

-- CreateTable
CREATE TABLE "Media" (
    "id" UUID NOT NULL,
    "siteId" UUID NOT NULL,
    "status" "MediaStatus" NOT NULL DEFAULT 'UPLOADING',
    "contentType" TEXT NOT NULL,
    "size" INTEGER NOT NULL,
    "url" TEXT,
    "width" INTEGER,
    "height" INTEGER,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Media_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "Media_siteId_createdAt_idx" ON "Media"("siteId", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "Media_id_siteId_key" ON "Media"("id", "siteId");

-- CreateIndex
CREATE INDEX "Site_cachePurgePendingSince_idx" ON "Site"("cachePurgePendingSince");

-- AddForeignKey
ALTER TABLE "Media" ADD CONSTRAINT "Media_siteId_fkey" FOREIGN KEY ("siteId") REFERENCES "Site"("id") ON DELETE CASCADE ON UPDATE CASCADE;


-- ---------------------------------------------------------------------------
-- Ajouts manuels (éditeur du site, étape 09).
-- ---------------------------------------------------------------------------

-- Au plus un brouillon par site : deux enregistrements simultanés (deux onglets) ne peuvent
-- pas en créer deux.
CREATE UNIQUE INDEX "SiteContent_one_draft_per_site" ON "SiteContent"("siteId") WHERE "status" = 'DRAFT';

-- Couleur d'une version : même format que la couleur du site, dans laquelle elle est copiée.
ALTER TABLE "SiteContent"
  ADD CONSTRAINT "SiteContent_primaryColor_hex" CHECK ("primaryColor" ~ '^#[0-9a-fA-F]{6}$');
