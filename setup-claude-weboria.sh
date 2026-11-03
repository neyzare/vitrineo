#!/usr/bin/env bash
# =============================================================================
#  Weboria — configuration Claude Code + prompts de construction du SaaS
#  Usage : placer ce script à la racine du futur projet (dossier vide ou repo
#          fraîchement créé), avec weboria-maquettes.zip à côté si possible, puis :
#            chmod +x setup-claude-weboria.sh && ./setup-claude-weboria.sh
# =============================================================================
set -euo pipefail

ROOT="$(pwd)"
echo "→ Configuration de Claude Code dans : $ROOT"

backup() { [ -e "$1" ] && cp -r "$1" "$1.bak.$(date +%s)" && echo "  (sauvegarde de $1)"; return 0; }

mkdir -p .claude/agents .claude/commands .claude/hooks \
         .claude/skills/weboria-design .claude/skills/angular-conventions \
         .claude/skills/nestjs-conventions .claude/skills/multi-tenant-securite \
         docs/prompts design/maquettes

# -----------------------------------------------------------------------------
# Maquettes
# -----------------------------------------------------------------------------
if [ -f weboria-maquettes.zip ]; then
  command -v unzip >/dev/null || { echo "unzip manquant : installe-le puis relance."; exit 1; }
  unzip -oq weboria-maquettes.zip -d /tmp/weboria-unzip
  cp -r /tmp/weboria-unzip/weboria/maquettes/. design/maquettes/
  rm -rf /tmp/weboria-unzip
  echo "  Maquettes copiées dans design/maquettes/"
else
  echo "  ⚠ weboria-maquettes.zip introuvable : copie les fichiers HTML dans design/maquettes/ à la main."
fi

# -----------------------------------------------------------------------------
# CLAUDE.md (mémoire du projet)
# -----------------------------------------------------------------------------
backup CLAUDE.md
cat > CLAUDE.md <<'EOF'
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
- Dev : `pnpm nx serve api`, `pnpm nx serve dashboard`, `pnpm nx serve sites`, `pnpm nx serve worker`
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
EOF

# -----------------------------------------------------------------------------
# settings.json : permissions + hook de formatage
# -----------------------------------------------------------------------------
backup .claude/settings.json
cat > .claude/settings.json <<'EOF'
{
  "permissions": {
    "allow": [
      "Bash(pnpm:*)",
      "Bash(npx nx:*)",
      "Bash(pnpm nx:*)",
      "Bash(npx prisma:*)",
      "Bash(pnpm prisma:*)",
      "Bash(docker compose:*)",
      "Bash(git status)",
      "Bash(git diff:*)",
      "Bash(git log:*)",
      "Bash(git add:*)",
      "Bash(git commit:*)",
      "Bash(git switch:*)",
      "Bash(git checkout -b:*)",
      "Bash(ls:*)",
      "Bash(cat:*)",
      "Bash(grep:*)",
      "Bash(curl -s http://localhost:*)"
    ],
    "ask": [
      "Bash(git push:*)",
      "Bash(pnpm add:*)",
      "Bash(docker:*)"
    ],
    "deny": [
      "Read(./.env)",
      "Read(./.env.local)",
      "Read(./.env.production)",
      "Bash(rm -rf:*)",
      "Bash(git push --force:*)",
      "Bash(git reset --hard:*)",
      "Bash(npx prisma migrate reset:*)",
      "Bash(pnpm prisma migrate reset:*)"
    ]
  },
  "hooks": {
    "PostToolUse": [
      {
        "matcher": "Edit|Write|MultiEdit",
        "hooks": [
          {
            "type": "command",
            "command": "node \"$CLAUDE_PROJECT_DIR/.claude/hooks/format.cjs\""
          }
        ]
      }
    ]
  }
}
EOF

cat > .claude/hooks/format.cjs <<'EOF'
// Formate automatiquement chaque fichier modifié par Claude (Prettier).
// Silencieux en cas d'erreur : ne bloque jamais Claude.
const { execSync } = require('child_process');
let input = '';
process.stdin.on('data', (c) => (input += c));
process.stdin.on('end', () => {
  try {
    const file = JSON.parse(input)?.tool_input?.file_path;
    if (file && /\.(ts|tsx|js|mjs|cjs|html|scss|css|json|md|prisma)$/.test(file) && !file.endsWith('.prisma')) {
      execSync(`npx --no-install prettier --write "${file}"`, { stdio: 'ignore' });
    }
    if (file && file.endsWith('.prisma')) {
      execSync('npx --no-install prisma format', { stdio: 'ignore' });
    }
  } catch (_) {}
  process.exit(0);
});
EOF

