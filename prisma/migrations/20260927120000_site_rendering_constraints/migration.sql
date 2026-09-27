-- Rendu des sites clients (étape 06).

-- Un seul domaine principal par site : l'URL canonique d'un site n'est jamais ambiguë.
CREATE UNIQUE INDEX "Domain_siteId_primary_key" ON "Domain"("siteId") WHERE "isPrimary";

-- Couleur principale injectée dans le CSS des sites : format #RRGGBB uniquement.
ALTER TABLE "Site"
  ADD CONSTRAINT "Site_primaryColor_hex" CHECK ("primaryColor" ~ '^#[0-9a-fA-F]{6}$');
