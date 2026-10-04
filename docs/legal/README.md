# Documents juridiques

> **Modèles à faire relire par un juriste avant toute mise en production.**

- [Registre des traitements](registre-des-traitements.md) : document interne (article 30 du
  RGPD), tenu à jour à chaque nouveau traitement.
- Politique de confidentialité : page publique du dashboard (`/confidentialite`), dans
  `apps/dashboard/src/app/legal/privacy-page.ts`. Elle affiche le même avertissement tant
  qu'elle n'est pas validée (`PRIVACY_POLICY_REVIEWED`).

Restent à rédiger avec le juriste : conditions générales de vente (avec l'accord de
sous-traitance de l'article 28 pour les données des prospects) et mentions légales de Vitrio.