# -----------------------------------------------------------------------------
# Serveurs MCP du projet
# -----------------------------------------------------------------------------
backup .mcp.json
cat > .mcp.json <<'EOF'
{
  "mcpServers": {
    "playwright": {
      "command": "npx",
      "args": ["-y", "@playwright/mcp@latest"]
    },
    "context7": {
      "command": "npx",
      "args": ["-y", "@upstash/context7-mcp"]
    },
    "figma": {
      "type": "http",
      "url": "https://mcp.figma.com/mcp"
    }
  }
}
EOF

# -----------------------------------------------------------------------------
# Skills (chargées automatiquement quand elles sont pertinentes)
# -----------------------------------------------------------------------------
cat > .claude/skills/weboria-design/SKILL.md <<'EOF'
---
name: weboria-design
description: Design system et maquettes de Weboria. À utiliser dès qu'on crée ou modifie un écran, un composant visuel, un e-mail ou un template de site client.
---

# Design system Weboria

## Source de vérité
- Maquettes : `design/maquettes/<Écran>.html`. Les lire (HTML) avant de coder l'écran :
  couleurs, espacements, tailles et textes exacts y sont.
- Correspondance : Main=landing, Connexion, Onb1Metier…Onb6Succes, AppAccueil, AppProspects
  (kanban), AppProspectsListe (liste + fiche), AppVisibilite, AppMonSite, AppConseils,
  AppAbonnement, AppParametres, MobileAccueil, MobileProspects, MobileFiche, EmailDemande,
  EmailRapport, DesignSystem.

## Tokens (à définir dans Tailwind, jamais de hex en dur dans les composants)
- primary #0E7C66, primary-dark #0A5C4C, primary-soft #E2F3EE
- accent #F59E0B (boutons d'appel des sites clients), accent-soft #FEF3C7
- ink #0F172A, ink-2 #334155, muted #5B6472, faint #737C88
- line #E4E6E1, surface #FFFFFF, background #F5F6F2
- Statuts prospects : nouveau #2563EB, à rappeler #D97706, devis envoyé #7C3AED,
  gagné #0E7C66, perdu #94A3B8 ; erreur #DC2626 ; succès #16A34A
- Site client (template Moderne) : fond héros #0B3B33
- Polices : « Bricolage Grotesque » (titres, chiffres clés), « Figtree » (texte).
- Rayons : 8 px (petits contrôles), 10 px (boutons, champs), 14 px (cartes), 16-18 px (blocs).
- Espacements par pas de 4 px. Icônes : lucide (trait 2 px).

## Composants de base (libs/ui)
Button (primary, secondary, dark, accent, ghost, danger ; sm, md, lg), Badge (+ StatusBadge),
Card, KpiCard (valeur, variation, mini-barres), Input, Select, Textarea, Toggle,
SegmentedControl, Avatar (initiales), IconTile, Sidebar, TopBar, PageHeader,
LeadRow, ProspectCard (kanban), DataTable, Drawer, Timeline, ProgressBar, EmptyState.

## Règles
- Accessibilité : vrais <button>/<a>, labels sur les champs, aria-label sur les boutons
  icône, contraste AA, cibles tactiles ≥ 44 px sur mobile.
- Responsive : le dashboard doit fonctionner sur mobile (voir maquettes Mobile*).
- Pas d'emoji dans l'interface. Textes en français, sentence case.
- Vérification visuelle : utiliser l'agent `ui-verifier` (Playwright) en fin d'écran.
EOF

cat > .claude/skills/angular-conventions/SKILL.md <<'EOF'
---
name: angular-conventions
description: Conventions Angular du projet (dashboard et sites). À utiliser pour tout code dans apps/dashboard, apps/sites ou libs/ui.
---

# Conventions Angular

- Angular récent uniquement : composants **standalone**, **signals** (`signal`, `computed`,
  `effect`, `input()`, `output()`, `model()`), nouveau control flow (`@if`, `@for` avec
  `track`, `@switch`, `@defer`). Jamais de NgModule, jamais de `*ngIf`/`*ngFor`.
- `inject()` plutôt que l'injection par constructeur.
- `ChangeDetectionStrategy.OnPush` sur tous les composants.
- Formulaires : Reactive Forms typés.
- HTTP : services par domaine (`LeadsApi`, `SitesApi`…) qui retournent des types de
  `libs/shared/types`. État d'écran en signals ; `resource`/`httpResource` si disponible.
- Routing : lazy loading par fonctionnalité (`loadComponent`/`loadChildren`), guards
  fonctionnels.
