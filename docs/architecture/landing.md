# Landing (étape 15)

Landing de Vitrio (maquette Main) dans une app dédiée, `apps/landing`, **pré-rendue au build**
puis servie en fichiers statiques par le CDN, sur le domaine principal (`vitrio.fr`).

## Pourquoi une app dédiée

- `apps/sites` résout un client par l'en-tête Host à chaque requête (thème du client, API
  interne, statistiques) : y ajouter la landing mêlerait deux produits et toucherait au chemin
  critique de tous les sites clients.
- La landing est la même pour tous : Angular la rend une fois au build (`outputMode: static`,
  toutes les routes en `RenderMode.Prerender`), sans hydratation. Aucun serveur Node à faire
  tourner, aucun JavaScript dans le navigateur.

## Build

`pnpm nx run landing:build` enchaîne :

1. `landing:build-site` : build Angular et pré-rendu des routes (`/`, `/mentions-legales`,
   `/confidentialite`, `/cgv`, `/404`) dans `dist/apps/landing/browser` ;
2. `scripts/postbuild.mjs` : retire les `<script>` (sauf JSON-LD) et les fichiers du rendu
   navigateur, copie la 404 en `404.html`, écrit `sitemap.xml` et `robots.txt`.

Variables lues au build (voir `.env.example`) : `LANDING_SITE_URL` (canonical, Open Graph,
sitemap) et `LANDING_APP_URL` (inscription, connexion). Avec `NODE_ENV=production`, elles sont
obligatoires et en https.

En développement : `pnpm nx serve landing` (port 4400).

## Contenus à renseigner

`apps/landing/src/landing.config.ts` regroupe ce qui dépend de l'activité réelle. Une valeur
`null` masque l'élément, la page n'affiche jamais de chiffre inventé :

| Clé              | Effet                                                                   |
| ---------------- | ----------------------------------------------------------------------- |
| `customersCount` | « Déjà N indépendants en ligne avec Vitrio » (sinon une phrase neutre). |
| `trialDays`      | Essai gratuit annoncé (« gratuitement », « N jours pour l'essayer »).   |
| `testimonial`    | Section témoignage (citation, nom, métier et ville d'un vrai client).   |
| `links.*`        | « Exemples » (navigation, héros) et colonne Ressources du pied de page. |

Prix et accroches des formules viennent de `PLAN_DETAILS` et `PLAN_MONTHLY_PRICE_CENTS`
(`libs/shared/types`), les métiers de `TRADES` (`libs/shared/site-schema`) : le lien « Voir les
N autres métiers » est calculé.

## SEO

- Par page : title, description, robots, canonical, Open Graph et Twitter (image
  `public/og-image.png`, 1200 x 630).
- Accueil : JSON-LD `Organization`, `SoftwareApplication` (trois offres) et `FAQPage`.
- `sitemap.xml` et `robots.txt` générés au build. La 404 est en `noindex`.
- Mesure Lighthouse (build local, 4 octobre 2026) : 100 / 100 / 100 / 100 en bureau ; en mobile,
  97 en performance et 100 ailleurs.

## Pages légales

Mentions légales, confidentialité et CGV lisent les textes partagés de
`libs/shared/types/src/lib/legal.ts` (le tableau de bord affiche la même politique de
confidentialité). **Modèles à faire relire par un juriste** : un avertissement s'affiche tant
que `LEGAL_DOCUMENTS_REVIEWED` vaut `false`.

## Hébergement (étape 16)

Fichiers statiques derrière le CDN : cache long pour les fichiers hachés (`styles-*.css`,
polices), court pour les pages HTML ; `404.html` pour les adresses inconnues ; compression
gzip ou brotli. Les ancres (`/#tarifs`) et les pages légales fonctionnent sans réécriture
d'URL (`/cgv` sert `cgv/index.html`).
