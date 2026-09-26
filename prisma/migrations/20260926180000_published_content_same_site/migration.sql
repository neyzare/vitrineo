-- DropForeignKey
ALTER TABLE "Site" DROP CONSTRAINT "Site_publishedContentId_id_fkey";

-- DropIndex
DROP INDEX "Site_publishedContentId_id_key";

-- CreateIndex
CREATE UNIQUE INDEX "Site_publishedContentId_key" ON "Site"("publishedContentId");

-- AddForeignKey
ALTER TABLE "Site" ADD CONSTRAINT "Site_publishedContentId_fkey" FOREIGN KEY ("publishedContentId") REFERENCES "SiteContent"("id") ON DELETE NO ACTION ON UPDATE CASCADE;


-- ---------------------------------------------------------------------------
-- Ajout manuel : isolation multi-tenant de la version en ligne.
-- Une clé étrangère composite (publishedContentId, id) -> (id, siteId) empêchait Prisma de
-- générer l'id des sites. La même garantie est donc assurée par deux triggers, invisibles
-- pour Prisma (pas de dérive).
-- ---------------------------------------------------------------------------

-- La version en ligne d'un site doit appartenir à ce site.
CREATE FUNCTION "Site_publishedContent_same_site"() RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  IF NEW."publishedContentId" IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM "SiteContent"
    WHERE "id" = NEW."publishedContentId" AND "siteId" = NEW."id"
  ) THEN
    RAISE EXCEPTION 'La version % n''appartient pas au site %', NEW."publishedContentId", NEW."id"
      USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER "Site_publishedContent_same_site"
BEFORE INSERT OR UPDATE OF "publishedContentId", "id" ON "Site"
FOR EACH ROW EXECUTE FUNCTION "Site_publishedContent_same_site"();

-- Une version de contenu ne change jamais de site (sinon le contrôle ci-dessus serait contourné).
CREATE FUNCTION "SiteContent_siteId_immutable"() RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  IF NEW."siteId" IS DISTINCT FROM OLD."siteId" THEN
    RAISE EXCEPTION 'Le site d''une version de contenu ne peut pas changer'
      USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER "SiteContent_siteId_immutable"
BEFORE UPDATE OF "siteId" ON "SiteContent"
FOR EACH ROW EXECUTE FUNCTION "SiteContent_siteId_immutable"();
