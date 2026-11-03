# Landing (étape 15)

Landing de Weboria (maquette Main) dans une app dédiée, `apps/landing`, **pré-rendue au build**
puis servie en fichiers statiques par le CDN, sur le domaine principal (`weboria.fr`).

## Pourquoi une app dédiée

- `apps/sites` résout un client par l'en-tête Host à chaque requête (thème du client, API
  interne, statistiques) : y ajouter la landing mêlerait deux produits et toucherait au chemin
  critique de tous les sites clients.
- La landing est la même pour tous : Angular la rend une fois au build (`outputMode: static`,
  toutes les routes en `RenderMode.Prerender`), sans hydratation. Aucun serveur Node à faire
  tourner. Seul JavaScript dans le navigateur : `/site.js`, le script des sites clients (mesure
  d'audience et bandeau de consentement), servi avec `/collect` par apps/sites via le Caddy
  d'entrée. Les statistiques vont dans le site Weboria désigné par `LANDING_SITE_ID` (écran
  Visibilité de ce site) ; sans cette variable, elles sont ignorées.

## Build

`pnpm nx run landing:build` enchaîne :

1. `landing:build-site:production` : build Angular et pré-rendu des routes (`/`,
   `/mentions-legales`, `/confidentialite`, `/cgv`, `/404`) dans `dist/apps/landing/browser` ;
2. `scripts/postbuild.mjs` : retire les `<script>` (sauf JSON-LD et `/site.js`) et les fichiers du rendu
   navigateur, copie la 404 en `404.html`, écrit `sitemap.xml` et `robots.txt`.

Deux configurations :

| Commande                               | Usage                   | Adresses                                    | `robots.txt`      |
| -------------------------------------- | ----------------------- | ------------------------------------------- | ----------------- |
| `nx run landing:build` (par défaut)    | CI, essais, préprod     | `LANDING_*`, sinon localhost                | `Disallow: /`     |
| `nx run landing:build:production`      | mise en production      | `LANDING_*` obligatoires, https, publiques  | indexation, sitemap |

Le build de production pose `LANDING_STRICT=1` : il échoue si une adresse manque, n'est pas en
https ou désigne localhost, puis si une page produite mentionne encore localhost. Les deux
variables (et `LANDING_STRICT`) font partie des entrées du cache Nx de `build-site` : changer
d'adresse refait le pré-rendu.

En développement : `pnpm nx serve landing` (port 4400).

## Contenus à renseigner

`apps/landing/src/landing.config.ts` regroupe ce qui dépend de l'activité réelle. Une valeur
`null` masque l'élément, la page n'affiche jamais de chiffre inventé :

| Clé              | Effet                                                                   |
| ---------------- | ----------------------------------------------------------------------- |
| `customersCount` | « Déjà N indépendants en ligne avec Weboria » (sinon une phrase neutre). |
| `trialDays`      | Essai gratuit annoncé (« gratuitement », « N jours pour l'essayer »).   |
| `testimonial`    | Section témoignage (citation, nom, métier et ville d'un vrai client).   |
| `links.*`        | « Exemples » (navigation, héros) et colonne Ressources du pied de page. |

Prix et accroches des formules viennent de `PLAN_DETAILS` et `PLAN_MONTHLY_PRICE_CENTS`
(`libs/shared/types`), les métiers de `TRADES` (`libs/shared/site-schema`) : le nombre des
autres métiers est calculé.

Ce que la landing ne promet pas :

- le suivi des demandes, le rapport IA et les recherches Google sont présentés comme réservés
  à la formule Pro (badge « Formule Pro ») ;
- les pages par ville et la prise de rendez-vous (Premium) n'existent pas encore : affichées
  « Bientôt », exclues des données structurées et des CGV (`soon` dans `sections/pricing.ts`).
  Des tests verrouillent ces deux règles.

## SEO

- Par page : title, description, robots, canonical, Open Graph et Twitter (image
  `public/og-image.png`, 1200 x 630). Adresses avec barre finale (`/cgv/`), comme les
  fichiers servis (`cgv/index.html`) : canonical et sitemap ne pointent jamais vers une
  redirection.
- Accueil : JSON-LD `Organization`, `SoftwareApplication` (trois offres, prix HT par mois,
  fonctionnalités à venir exclues) et `FAQPage`.
- `sitemap.xml` et `robots.txt` générés au build. La 404 est en `noindex`.
- Mesure Lighthouse du build de production (local, 4 octobre 2026) : 100 / 100 / 100 / 100 en
  bureau ; en mobile, 98 en performance et 100 ailleurs. Un build hors production obtient 66
  en SEO, voulu : son `robots.txt` interdit l'indexation.

## Pages légales

Mentions légales, confidentialité et CGV lisent les textes partagés de
`libs/shared/types/src/lib/legal.ts` (le tableau de bord affiche la même politique de
confidentialité). **Modèles à faire relire par un juriste** : un avertissement s'affiche tant
que `LEGAL_DOCUMENTS_REVIEWED` vaut `false`.

## Hébergement (étape 16)

Fichiers statiques derrière le CDN :

- `try_files {path} {path}/index.html` (ou équivalent) pour servir `/cgv/` ; `404.html` avec
  le statut 404 pour les adresses inconnues ; compression gzip ou brotli ;
- cache long et immuable pour `styles-*.css` et `media/*`, court pour les pages HTML ;
- en-têtes : HSTS, `X-Content-Type-Options: nosniff`,
  `Referrer-Policy: strict-origin-when-cross-origin`, `Permissions-Policy`, et une CSP
  `default-src 'self'; script-src 'none'; style-src 'self' 'unsafe-inline'; img-src 'self' data:;
  frame-ancestors 'none'` (styles en ligne des icônes et des liaisons Angular ; aucun script :
  le CSS critique n'est pas inliné, `inlineCritical: false`).

## Points ouverts

- Conservation des données après la fin d'un abonnement : aucun job ne purge un site résilié
  (mis en pause). Les CGV et la politique de confidentialité laissent la durée à définir.
- Pages par ville, prise de rendez-vous, adresse e-mail pro : promises par `PLAN_DETAILS`
  (tableau de bord), pas encore construites.
