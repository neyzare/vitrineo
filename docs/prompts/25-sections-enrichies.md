# Étape 25 - Sections enrichies

Quatre sections de plus pour des sites moins courts, modifiables dans l'éditeur et rendues par
`apps/sites` : À propos (`about`), Atouts (`benefits`), Déroulé (`process`) et Questions
fréquentes (`faq`).

- Schéma (`libs/shared/site-schema`) : ajout pur, les contenus existants restent valides (pas
  de montée de `SITE_CONTENT_VERSION`). API, worker et sites se déploient ensemble.
- Dispositions : `about` (`text`, `split` avec photo), `benefits` (`cards`, `list`), `process`
  (`steps`), `faq` (`accordion`, en `details` natif, sans JavaScript).
- Ordre par défaut d'un métier : `tradeSections`. Le déroulé n'existe que pour le bâtiment, les
  services, la santé et le sport.
- Sans IA : l'À propos reprend « ce qui vous distingue » s'il est rempli ; atouts, déroulé et
  FAQ ne sont pas créés (jamais de texte générique). Leur rédaction par l'IA est l'étape 26.
- Sites déjà créés : inchangés, les sections s'ajoutent depuis l'éditeur avancé.

Terminé quand : le site de démonstration affiche les quatre sections, et un contenu enregistré
avant cette étape reste valide.
