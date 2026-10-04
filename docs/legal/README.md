# Documents juridiques

> **Modèles à faire relire par un juriste avant toute mise en production.**

- [Registre des traitements](registre-des-traitements.md) : document interne (article 30 du
  RGPD), tenu à jour à chaque nouveau traitement.
- Politique de confidentialité, mentions légales et conditions générales de vente : textes
  dans `libs/shared/types/src/lib/legal.ts`, affichés par la landing (`/confidentialite`,
  `/mentions-legales`, `/cgv`) et, pour la confidentialité, par le tableau de bord. Les pages
  affichent un avertissement tant que `LEGAL_DOCUMENTS_REVIEWED` vaut `false`.

Restent à compléter avec le juriste : les mentions entre crochets, l'accord de sous-traitance
de l'article 28 (données des prospects) à annexer aux CGV, et les clauses de responsabilité.
