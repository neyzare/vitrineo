# Weboria

SaaS de sites vitrines pour indépendants : l'IA rédige le site, Weboria l'héberge, le maintient
et suit les prospects. Monorepo Nx (pnpm) : Angular, NestJS, Prisma, PostgreSQL, Redis.

## Prérequis

- Node.js 24 et pnpm 11 (`corepack enable` suffit, la version est fixée dans `package.json`)
- Docker (pour PostgreSQL, Redis et Mailpit)

## Démarrage

```sh
pnpm install              # installe les dépendances et génère le client Prisma
cp .env.example .env      # puis compléter les secrets si besoin
docker compose up -d      # PostgreSQL 16 (port 5433), Redis 7, Mailpit
pnpm prisma migrate deploy
pnpm prisma db seed       # site de démonstration « Plomberie Martin »
```

Ensuite, une seule commande lance tout :

```bash
pnpm dev
```

Elle démarre les services Docker et attend qu'ils soient prêts, applique les migrations,
prépare le bucket de photos (ignoré si les variables `S3_*` manquent dans `.env`), puis lance
les cinq apps ensemble. `Ctrl+C` arrête les apps ; les services Docker continuent
(`pnpm services:down` pour les arrêter).

Ou bien, chaque app dans son terminal :

| Commande                  | Rôle                                         | Adresse                                |
| ------------------------- | -------------------------------------------- | -------------------------------------- |
| `pnpm nx serve api`       | API REST (NestJS)                            | http://localhost:3000/api/health       |
| `pnpm nx serve worker`    | Tâches de fond BullMQ (NestJS, sans HTTP)    | journaux dans le terminal              |
| `pnpm nx serve dashboard` | Espace de l'indépendant (Angular)            | http://localhost:4200                  |
| `pnpm nx serve sites`     | Rendu SSR des sites clients selon le domaine | http://plomberie-martin.localhost:4300 |
| `pnpm nx serve landing`   | Landing de Weboria (pré-rendue)              | http://localhost:4400                  |

Compte de démonstration (créé par le seed) : `julien@plomberie-martin.fr` / `weboria-demo-2026`.

Sites clients : chaque site répond sur son domaine. En local, le sous-domaine est
`<slug>.localhost` (`SITES_BASE_DOMAIN=localhost`) : le site de démo est sur
http://plomberie-martin.localhost:4300 (l'API doit tourner ; un domaine inconnu donne une 404).
Après une mise à jour du format de contenu, relancer `pnpm prisma db seed`.

Formulaire des sites : une demande envoyée sur http://plomberie-martin.localhost:4300/#contact
crée un prospect et, si le worker tourne, un e-mail visible dans Mailpit. Les SMS des demandes
urgentes sont simulés dans le journal du worker ; la relance part après le délai choisi dans les
réglages de notification (2 heures par défaut).

Mailpit (e-mails envoyés en local) : http://localhost:8025. Planche du design system :
http://localhost:4200/styleguide. En local, le dashboard appelle l'API via un proxy (`/api`).

Si un port est déjà pris sur la machine, changer `POSTGRES_PORT` / `REDIS_PORT` dans `.env` et
reporter le port dans `DATABASE_URL` / `REDIS_URL`. PostgreSQL est publié sur 5433 par défaut :
un PostgreSQL local (Postgres.app, Homebrew) occupe souvent 5432. Même piège pour Redis :
un Redis Homebrew démarré sur 6379 intercepte `localhost` avant celui de Docker. Idem pour l'API
avec `PORT` si le port 3000 est pris.

L'API et le worker valident leurs variables d'environnement au démarrage et s'arrêtent avec un
message clair s'il en manque une.

## Structure

```
apps/
  dashboard/          Angular (SPA) : espace de l'indépendant
  sites/              Angular SSR : rend tous les sites clients selon le Host
  api/                NestJS : API REST, auth, webhooks Stripe, ingestion analytics
  worker/             NestJS : files BullMQ (e-mails, SMS, IA, agrégats, rapports)
libs/
  shared/types/       @weboria/shared-types : DTO et types partagés front/back
  shared/site-schema/ @weboria/site-schema : schéma zod du contenu d'un site
  server/prisma/      @weboria/server-prisma : PrismaService et client généré (api, worker)
  server/queues/      @weboria/server-queues : contrats des files BullMQ, jetons (api, worker)
  ui/                 @weboria/ui : design system Angular (spartan/ui + Tailwind, tokens)
prisma/               schéma et migrations
tools/nx/             plugin Nx local (cible typecheck)
```

