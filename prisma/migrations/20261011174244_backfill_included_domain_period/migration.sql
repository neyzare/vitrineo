-- Sites qui ont déjà eu un domaine inclus commandé par Vitrio : date du plus récent, pour que
-- la règle « un domaine inclus par période de 12 mois » s'applique aussi à eux.
UPDATE "Site" AS s
SET "includedDomainRegisteredAt" = d."lastRegisteredAt"
FROM (
  SELECT "siteId", MAX("registeredAt") AS "lastRegisteredAt"
  FROM "Domain"
  WHERE "registeredAt" IS NOT NULL
  GROUP BY "siteId"
) AS d
WHERE s."id" = d."siteId" AND s."includedDomainRegisteredAt" IS NULL;
