-- Comptes créés avant la vérification de l'adresse : considérés comme vérifiés (ils reçoivent
-- déjà leurs notifications ; seuls les nouveaux comptes confirment leur adresse).
UPDATE "User" SET "emailVerifiedAt" = "createdAt" WHERE "emailVerifiedAt" IS NULL;