Les frontières entre projets sont vérifiées par ESLint (`@nx/enforce-module-boundaries`) :
le front (`scope:front`) n'importe ni NestJS ni Prisma, le back (`scope:back`) n'importe pas
Angular, et les libs partagées (`scope:shared`) restent sans framework.

## Commandes utiles

```sh
pnpm nx affected -t lint test typecheck   # qualité sur les projets modifiés
pnpm nx e2e api                            # tests e2e de l'API (services Docker requis)
pnpm nx run-many -t build                  # build complet
pnpm format                                # Prettier

pnpm prisma migrate dev                    # appliquer / créer une migration
pnpm prisma generate                       # régénérer le client
pnpm prisma db seed                        # données de démonstration
```

## Abonnements Stripe (mode test)

Voir `docs/architecture/abonnement.md`. Pour tester en local :

1. Renseigner `STRIPE_SECRET_KEY` et `STRIPE_PUBLISHABLE_KEY` (clés `sk_test_…`, `pk_test_…`)
   dans `.env`, puis créer le catalogue (idempotent) : `pnpm stripe:setup`.
2. Installer la CLI Stripe (<https://docs.stripe.com/stripe-cli>), se connecter une fois
   (`stripe login`), puis relayer les webhooks vers l'API :

   ```sh
   stripe listen --forward-to localhost:3000/api/webhooks/stripe \
     --events checkout.session.completed,customer.subscription.created,customer.subscription.updated,customer.subscription.deleted,invoice.finalized,invoice.paid,invoice.payment_failed,invoice.voided,invoice.marked_uncollectible
   ```

   Reporter le secret affiché (`whsec_…`) dans `STRIPE_WEBHOOK_SECRET`, puis relancer l'API
   et le worker (le worker traite les événements).

3. Parcours : inscription jusqu'à « Payer et mettre en ligne », carte de test
   `4242 4242 4242 4242` (date future, CVC quelconque). Carte refusée au renouvellement :
   `4000 0000 0000 0341`. Écran Abonnement : changer de formule, carte, résilier (portail).
4. Rejouer ou simuler un événement : `stripe trigger invoice.payment_failed`,
   `stripe events resend evt_…`.

Réglage manuel du compte Stripe : Paramètres > Facturation > Relances, 4 tentatives sur
7 jours puis **résilier l'abonnement** (le site est alors mis en pause).

## Noms de domaine et HTTPS (démonstration locale)

Voir `docs/architecture/domaines.md`. En développement, le registrar est en bac à sable
(`DOMAINS_REGISTRAR=sandbox`) : aucun achat réel, et les domaines en `.test` sont considérés
comme bien configurés. Pour voir un domaine relié obtenir son certificat automatiquement :

1. Lancer l'API, le worker, et les sites en écoute sur toutes les interfaces (le conteneur
   Caddy doit les joindre) : `pnpm nx serve sites --host 0.0.0.0`.
2. Écran Abonnement > Nom de domaine : relier `plomberie-demo.test`. Le worker le vérifie et
   l'active en quelques secondes (adresse principale du site).
3. Démarrer Caddy (autorité de certification locale, `ask` vers l'API) :
   `docker compose --profile caddy up -d caddy`.
4. Tester :

   ```sh
   docker compose cp caddy:/data/caddy/pki/authorities/local/root.crt ./caddy-root.crt
   # Domaine relié : certificat délivré à la demande, page du site servie en HTTPS.
   curl --resolve plomberie-demo.test:8443:127.0.0.1 --cacert caddy-root.crt https://plomberie-demo.test:8443/
   # www : redirection 308 vers le domaine nu.
   curl -I --resolve www.plomberie-demo.test:8443:127.0.0.1 --cacert caddy-root.crt https://www.plomberie-demo.test:8443/
   # Domaine inconnu : `ask` répond 404, aucun certificat (échec de la négociation TLS).
   curl --resolve inconnu.test:8443:127.0.0.1 --cacert caddy-root.crt https://inconnu.test:8443/
   ```

## Conseils IA et rapport mensuel

Voir `docs/architecture/conseils.md`. Le 1er du mois, le worker rédige le rapport de chaque
site Pro ou Premium (Claude si `ANTHROPIC_API_KEY` est renseignée, sinon par règles) et
l'envoie par e-mail. Pour le lancer à la main sur le site de démo, worker démarré :

```sh
pnpm report:run          # rapport du mois dernier, e-mail dans Mailpit (http://localhost:8025)
pnpm report:run --detect # conseils ponctuels de la semaine
```

## Conventions

Voir `CLAUDE.md` (principes non négociables, dont l'isolation multi-tenant par `siteId`) et
`docs/prompts/` pour le plan de construction étape par étape.
