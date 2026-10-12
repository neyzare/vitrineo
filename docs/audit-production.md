# Audit avant la mise en production

Audit du 11 octobre 2026, sur la branche `feat/27-rendez-vous` (qui contient les modèles par
formule, les pages par ville et la prise de rendez-vous). Il reprend la liste de l'audit de
l'étape 17 (`docs/audit.md`) en vérifiant chaque point dans le code actuel, et couvre ce qui a
été ajouté depuis.

Méthode : relecture du code (isolation des données, droits, secrets, paiement, rendu des
sites, RGPD, exploitation), `pnpm audit --prod`, recherche automatique des requêtes Prisma sans
filtre `siteId`, contrôle des gardes de chaque contrôleur.

**Verdict : pas prêt pour des clients payants.** Sept points bloquants dans le code (dont deux
introduits par les dernières fonctionnalités), et les textes juridiques à faire valider. Aucun
n'est long à corriger : compter quelques jours de développement, en parallèle des démarches
juridiques et de la mise en place de l'infrastructure.

## 1. Bloquants

À corriger avant le premier client payant. Chaque point : une branche `fix/`, avec son test.

| #   | Problème | Où | Correctif |
| --- | -------- | -- | --------- |
| B1  | **Déni de service du rendu des sites** : faille connue d'`@angular/router` (SSR, URL numérique), sur le serveur public des sites. | `package.json` (Angular `~22.1.0`) | Passer Angular en 22.2.x (`@angular/router` corrigé à partir de 22.2.0). |
| B2  | **Jeton d'annulation des rendez-vous dans les journaux et Sentry** : il est dans le chemin (`/rendez-vous/annuler/<jeton>`) ; `sanitizeUrl` ne masque que `/apercu/…`, Caddy ne masque que `?token=`. Quiconque lit Sentry peut annuler le rendez-vous d'un client. | `libs/server/observability/src/lib/logging.ts`, `infra/caddy/Caddyfile` | Masquer `/rendez-vous/annuler/[masqué]` comme l'aperçu ; test dans `logging.spec`. |
| B3  | **Recherches de prospects en clair dans les journaux et Sentry** (`?q=Dupont`, un numéro de téléphone) : données personnelles. | `libs/server/observability/src/lib/logging.ts` (`SECRET_PARAMS`) | Ne garder que les paramètres connus, ou masquer `q` ; test. |
| B4  | **Un collaborateur peut exporter et supprimer tous les prospects**, alors que l'invitation promet « sans accès […] aux données ». | `apps/api/src/leads/leads.controller.ts` (`GET export.csv`, `DELETE :leadId`) | `@SiteRoles('OWNER')` sur l'export et la suppression ; test e2e collaborateur → 403. |
| B5  | **Abonnement en double débité sans remboursement** : si le remboursement échoue, le rejeu voit l'abonnement déjà résilié et saute toute l'étape, sans alerte. | `apps/worker/src/billing/stripe-sync.service.ts` (`if (!ENDED.includes(data.status)) cancelDuplicate`) | Sortir le remboursement de cette condition (la clé d'idempotence existe) ; test « remboursement en échec puis rejeu ». |
| B6  | **Domaine inclus obtenable à répétition** : le code de transfert est donné dès l'achat, et un domaine transféré libère le droit de la formule. Un abonné peut faire payer un domaine à Vitrio chaque semaine. | `apps/api/src/domains/domains.service.ts` (`transferCode`), `libs/server/domains/src/lib/purchase.ts` (`INCLUDED_DOMAIN_HELD`) | Un domaine inclus par période de 12 mois (garder la trace des domaines transférés) ; code de transfert après un délai ou à la résiliation. |
| B7  | **Connexion d'un client bloquée par un tiers** : 11 mauvais mots de passe sur une adresse publique bloquent aussi le bon mot de passe pendant 15 minutes, indéfiniment. | `apps/api/src/auth/auth.service.ts` (`loginFailureKey(dto.email)`) | Compter par couple e-mail et réseau IP, avec un plafond par e-mail plus haut. |

## 2. Juridique (bloquant, hors code)

- **Relecture par un juriste** des CGV, de la politique de confidentialité et des mentions
  légales (`libs/shared/types/src/lib/legal.ts`) : 22 mentions entre crochets restent à remplir
  (raison sociale, SIREN, adresse, hébergeur, tribunal compétent, durées de conservation,
  montant du domaine inclus…). `LEGAL_DOCUMENTS_REVIEWED=true` seulement après.
- **CGV à mettre à jour** : elles disent « sans engagement de durée, résiliable à tout moment »
  (abonnements annuels à venir) et annoncent les pages par ville et la prise de rendez-vous
  « à venir » (désormais livrées).
- **Accord de sous-traitance** (article 28 du RGPD) à annexer aux CGV : Vitrio traite les
  données des prospects et des clients des indépendants.
- **Registre des traitements** (`docs/legal/registre-des-traitements.md`) à compléter : prise
  de rendez-vous (nom, téléphone, e-mail, date ; e-mails de confirmation et de rappel) et envoi
  des données de l'entreprise à l'IA pour les pages par ville.
- **Procédure de violation de données** écrite (qui fait quoi, notification CNIL sous 72 h).

## 3. Importants

Avant l'ouverture au public ; acceptables pour quelques clients pilotes prévenus.

| #   | Problème | Où | Correctif |
| --- | -------- | -- | --------- |
| I1  | **En-têtes de sécurité absents des sites clients** (ni `nosniff`, ni HSTS, ni `frame-ancestors` : formulaire de devis affichable dans un cadre). Le dashboard a des en-têtes mais pas de CSP. | `apps/sites/src/server.ts`, `infra/static/dashboard.Caddyfile` | `nosniff`, `Referrer-Policy`, `frame-ancestors 'self'` sur les sites ; HSTS côté Caddy ; CSP stricte sur le dashboard. |
| I2  | **Export des données incomplet** : ni les rendez-vous ni les réglages de réservation n'y figurent (droit à la portabilité). | `apps/worker/src/privacy/data-export.service.ts` | Ajouter les rendez-vous (avec leur prospect) et les réglages ; test dans `privacy.spec`. |
| I3  | **Adresse e-mail jamais vérifiée à l'inscription** : un compte peut être créé avec l'adresse d'un tiers, qui recevra ensuite les notifications. | `apps/api/src/auth/auth.service.ts` (`emailVerifiedAt` posé seulement à la réinitialisation) | Confirmation par e-mail avant d'envoyer les notifications. |
| I4  | **Calendrier remplissable par de fausses réservations** : 30 réservations par heure et par site acceptées, avec une adresse e-mail non vérifiée. Un concurrent peut bloquer l'agenda d'un indépendant. | `apps/api/src/internal-sites/site-appointments.service.ts` | Abaisser la limite par site, alerter le professionnel au-delà d'un seuil, ou confirmation par e-mail avant de bloquer le créneau. |
| I5  | **Page `/rendez-vous` sans limite de débit** : jamais mise en cache, chaque vue interroge l'API et la base. | `apps/api/src/internal-sites/site-appointments.service.ts` (`availability`) | Limite par IP (comme le formulaire) ; cache Redis de quelques secondes des créneaux par site. |
| I6  | **Pas de plafond global de coût pour les pages par ville** : 5 rédactions par jour et par site, mais pas de coupe-circuit global (l'inscription en a un, `AI_DAILY_GENERATION_LIMIT`). | `apps/api/src/city-pages/city-pages.service.ts` | Plafond quotidien global, comme à l'inscription ; plafond de dépense sur le compte Anthropic. |
| I7  | Points de l'audit de l'étape 17 non revérifiés ici, à reprendre : notification d'un prospect perdue si Redis tombe (`site-leads.service.ts`), suppression du compte sans nouvelle authentification (`gdpr.controller.ts`), session de paiement expirée sur un double clic (`billing.service.ts`). | `docs/audit.md`, section 7 (P2) | Voir `docs/audit.md`. |

## 4. Hygiène

- **Le dépôt est dans un dossier synchronisé par iCloud** (Bureau) : la synchronisation crée
  des copies « … 2 » partout, y compris `.git/index 2`, `prisma/migrations 2` et
  `apps/sites/public/site 2.js` (qui fait échouer le lint de `apps/sites` en local). Risque de
  corruption du dépôt git. Déplacer le projet hors d'iCloud (par exemple `~/dev/vitrineo`),
  puis supprimer les copies.
- **Dépendances de build vulnérables** (plugins Sentry, CLI Prisma : `shell-quote`, `braces`,
  `sharp`, `mysql2`…) : non exécutées en production, à mettre à jour à l'occasion.
- **Rechargement de l'API en développement** : le serveur de dev ne recompile pas après une
  modification. Probablement lié à la synchronisation iCloud ; à revoir après le déplacement.

## 5. Vérifié, sans problème

- Session exigée partout par défaut (`SessionGuard` global), routes publiques explicites.
- Toutes les routes `sites/:siteId` passent par `SiteAccessGuard` ; droits des formules par
  `FeatureGuard` (pages par ville, rendez-vous, modèles et styles vérifiés côté serveur).
- Requêtes Prisma : aucune requête métier sans filtre `siteId` (les cas signalés par la
  recherche automatique filtrent par une variable ou sont des tâches globales légitimes).
- API interne : jeton obligatoire et `/api/internal/*` bloqué par Caddy depuis l'extérieur.
- Webhook Stripe : signature vérifiée sur le corps brut.
- Cookies de session `HttpOnly`, `Secure` en production, `SameSite=Lax` ; contrôle d'origine
  des requêtes.
- Aucun SQL brut non paramétré ; aucune injection HTML (Angular échappe, une seule exception
  maîtrisée pour l'URL de l'aperçu).
- Envois de photos : taille et type bornés par la politique S3 présignée.
- Réservation : verrou par site contre les doubles réservations, heures de Paris correctes
  (heure d'été), jeton d'annulation stocké haché et limité au site émetteur.
- Conteneurs `api`, `worker` et `sites` sans droits root ; variables d'environnement validées
  au démarrage (secrets de développement refusés en production).
- Journaux d'accès Caddy désactivés (aucune IP conservée), IP retirées des événements Sentry.

## 6. Plan d'action

1. **Développement** (quelques jours) : B1 à B7, puis I1, I2, I5. Une branche `fix/` par point.
2. **En parallèle** : juriste (section 2), fournisseur d'e-mails avec SPF, DKIM et DMARC,
   compte Stripe en mode live, validation de l'application Google, serveurs et sauvegardes
   (`docs/exploitation.md`).
3. **Préproduction** : parcours complet avec de vrais services (paiement, domaine, e-mails de
   rendez-vous), test de restauration d'une sauvegarde, test de retour en arrière, Lighthouse.
4. **Ouverture à 3 à 5 clients pilotes**, puis I3, I4, I6, I7 avant l'ouverture au public.

## 7. Suivi des corrections (12 octobre 2026)

Chaque point est corrigé dans sa propre branche, avec ses tests, à partir de
`feat/27-rendez-vous`. Fusion d'essai de toutes les branches : aucun conflit, lint, typecheck et
tests des 16 projets, 151 tests e2e de l'API, 9 tests d'intégration du worker et build des 5
applications au vert.

| Point | Branche | Correctif |
| ----- | ------- | --------- |
| B1 | `fix/angular-ssr-dos` | Angular 22.2.2 (faille SSR du routeur corrigée), plugin de test Analog 2.8. |
| B2, B3 | `fix/log-masking` | Liste blanche des paramètres d'URL journalisables (tout le reste masqué, dont `q`) ; jeton d'annulation masqué dans les journaux, Sentry et Caddy. |
| B4 | `fix/lead-export-owner-only` | Export et suppression des prospects réservés au propriétaire (API et dashboard). |
| B5 | `fix/stripe-duplicate-refund` | Remboursement retenté au rejeu, jamais deux fois (vérifié chez Stripe). |
| B6 | `fix/included-domain-once-a-year` | Un domaine inclus par 12 mois, même transféré puis retiré ; code de transfert 60 jours après l'achat ou à la fin de l'abonnement. Migration avec reprise des sites existants. |
| B7 | `fix/login-lockout` | Échecs comptés par e-mail et réseau (empreinte, jamais l'IP) ; plafond par e-mail plus haut (`LOGIN_FAILURES_LIMIT_PER_EMAIL`). |
| I1 | `fix/security-headers` | En-têtes de sécurité des sites ; CSP sûre appliquée sur le dashboard, CSP complète en observation (`Report-Only`). |
| I2 | `fix/export-appointments` | Rendez-vous et réglages de réservation dans l'export des données. |
| I3 | `fix/email-verification` | Lien de confirmation à l'inscription ; aucune donnée de prospect vers une adresse non confirmée ; bandeau et renvoi dans le dashboard. Comptes existants considérés comme confirmés. |
| I4, I5 | `fix/booking-abuse` | Limites de réservation resserrées, trois rendez-vous à venir par e-mail, limite de débit sur la page des créneaux. |
| I6 | `fix/city-pages-cost-cap` | Plafond quotidien global des rédactions de pages par ville (`CITY_PAGES_DAILY_LIMIT`). |
| I7 | `fix/lead-notification-recovery` | Date de notification sur chaque demande, rattrapage toutes les 5 minutes des demandes jamais mises en file. Dépend de `fix/email-verification`. |
| I7 | `fix/account-deletion-reauth` | Mot de passe (ou connexion Google de moins de 15 minutes) exigé pour supprimer un compte. |
| I7 | `fix/checkout-double-click` | Double clic : la page de paiement déjà ouverte pour la même demande est reprise. |

Restent hors code : la section 2 (juridique), le déplacement du dépôt hors d'iCloud (section 4),
la mise à jour des dépendances de build, et le passage de la CSP du dashboard en mode appliqué
après un parcours sans violation en préproduction. Un test e2e de l'éditeur
(`site-editor.e2e-spec.ts`, publication) et un des statistiques ont échoué une fois chacun sur
plusieurs exécutions complètes : fragilité intermittente à investiguer, sans lien établi avec ces
correctifs.
