-- AlterEnum
-- This migration adds more than one value to an enum.
-- With PostgreSQL versions 11 and earlier, this is not possible
-- in a single migration. This can be worked around by creating
-- multiple migrations, each migration adding only one value to
-- the enum.


ALTER TYPE "SiteFont" ADD VALUE 'CONDENSED';
ALTER TYPE "SiteFont" ADD VALUE 'EDITORIAL';
ALTER TYPE "SiteFont" ADD VALUE 'GROTESK';
ALTER TYPE "SiteFont" ADD VALUE 'LUXE';
ALTER TYPE "SiteFont" ADD VALUE 'DISPLAY';

-- AlterEnum
-- This migration adds more than one value to an enum.
-- With PostgreSQL versions 11 and earlier, this is not possible
-- in a single migration. This can be worked around by creating
-- multiple migrations, each migration adding only one value to
-- the enum.


ALTER TYPE "SiteStyle" ADD VALUE 'SOCLE';
ALTER TYPE "SiteStyle" ADD VALUE 'ECLAT';
ALTER TYPE "SiteStyle" ADD VALUE 'CLAIR';
ALTER TYPE "SiteStyle" ADD VALUE 'EDITORIAL';
ALTER TYPE "SiteStyle" ADD VALUE 'NOIR';
ALTER TYPE "SiteStyle" ADD VALUE 'BISTROT';
ALTER TYPE "SiteStyle" ADD VALUE 'PRESTIGE';
ALTER TYPE "SiteStyle" ADD VALUE 'GALERIE';
ALTER TYPE "SiteStyle" ADD VALUE 'HORIZON';
