# Weboria — SaaS de sites vitrines pour indépendants

## Le produit

Un indépendant (plombier, coiffeuse, kiné…) choisit son métier, l'IA rédige son site,
il choisit son nom de domaine, et Weboria héberge, maintient et suit ses prospects.
Formules : Essentiel 29 €, Pro 59 €, Premium 99 € HT/mois.
Les maquettes de référence sont dans `design/maquettes/*.html` (22 écrans).
Plan de construction : `docs/prompts/` (une étape par fichier, lancée avec `/etape NN`).

## Architecture (monorepo Nx, pnpm)

- `apps/dashboard` : Angular (SPA) — espace de l'indépendant.
- `apps/sites` : Angular SSR — rend TOUS les sites clients selon le domaine (Host).
- `apps/landing` : Angular pré-rendu au build - landing de Weboria (domaine principal), statique, sans JS.
- `apps/api` : NestJS — API REST, auth, webhooks Stripe, ingestion analytics.
- `apps/worker` : NestJS — tâches de fond BullMQ (emails, SMS, IA, agrégats, rapports).
- `libs/shared/types` : DTO et types partagés front/back (source de vérité des contrats).
- `libs/shared/site-schema` : schéma Zod du contenu d'un site (JSON) + templates métier.
- `libs/ui` : composants Angular du design system (spartan/ui + Tailwind).
- `prisma/` : schéma Prisma et migrations (PostgreSQL). Redis pour BullMQ et le cache.

## Principes non négociables

1. **Isolation multi-tenant** : toute donnée métier porte `siteId`. Aucune requête Prisma
   sur une table métier sans filtre `siteId` issu du contexte authentifié (jamais du body).
2. **Apps sans état** : pas de fichier ni de session sur disque. Images → stockage S3.
3. **Sites clients mis en cache** : rendu une fois, en-têtes Cache-Control + CDN,
   invalidation à la publication. Aucune requête DB par page vue en régime normal.
4. **Travail lourd en asynchrone** : IA, e-mails, SMS, synchro Google, rapports → BullMQ.
5. **Statistiques anonymes, sans cookies** : pas d'IP stockée, pas d'identifiant persistant.
6. **Contrats partagés** : un DTO change → il change dans `libs/shared/types`.

## Commandes

- Installer : `pnpm install`
- Services locaux : `docker compose up -d` (Postgres + Redis + Mailpit)
- Dev : `pnpm nx serve api`, `pnpm nx serve dashboard`, `pnpm nx serve sites`, `pnpm nx serve worker`, `pnpm nx serve landing`
- Prisma : `pnpm prisma migrate dev`, `pnpm prisma generate`, `pnpm prisma db seed`
- Qualité : `pnpm nx affected -t lint test typecheck`
- Build : `pnpm nx run-many -t build`

## Règles de travail

- Avant de coder une étape : lire le prompt de l'étape, proposer un plan court, puis coder.
- Toujours réutiliser `libs/ui` et `libs/shared` avant de créer quelque chose de nouveau.
- Pour un écran : suivre la maquette HTML correspondante (skill `weboria-design`).
- Terminer chaque étape par : lint + typecheck + tests des projets touchés, puis un résumé
  de ce qui a été fait et de ce qui reste.
- Textes de l'interface en français, code et noms de variables en anglais.
- Ne jamais lire ni afficher le contenu des fichiers `.env`. Les secrets vont dans `.env`
  (ignoré par git) et sont documentés dans `.env.example`.
- Commits au format Conventional Commits (`feat(leads): …`), petits et fréquents.

## Git et GitHub (détails dans `CONTRIBUTING.md`)

- Ne jamais committer sur `main` (protégée). Une branche par sujet, créée depuis `main` à jour :
  `feat/NN-nom` pour une étape du plan, `fix/…`, `refactor/…`, `chore/…`, `docs/…`, `test/…`, `ci/…`.
- Un bug découvert pendant une étape : le noter, et le corriger dans sa propre branche `fix/`
  (sauf s'il bloque l'étape en cours).
- Fin de branche : pousser avec git, puis donner le lien de création de PR
  (`https://github.com/neyzare/vitrineo/compare/main...<branche>?expand=1`) avec un titre en
  Conventional Commits et un corps suivant `.github/pull_request_template.md`. Pas de CLI `gh`.
  La PR s'ouvre et se fusionne (squash, CI verte) sur github.com.
