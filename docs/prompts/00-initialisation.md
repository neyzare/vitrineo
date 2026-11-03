# Étape 00 — Initialisation du monorepo (structurante)

Crée le monorepo Nx avec pnpm pour Weboria, conformément à CLAUDE.md :
- `apps/dashboard` (Angular, standalone, routing, Tailwind), `apps/sites` (Angular avec SSR),
  `apps/api` (NestJS), `apps/worker` (NestJS, sans serveur HTTP public).
- libs : `shared/types`, `shared/site-schema`, `ui` (Angular, avec spartan/ui + Tailwind).
- `prisma/` à la racine avec un schéma vide et le client généré utilisable par api et worker.
- `docker-compose.yml` : PostgreSQL 16, Redis 7, Mailpit (pour tester les e-mails).
- `.env.example` avec toutes les variables prévues (DATABASE_URL, REDIS_URL, JWT/SESSION
  secret, ANTHROPIC_API_KEY, ANTHROPIC_MODEL, STRIPE_*, RESEND_API_KEY, BREVO_API_KEY,
  TURNSTILE_*, S3_*, OVH_*, GOOGLE_OAUTH_*, APP_URL, SITES_BASE_DOMAIN).
- ESLint + Prettier + configuration TypeScript stricte, script `typecheck` sur chaque projet.
- GitHub Actions : install, lint, typecheck, test, build sur les projets affectés.
- `.gitignore` incluant `.env`, `.claude/settings.local.json`.
Utilise context7 pour vérifier les commandes Nx et Angular actuelles avant de les lancer.

Terminé quand : `pnpm nx run-many -t lint typecheck build` passe, les 4 apps démarrent,
`docker compose up -d` lance les services, et un README explique le démarrage.
