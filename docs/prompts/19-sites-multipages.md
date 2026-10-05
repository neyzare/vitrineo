# Étape 19 - Sites multipages (structurante)

Formule Essentiel : site vitrine sur une page. Pro et Premium : plusieurs pages quand c'est
utile (page par service important, réalisations…), jamais imposé.

- Schéma : contenu en `pages[]` (accueil obligatoire, slug, titre, sections) ; un contenu
  monopage existant devient une page d'accueil, sans perte.
- Droit `multiPage` (Pro et Premium) dans `PLAN_FEATURES`, vérifié par l'API à
  l'enregistrement et à la publication ; en Essentiel, les pages en trop sont regroupées en
  sections de la page unique (passage de Pro à Essentiel compris), jamais supprimées.
- Rendu : routes par page, menu, fil d'Ariane, sitemap, URL canoniques, données structurées,
  mise en cache et purge par page. Mentions légales et confidentialité inchangées.
- Cohabitation avec les pages par ville (Premium).

Terminé quand : un site Pro sur 3 pages est servi, indexable et purgé à la publication, et le
même contenu en Essentiel s'affiche sur une seule page.
