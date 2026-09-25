# Étape 06 — Rendu des sites clients (structurante)

- `libs/shared/site-schema` : schéma Zod du contenu d'un site (identité, coordonnées,
  horaires, sections ordonnées et activables : héros, services, urgences, réalisations,
  avis, zone d'intervention, contact, mentions légales) + le template « Moderne » pour le
  métier plombier, fidèle au site visible dans `AppMonSite.html`.
- `apps/sites` (Angular SSR) : lit le Host, appelle l'API interne `GET /public/sites/by-host`
  (réponse mise en cache Redis), rend le template. 404 propre si domaine inconnu.
- Performances : quasi aucun JS côté client, images optimisées, `Cache-Control` public
  avec `s-maxage` + `stale-while-revalidate`. Invalidation à la publication (purge du cache
  Redis + purge CDN via un job).
- SEO : balises title/description, Open Graph, données structurées schema.org
  `LocalBusiness`/`Plumber`, sitemap.xml et robots.txt par site.
- Pages légales générées automatiquement à partir des infos de l'entreprise.
- En local, sous-domaines `*.localhost` (ex. `plomberie-martin.localhost:4300`).

Terminé quand : le site du seed s'affiche via son sous-domaine local, Lighthouse > 90
partout en mobile, et deux sites différents ne partagent jamais de contenu en cache.