- Style : Tailwind + composants `libs/ui` (spartan/ui). Pas de CSS global hors tokens.
- Graphiques : ngx-echarts.
- apps/sites (SSR) : aucun accès à `window`/`document` sans `isPlatformBrowser` ou
  `afterNextRender`. Le domaine demandé est lu côté serveur (token REQUEST) ; le contenu
  du site vient de l'API interne ; poser `Cache-Control: public, s-maxage=…,
  stale-while-revalidate=…`. Poids JS minimal : les sites doivent être très légers.
- Tests : composants avec Angular Testing Library ou TestBed, services avec HttpTestingController.
EOF

cat > .claude/skills/nestjs-conventions/SKILL.md <<'EOF'
---
name: nestjs-conventions
description: Conventions NestJS du projet (API et worker). À utiliser pour tout code dans apps/api ou apps/worker.
---

# Conventions NestJS

- Un module par domaine fonctionnel : auth, users, sites, content, leads, analytics,
  domains, billing, ai, notifications, advice, gdpr. Controller fin, logique dans le service.
- DTO avec `class-validator`/`class-transformer`, `ValidationPipe` global
  (`whitelist: true, forbidNonWhitelisted: true, transform: true`). Types partagés exposés
  via `libs/shared/types`.
- Prisma via un `PrismaService` unique. Toute table métier filtrée par `siteId`
  (skill `multi-tenant-securite`).
- Config : `@nestjs/config` avec schéma de validation au démarrage (fail fast).
- Erreurs : exceptions HTTP Nest, filtre global, jamais de stack trace renvoyée au client.
- Files BullMQ via `@nestjs/bullmq` : l'API **enfile**, le worker **traite**. Jobs
  idempotents, retries avec backoff, nom de file = domaine (`notifications`, `ai`,
  `analytics`, `reports`, `google-sync`).
- Tâches planifiées : `@nestjs/schedule` dans le worker uniquement.
- Sécurité : Helmet, CORS strict (origine du dashboard), rate limiting `@nestjs/throttler`
  (surtout sur ingestion analytics, formulaires et auth).
- Webhooks (Stripe) : corps brut + vérification de signature, traitement idempotent.
- Documentation : Swagger (`@nestjs/swagger`) sur `/docs` en dev.
- Tests : unitaires sur les services (Prisma mocké), e2e avec supertest sur une base de test.
EOF

cat > .claude/skills/multi-tenant-securite/SKILL.md <<'EOF'
---
name: multi-tenant-securite
description: Règles d'isolation des données entre clients et de sécurité. À utiliser pour toute requête en base, tout endpoint, tout job et toute revue de code.
---

# Isolation multi-tenant et sécurité

## Isolation
- Chaque table métier a `siteId` (index composite commençant par `siteId`).
- Le `siteId` vient du contexte authentifié (guard `SiteAccessGuard` qui vérifie que
  l'utilisateur est membre du site), JAMAIS d'un paramètre du body.
- Accès Prisma via des repositories/services qui exigent `siteId` en paramètre.
  Option : extension Prisma client qui refuse `findMany/update/delete` sans `siteId`.
- Endpoints publics des sites (formulaire, analytics) : le site est résolu depuis le
  domaine (Host) côté serveur, jamais depuis un champ envoyé par le navigateur.
- Tests e2e obligatoires : un utilisateur du site A ne peut ni lire ni modifier le site B.

## Sécurité
- Mots de passe : argon2. Sessions/JWT en cookie httpOnly, Secure, SameSite=Lax.
- Formulaires publics : Cloudflare Turnstile + rate limiting + taille max.
- Contenu généré par l'IA ou saisi par le client : validé par Zod, échappé au rendu,
  jamais de HTML brut injecté.
- Endpoint `ask` de Caddy (on-demand TLS) : ne répond 200 que pour un domaine vérifié
  et actif en base.
- RGPD : prospects supprimés après la durée de conservation du site ; export et
  suppression de compte complets ; aucune IP en clair dans les statistiques.
EOF

# -----------------------------------------------------------------------------
# Subagents
# -----------------------------------------------------------------------------
cat > .claude/agents/architect.md <<'EOF'
---
name: architect
description: Relit un plan ou une architecture avant de coder (découpage Nx, modules Nest, schéma Prisma, flux asynchrones). À utiliser au début d'une étape complexe ou avant une décision structurante.
tools: Read, Grep, Glob
model: inherit
---
Tu es un architecte logiciel exigeant qui relit les plans de Weboria (Angular + NestJS +
Prisma/PostgreSQL + BullMQ, monorepo Nx, multi-tenant).
Vérifie : respect des principes de CLAUDE.md, isolation par siteId, frontières entre
apps et libs, ce qui doit être asynchrone, impacts sur le cache des sites clients,
index et volumétrie en base, points de défaillance. Réponds par : risques classés par
gravité, puis corrections concrètes. Sois bref et direct ; pas de réécriture complète.
EOF

cat > .claude/agents/code-reviewer.md <<'EOF'
---
name: code-reviewer
description: Revue de code après une étape (sécurité, isolation multi-tenant, qualité, tests). À utiliser avant chaque commit important ou à la fin d'une étape.
tools: Read, Grep, Glob, Bash
model: inherit
---
Tu fais la revue du diff courant (`git diff` et `git diff --staged`).
Priorités, dans l'ordre :
1. Fuites entre clients : requête sans filtre siteId, siteId venant du body, endpoint
   public qui fait confiance au navigateur.
2. Sécurité : injection, XSS dans les templates de sites, secrets en dur, validation
   manquante, webhooks non vérifiés.
3. Bugs et cas limites, erreurs non gérées, jobs non idempotents.
4. Conventions Angular/Nest du projet, duplication de composants de libs/ui.
5. Tests manquants sur la logique critique.
Liste chaque problème avec fichier:ligne, gravité (bloquant / important / mineur) et
correction proposée. Ne modifie aucun fichier.
EOF

cat > .claude/agents/ui-verifier.md <<'EOF'
---
name: ui-verifier
description: Compare un écran développé avec sa maquette HTML grâce à Playwright et liste les écarts visuels. À utiliser à la fin de chaque écran.
model: inherit
---
Tu vérifies qu'un écran implémenté correspond à sa maquette.
1. Ouvre la maquette `design/maquettes/<Écran>.html` (file://) avec Playwright en
   1440x900 (ou 390x844 pour les écrans Mobile*), capture d'écran.
2. Ouvre la page correspondante de l'app en local (demande l'URL si elle n'est pas donnée),
   même taille, capture.
3. Compare : structure, hiérarchie, couleurs, typographie, espacements, textes, états.
4. Vérifie aussi en 390 px de large que la page reste utilisable.
Rends une liste d'écarts classés (majeur / mineur) avec la correction attendue.
Ne modifie aucun fichier.
EOF

cat > .claude/agents/test-writer.md <<'EOF'
---
name: test-writer
description: Écrit les tests manquants (unitaires et e2e) pour le code d'une étape, en priorité l'isolation multi-tenant et la logique métier. À utiliser après l'implémentation d'une fonctionnalité.
model: inherit
---
Tu écris des tests pour le code récemment modifié de Weboria.
Priorités : isolation entre sites (e2e), logique des services Nest, jobs BullMQ
(idempotence), validation Zod du contenu, composants Angular critiques.
Utilise les outils déjà présents dans le repo (Jest/Vitest, supertest, Testing Library).
Lance les tests, corrige les tests (pas le code métier) jusqu'à ce qu'ils passent,
et signale tout bug réel découvert au lieu de le masquer.
EOF

# -----------------------------------------------------------------------------
# Commandes slash
# -----------------------------------------------------------------------------
cat > .claude/commands/etape.md <<'EOF'
---
description: Lance une étape du plan de construction (ex. /etape 03)
argument-hint: <numéro de l'étape, ex. 03>
---
Lis `docs/prompts/$ARGUMENTS-*.md` (le fichier dont le nom commence par $ARGUMENTS) et
exécute cette étape :
1. Résume l'objectif en 3 lignes et vérifie que les étapes précédentes sont faites
   (sinon, dis ce qui manque et arrête-toi).
2. Propose un plan court (fichiers à créer/modifier). Pour les étapes marquées
   « structurante », demande une relecture à l'agent `architect` avant de coder.
3. Implémente.
4. Lance lint, typecheck et tests des projets touchés ; corrige.
5. Pour un écran : fais vérifier par l'agent `ui-verifier`.
6. Fais relire par l'agent `code-reviewer` et corrige les points bloquants.
7. Termine par la checklist « Terminé quand » du prompt, cochée, et propose un message
   de commit.
EOF

cat > .claude/commands/verifier-ecran.md <<'EOF'
---
description: Compare un écran à sa maquette (ex. /verifier-ecran AppAccueil http://localhost:4200)
argument-hint: <NomMaquette> <url locale>
---
Utilise l'agent `ui-verifier` pour comparer la maquette `design/maquettes/` indiquée
et la page locale : $ARGUMENTS
Puis corrige les écarts majeurs et relance la vérification une fois.
EOF

cat > .claude/commands/revue.md <<'EOF'
---
description: Revue complète du travail en cours avant commit
---
Utilise l'agent `code-reviewer` sur le diff courant. Corrige les points bloquants et
importants, relance lint + typecheck + tests des projets affectés
(`pnpm nx affected -t lint typecheck test`), puis propose un message de commit
au format Conventional Commits.
EOF

cat > .claude/commands/commit.md <<'EOF'
---
description: Commit propre du travail en cours
---
Vérifie `git status` et `git diff`. Regroupe les changements en un ou plusieurs commits
cohérents au format Conventional Commits (en anglais, portée = domaine : leads, sites,
billing…). Ne pousse pas.
EOF

# -----------------------------------------------------------------------------
# Les prompts du plan de construction
# -----------------------------------------------------------------------------
cat > docs/prompts/00-initialisation.md <<'EOF'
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
EOF

cat > docs/prompts/01-schema-prisma.md <<'EOF'
# Étape 01 — Schéma de données multi-tenant (structurante)

Conçois `prisma/schema.prisma` pour tout le produit (voir les maquettes App*, Onb*) :
- User, Session (ou RefreshToken), Site (métier, template, statut, nom), SiteMember (rôle),
  SiteContent (JSON versionné : brouillon / publié, `publishedAt`), Domain (sous-domaine ou
  domaine perso, statut de vérification, dates de renouvellement), Lead (coordonnées,
  message, source, page d'arrivée, statut : NEW, TO_CALL, QUOTE_SENT, WON, LOST, montant,
  prochaine relance), LeadEvent (historique : appel, e-mail, devis envoyé, devis consulté,
  changement de statut, note), AnalyticsEvent (siteId, type, path, referrerSource,
  device, city approximative, createdAt — sans IP ni identifiant), DailyStat (agrégats par
  site et par jour), SearchQueryStat (Search Console), Subscription (plan, statut Stripe,
  période), Invoice, Advice (conseil IA : statut TODO/APPLIED/IGNORED, impact), MonthlyReport,
  NotificationSettings, Integration (Google : tokens chiffrés).
- `siteId` sur toutes les tables métier, index composites commençant par `siteId`.
- Prévois le partitionnement mensuel de AnalyticsEvent : une migration SQL manuelle
  (Prisma ne le gère pas nativement) ; explique le choix.
- Seed : l'exemple « Plomberie Martin » avec les données des maquettes (prospects Sophie
  Lambert, Karim Benali, Camille Moreau… statistiques de 30 jours, conseils, factures).
- Types correspondants exportés dans `libs/shared/types`.
Fais relire le schéma par l'agent `architect` avant la première migration.

Terminé quand : migration appliquée, seed fonctionnel, types partagés exportés, et un
court document `docs/architecture/donnees.md` explique les tables.
EOF

cat > docs/prompts/02-design-system.md <<'EOF'
# Étape 02 — Design system Angular

À partir de `design/maquettes/DesignSystem.html` et de la skill `weboria-design` :
- Configure les tokens Tailwind et les polices (Bricolage Grotesque, Figtree).
- Installe et thème spartan/ui avec ces tokens.
- Crée dans `libs/ui` tous les composants listés dans la skill, standalone, OnPush,
  avec des inputs signal, accessibles.
- Crée une page `/styleguide` dans le dashboard (dev uniquement) qui affiche chaque
  composant dans ses variantes, pour reproduire la planche DesignSystem.
Vérifie `/styleguide` contre la maquette avec `/verifier-ecran DesignSystem <url>`.

Terminé quand : tous les composants existent avec leurs variantes, la page styleguide
correspond à la maquette, et des tests basiques couvrent Button, Toggle et StatusBadge.
EOF

cat > docs/prompts/03-auth.md <<'EOF'
# Étape 03 — Authentification et accès aux sites (structurante)

API :
- Module auth : inscription e-mail + mot de passe (argon2), connexion, déconnexion,
  mot de passe oublié (e-mail via le worker), Google OAuth.
- Session en cookie httpOnly/Secure/SameSite=Lax (ou JWT court + refresh en cookie),
  justifie le choix.
- `SiteAccessGuard` + décorateur `@CurrentSite()` : résout le site actif de l'utilisateur
  (en-tête ou route) et vérifie l'appartenance. Rate limiting sur les routes d'auth.
Dashboard :
- Écran Connexion selon `design/maquettes/Connexion.html`, guard de routes, intercepteur
  HTTP (cookies, gestion 401), sélecteur de site dans la sidebar.
Tests e2e : un utilisateur ne peut pas accéder aux données d'un site dont il n'est pas membre.

Terminé quand : on se connecte avec le compte du seed, les routes protégées fonctionnent,
les tests d'isolation passent.
EOF

cat > docs/prompts/04-layout-accueil.md <<'EOF'
# Étape 04 — Layout de l'app et écran Accueil

- Layout principal : Sidebar (navigation, badge du nombre de prospects nouveaux, carte de
  formule, utilisateur) + TopBar (recherche, « Voir mon site », notifications), responsive
  (tiroir sur mobile + barre d'onglets en bas comme `MobileAccueil.html`).
- Endpoint `GET /sites/:id/dashboard?period=30d` qui renvoie en une requête : KPIs avec
  variation, série jour par jour (visites, demandes), demandes à traiter, sources, top
  recherches, entonnoir (demandes → rappelés → devis → gagnés), conseil du mois.
  Lecture depuis DailyStat et Lead uniquement (jamais depuis AnalyticsEvent brut).
- Écran Accueil identique à `AppAccueil.html` (graphique ngx-echarts, sélecteur de période).
- États de chargement (squelettes) et état vide (site sans données).

Terminé quand : l'écran correspond à la maquette en desktop et mobile, les données viennent
du seed via l'API, et le bouton « Appeler » ouvre `tel:`.
EOF

cat > docs/prompts/05-prospects.md <<'EOF'
# Étape 05 — Prospects (mini-CRM)

API module leads : liste paginée et filtrable (statut, source, recherche texte), détail
avec historique, création manuelle, changement de statut (crée un LeadEvent), montant du
devis, date de relance, note, suppression (RGPD), export CSV. Compteurs par statut.
Dashboard :
- Vue Kanban (`AppProspects.html`) avec glisser-déposer entre colonnes (Angular CDK
  drag-drop), mise à jour optimiste et retour arrière en cas d'erreur.
- Vue Liste + tiroir de fiche (`AppProspectsListe.html`) : actions Appeler (tel:),
  E-mail (mailto:), SMS (sms:), marquer gagné, historique, note enregistrée automatiquement.
- Indicateurs en haut (devis en cours, taux de conversion, délai moyen de rappel).
- Version mobile selon `MobileProspects.html` et `MobileFiche.html`.

Terminé quand : les deux vues correspondent aux maquettes, le drag & drop persiste, l'export
CSV fonctionne et les tests d'isolation couvrent le module leads.
EOF

cat > docs/prompts/06-sites-clients.md <<'EOF'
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
EOF

cat > docs/prompts/07-formulaire-notifications.md <<'EOF'
# Étape 07 — Formulaire des sites, prospects et notifications

- Formulaire de devis/contact sur les sites clients : champs, case « urgent »,
  Cloudflare Turnstile, rate limiting, site résolu depuis le Host côté serveur.
- `POST /public/leads` crée le Lead (source et page d'arrivée incluses) puis enfile un job
  `notifications`.
- Clic sur le bouton d'appel des sites : événement `call_click` (analytics).
- Worker : e-mail « Nouvelle demande » (Resend + React Email ou MJML, fidèle à
  `EmailDemande.html`), SMS Brevo si urgent et activé, relance si non traité après le délai
  choisi. Jobs idempotents, retries.
- Paramètres de notification respectés (voir `AppParametres.html`).
En local, les e-mails partent vers Mailpit.

Terminé quand : envoyer le formulaire crée le prospect, l'e-mail arrive dans Mailpit, le
SMS est simulé en local, et la relance se déclenche.
EOF

cat > docs/prompts/08-analytics.md <<'EOF'
# Étape 08 — Statistiques sans cookies et écran Visibilité (structurante)

- Script de mesure minuscule (< 1 ko) injecté dans les sites : page vue, clic sur appel,
  envoi de formulaire. `navigator.sendBeacon`, pas de cookie, pas d'identifiant.
- `POST /public/collect` : très léger, valide, déduit la source (Google, Maps, réseaux,
  direct) et l'appareil, ville approximative sans stocker l'IP, puis enfile en lot
  (le worker écrit dans AnalyticsEvent partitionné). Rate limiting.
- Worker : agrégation en DailyStat toutes les heures + consolidation nocturne.
- Intégration Google Search Console (OAuth, synchro quotidienne en job) → SearchQueryStat.
- Écran Visibilité selon `AppVisibilite.html`.
- Test de charge simple (autocannon ou k6) sur `/public/collect` : documente le débit.

Terminé quand : naviguer sur un site local fait évoluer l'écran Visibilité après
agrégation, et aucune donnée personnelle n'est stockée.
EOF

cat > docs/prompts/09-editeur-site.md <<'EOF'
# Étape 09 — Éditeur « Mon site »

Écran selon `AppMonSite.html` :
- Liste des sections (réordonnables, activables), panneau identité et coordonnées,
  couleur principale, modèle.
- Aperçu en direct dans une iframe qui charge `apps/sites` en mode prévisualisation
  (jeton signé, contenu brouillon, pas de cache), bascule ordinateur/mobile.
- Édition des textes d'une section et changement de photos (upload vers S3 par URL
  présignée, redimensionnement par un job).
- Brouillon enregistré automatiquement ; « Publier » valide avec Zod, crée une version,
  invalide le cache. Historique des versions avec restauration.
- Badges d'état : en ligne, SSL, dernière publication, modifications non publiées.

Terminé quand : une modification publiée apparaît sur le site client en moins de
quelques secondes, et une version précédente peut être restaurée.
EOF

cat > docs/prompts/10-onboarding-ia.md <<'EOF'
# Étape 10 — Inscription en 6 étapes et génération IA

Écrans `Onb1Metier` à `Onb6Succes` :
- Assistant multi-étapes avec état conservé (reprise possible), validations par étape.
- Catalogue des métiers (données en base ou fichier de config) avec leurs sections par
  défaut.
- Étape Activité : appel à l'API qui enfile un job `ai`. Le worker appelle l'API Claude
  (SDK officiel Anthropic, modèle lu dans ANTHROPIC_MODEL) avec un prompt système par
  métier, sortie JSON conforme au schéma Zod du contenu, validation stricte, jusqu'à 2
  nouvelles tentatives en cas de JSON invalide. Le front suit l'avancement (SSE ou polling)
  et affiche l'aperçu comme dans la maquette.
- Étape Style : modèle, couleur, typographie, logo (upload).
- Étapes Domaine et Formule : voir étapes 11 et 12 (brancher dessus, maquettes Onb4, Onb5).
- Succès : checklist réelle (site publié, domaine, SSL, sitemap).
Aucune clé d'API côté front. Journalise le coût (tokens) par génération.

Terminé quand : un nouvel utilisateur va de l'inscription à un site en ligne sur
sous-domaine, avec des textes générés cohérents avec son métier.
EOF

cat > docs/prompts/11-stripe.md <<'EOF'
# Étape 11 — Abonnements Stripe

- Produits et prix Stripe pour Essentiel, Pro, Premium (mensuel et annuel), créés par un
  script idempotent.
- Checkout lors de l'étape Formule de l'inscription, portail client pour changer de
  formule, moyen de paiement, factures, résiliation.
- Webhooks (corps brut, signature vérifiée, idempotence) : création/mise à jour/fin
  d'abonnement, paiement réussi/échoué, factures → Subscription et Invoice en base.
- Droits par formule (feature flags côté API ET dashboard) : ex. module prospects et
  conseils IA réservés à Pro et plus.
- Paiement échoué : bandeau dans le dashboard, e-mail, période de grâce, puis site mis
  en pause (page propre, jamais d'erreur).
- Écran Abonnement selon `AppAbonnement.html`.
Tests avec Stripe CLI (`stripe listen`) documentés dans le README.

Terminé quand : souscrire, changer de formule et résilier fonctionnent de bout en bout en
mode test, et les droits suivent la formule.
EOF

cat > docs/prompts/12-domaines.md <<'EOF'
# Étape 12 — Sous-domaines, domaines personnalisés et HTTPS (structurante)

- Sous-domaine automatique `<slug>.<SITES_BASE_DOMAIN>` à la création du site.
- Recherche et achat de domaine via l'API OVHcloud (disponibilité, prix, commande,
  renouvellement automatique), dans un module `domains` + jobs. Mode « bac à sable »
  en développement (aucun achat réel).
- Connexion d'un domaine existant : instructions DNS affichées, vérification périodique
  par job, statut dans l'interface.
- Endpoint interne `GET /internal/domains/check?domain=` pour Caddy on-demand TLS
  (200 seulement si domaine vérifié et actif).
- `infra/caddy/Caddyfile` : on-demand TLS avec `ask`, reverse proxy vers apps/sites,
  redirection www → apex. Documente le déploiement.
- Écran Onb4Domaine et carte « Nom de domaine » de l'écran Abonnement.

Terminé quand : un domaine connecté obtient automatiquement son certificat en préproduction,
et un domaine non enregistré est refusé par l'endpoint `ask`.
EOF

cat > docs/prompts/13-conseils-rapports.md <<'EOF'
# Étape 13 — Conseils IA et rapport mensuel

- Job mensuel (1er du mois) par site : rassemble les agrégats (DailyStat, SearchQueryStat,
  prospects, avis), appelle Claude avec une sortie JSON validée : résumé, points forts,
  3 conseils (titre, explication, effet attendu, action liée à un écran). Données
  anonymisées : jamais les coordonnées des prospects dans le prompt.
- Enregistre MonthlyReport et Advice ; e-mail selon `EmailRapport.html`.
- Détection ponctuelle (hebdomadaire) : nouvelle recherche fréquente sans section
  correspondante, avis sans réponse, délai de rappel qui se dégrade.
- Écran Conseils IA selon `AppConseils.html` : filtres À faire / Appliqués / Ignorés,
  actions qui mènent au bon écran, historique des rapports.
- Brouillon de réponse à un avis Google (si l'intégration Business Profile est active).

Terminé quand : le job lancé à la main produit un rapport cohérent pour le site du seed,
l'e-mail arrive dans Mailpit et les conseils s'affichent.
EOF

cat > docs/prompts/14-parametres-rgpd.md <<'EOF'
# Étape 14 — Paramètres et RGPD

Écran selon `AppParametres.html` (onglets Entreprise, Notifications, Données et RGPD, Accès) :
- Préférences de notification appliquées par le worker.
- Durée de conservation des prospects + job quotidien de purge.
- Export complet des données (job qui produit une archive CSV/JSON, lien de
  téléchargement temporaire envoyé par e-mail).
- Suppression de compte : confirmation forte, résiliation Stripe, suppression des données
  et des fichiers S3, mise hors ligne du site.
- Accès : inviter un collaborateur sur un site (rôle).
- Registre des traitements et page de confidentialité de Weboria (modèles à relire par
  un juriste, signalés comme tels).

Terminé quand : purge, export et suppression sont testés de bout en bout.
EOF

cat > docs/prompts/15-landing.md <<'EOF'
# Étape 15 — Landing page

Landing de Weboria selon `design/maquettes/Main.html`, rendue en SSR (dans `apps/sites`
pour le domaine principal, ou app dédiée : propose le meilleur choix).
- Toutes les sections de la maquette, liens vers l'inscription et la connexion.
- Les chiffres marketing « [NOMBRE] » restent des variables de config, pas des valeurs
  inventées.
- SEO complet, Lighthouse > 95, Open Graph, sitemap.
- Pages légales, CGV (modèles à faire relire).

Terminé quand : la landing correspond à la maquette en desktop et mobile et le parcours
landing → inscription → site en ligne fonctionne.
EOF

cat > docs/prompts/16-deploiement.md <<'EOF'
# Étape 16 — Déploiement et exploitation (structurante)

- Dockerfiles multi-étapes pour api, worker, sites, dashboard (servi statiquement).
- Déploiement Coolify sur Hetzner : services, variables, healthchecks, migrations Prisma
  au déploiement.
- Caddy devant `apps/sites` (on-demand TLS) ; CDN devant les sites (Cloudflare ou Bunny)
  avec purge par API.
- PgBouncer devant PostgreSQL ; sauvegardes automatiques chiffrées vers un stockage
  objet + procédure de restauration testée.
- Sentry (api, worker, dashboard, sites), logs structurés (pino), healthchecks, alertes.
- Stockage S3 Hetzner Object Storage pour les images.
- Document `docs/exploitation.md` : déployer, restaurer, faire tourner une clé, ajouter
  une instance, et quand passer à l'étape de montée en charge suivante.

Terminé quand : la préproduction tourne, un déploiement se fait en une action, et une
restauration de sauvegarde a été testée.
EOF

cat > docs/prompts/17-audit-final.md <<'EOF'
# Étape 17 — Audit final avant les premiers clients

- Agent `code-reviewer` sur l'ensemble des modules sensibles (auth, leads, public,
  billing, domains).
- Agent `test-writer` : couverture des parcours critiques + e2e Playwright du parcours
  complet (inscription → site en ligne → formulaire → prospect → notification).
- Vérification RGPD (checklist), accessibilité (axe) sur les écrans principaux,
  Lighthouse sur les sites.
- Test de charge sur les sites (via le CDN) et sur `/public/collect`.
- Liste priorisée de ce qui reste avant la mise en production.

Terminé quand : aucun point bloquant ouvert et le rapport d'audit est dans `docs/audit.md`.
EOF

# -----------------------------------------------------------------------------
# .gitignore
# -----------------------------------------------------------------------------
touch .gitignore
for line in ".env" ".env.local" ".env.production" ".claude/settings.local.json" "node_modules/" "dist/" ".nx/cache"; do
  grep -qxF "$line" .gitignore || echo "$line" >> .gitignore
done

echo ""
echo "✔ Configuration terminée."
echo ""
echo "Créé :"
echo "  CLAUDE.md                      mémoire du projet"
echo "  .claude/settings.json          permissions + formatage automatique"
echo "  .claude/skills/                design, Angular, NestJS, multi-tenant"
echo "  .claude/agents/                architect, code-reviewer, ui-verifier, test-writer"
echo "  .claude/commands/              /etape, /verifier-ecran, /revue, /commit"
echo "  .mcp.json                      Playwright, Context7, Figma"
echo "  docs/prompts/                  18 étapes (00 à 17)"
echo ""
echo "Ensuite :"
echo "  1. git init (si ce n'est pas déjà fait)"
echo "  2. claude"
echo "  3. /etape 00"
