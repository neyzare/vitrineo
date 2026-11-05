# Audit final avant les premiers clients (étape 17)

Audit du 5 octobre 2026, sur `main` après l'étape 16 (déploiement). Il couvre la relecture
des modules sensibles, le parcours critique de bout en bout, le RGPD, l'accessibilité, les
performances des sites et la tenue en charge.

**Verdict : aucun point bloquant ouvert.** Le seul bloquant trouvé (déconnexion intempestive,
voir plus bas) est corrigé dans cette branche. Restent des points importants à traiter avant
d'ouvrir aux premiers clients : liste priorisée en fin de document.

## 1. Relecture des modules sensibles

Deux relectures complètes du code (agent `code-reviewer`), sans diff : auth, leads, routes
publiques (`/demande`, `/collect`, aperçu), `internal-sites`, `site-cache`, `media`, `gdpr`,
guards communs, billing, domains, jobs du worker associés, Caddy.

Vérifié et correct :

- **Isolation multi-tenant** : `siteId` vient toujours de `SiteAccessGuard` (404 identique pour
  un site inconnu, fermé ou étranger), toutes les requêtes Prisma et le SQL brut filtrent sur
  `siteId`, les routes publiques résolvent le site depuis le Host, jamais depuis le corps.
- **Sessions** : jeton opaque de 256 bits dont seule l'empreinte est stockée, cookie `__Host-`
  HttpOnly SameSite=Lax, ancienne session révoquée à chaque connexion (pas de fixation),
  Argon2id, réinitialisation à usage unique qui révoque toutes les sessions, Google avec
  `state`, `nonce` et PKCE.
- **CSRF et entrées** : origine exacte vérifiée (seuls `/api/internal` et le webhook Stripe
  exemptés), `ValidationPipe` en liste blanche, protection contre l'injection CSV, Turnstile lié
  au hostname, champ piège.
- **Stripe** : signature vérifiée sur le corps brut, enregistrement idempotent, objets relus
  chez Stripe, verrou du site, droits par formule appliqués côté serveur, mise en ligne
  seulement avec un abonnement actif.
- **Domaines** : preuve TXT par demande et revérifiée, commande seulement après paiement, prix
  relu sous le plafond, endpoint `ask` de Caddy réservé aux domaines actifs (jeton comparé à
  temps constant).
- **Journaux** : IP, cookies, jetons et en-têtes sensibles retirés (API, sites, dashboard,
  Caddy, Sentry), sauf les exceptions listées plus bas.

Constats : aucun bloquant, 7 importants, 11 mineurs. Ils sont repris, avec les autres points
de l'audit (RGPD, préproduction, accessibilité), dans la liste priorisée de la section 7.

## 2. Parcours critique de bout en bout

Projet `apps/e2e` (Playwright, Chromium), lancé par `pnpm nx e2e e2e` (Docker requis ; la
configuration lance toujours sa propre API et son worker, avec Stripe, Claude, SMS et Sentry
neutralisés et les e-mails vers Mailpit : mise en ligne gratuite et textes par défaut, sans coût ;
elle réutilise le dashboard et les sites s'ils tournent déjà).

| Test | Résultat |
| --- | --- |
| `journey.spec.ts` : création de compte, assistant en 6 étapes (métier, activité et mentions légales, style, sous-domaine gratuit, formule, succès), visite du site en ligne, formulaire de devis, prospect visible dans `/prospects`, e-mail de notification reçu dans Mailpit | Réussi, 2 passages d'affilée |
| `a11y.spec.ts` : axe (WCAG 2 A et AA) sur 10 écrans | Réussi, aucune violation |

Le parcours a révélé le seul bloquant de l'audit, **corrigé** (`fix(auth)`, test de
non-régression dans `apps/api/e2e/rate-limit.e2e-spec.ts`) :

- `@SkipThrottle()` sans argument ne saute que le throttler nommé `default`, alors que le seul
  throttler s'appelle `auth-ip`. `GET /api/auth/me` et `/api/auth/config` étaient donc limités
  à 10 requêtes par minute et par IP, et le dashboard prend un 429 pour une absence de
  session : une dizaine de rechargements en une minute, ou plusieurs personnes derrière la
  même box, renvoyaient vers `/connexion`.

Non couvert en CI pour l'instant : le projet `e2e` demande la pile complète (4 applications),
il se lance en local ou contre la préproduction.

## 3. Accessibilité

axe (`@axe-core/playwright`, règles `wcag2a` et `wcag2aa`), après la fin des animations CSS :

| Écran | Violations |
| --- | --- |
| Connexion, création de compte | 0 |
| Inscription (étape Métier, étape Succès) | 0 |
| Accueil du dashboard, prospects, éditeur de site, paramètres | 0 |
| Site client public | 0 |
| Landing | 0 |

Rapport détaillé régénéré à chaque passage : `apps/e2e/reports/axe.json` (non versionné).
axe ne couvre qu'une partie des critères : un passage au clavier et au lecteur d'écran reste à
faire sur l'assistant d'inscription et l'éditeur.

## 4. Performances des sites (Lighthouse)

Lighthouse 13, site de démo (`plomberie-martin`) servi par le build de production
(`nx build sites`), sans CDN ni compression.

| Profil | Performance | Accessibilité | Bonnes pratiques | SEO | FCP | LCP | TBT | CLS |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| Mobile (4G lente simulée) | 98 | 100 | 100 | 100 | 1,7 s | 2,1 s | 0 ms | 0,001 |
| Ordinateur | 100 | 100 | 100 | 100 | 0,4 s | 0,5 s | 0 ms | 0,001 |

Derrière le CDN (compression, HTTP/3, proximité), les temps réels seront meilleurs. À
remesurer sur la préproduction avec un site qui a des photos.

## 5. Tenue en charge

Apple M4 (10 cœurs), un seul processus par service, Postgres 16 et Redis 7 sous Docker,
50 connexions, 15 s par mesure.

**Pages des sites, origine sans CDN** (`tools/load/sites-load.mjs`) : chaque requête est rendue
par le SSR, c'est le pire cas (le CDN n'a rien en cache).

| Page | Débit | Latence p50 / p99 | Erreurs |
| --- | --- | --- | --- |
| `/` (accueil complet) | 363 req/s | 132 ms / 222 ms | 0 |
| `/confidentialite` | 953 req/s | 50 ms / 68 ms | 0 |
| `/mentions-legales` | 950 req/s | 51 ms / 68 ms | 0 |

Les pages sont servies avec `s-maxage=86400, stale-while-revalidate=604800` : derrière le CDN,
l'origine ne voit qu'un rendu par page et par publication. Même sans CDN, un processus tient
environ 360 pages d'accueil par seconde, soit plus de 30 millions par jour, contre environ
2 millions pour 10 000 sites à 200 pages vues par jour.

**Collecte des statistiques** (`tools/load/collect-load.mjs`) :

| Mesure | Débit | Latence p50 / p99 | Erreurs |
| --- | --- | --- | --- |
| `POST /collect` (sites, réponse immédiate, relais vers l'API) | 24 300 req/s | 1 ms / 8 ms | 0 |
| `POST /api/internal/sites/collect` (API seule) | 10 100 req/s | 4 ms / 8 ms | 0 |
| Écriture par le worker (50 000 événements en file) | 3 300 événements/s | - | 0 |

Cohérent avec la mesure de l'étape 08 (docs/architecture/analytics.md).

**Via le CDN : non mesuré.** Le test à travers Cloudflare demande la zone de production ou de
préproduction. À faire sur la préproduction avant l'ouverture : vérifier `cf-cache-status: HIT`
sur une page déjà vue, puis lancer `sites-load.mjs` contre l'URL publique
(`SITES_URL=https://<slug>.<domaine de préprod> LOAD_HOST=<même hôte>`), en prévenant
Cloudflare si le volume dépasse quelques milliers de requêtes par seconde.

## 6. RGPD

| Point | État |
| --- | --- |
| Registre des traitements (article 30) | Fait, `docs/legal/registre-des-traitements.md` ; mentions entre crochets à compléter |
| Politique de confidentialité, mentions légales, CGV | Rédigées (`libs/shared/types/src/lib/legal.ts`) ; **relecture par un juriste à faire** (`LEGAL_DOCUMENTS_REVIEWED` à `false`) |
| Accord de sous-traitance (article 28) pour les données des prospects | **À rédiger** et annexer aux CGV |
| Information du prospect sous le formulaire, page de confidentialité de chaque site | Fait ; à compléter (voir `sessionStorage` ci-dessous) |
| Statistiques sans cookie, sans IP stockée, sans identifiant persistant | Fait et vérifié dans le code (empreintes HMAC pour les limites, IP masquée dans les journaux) |
| Durées de conservation et purge | Fait : purge des prospects chaque nuit selon le réglage du site, événements bruts 13 mois, exports 7 jours |
| Droits des personnes | Fait : export complet et suppression du compte en libre-service, suppression d'un prospect depuis sa fiche |
| Minimisation vers les sous-traitants | Fait : l'IA ne reçoit ni coordonnées ni données de prospects ; Sentry sans IP ni cookies |
| Procédure en cas de violation de données (notification CNIL sous 72 h, article 33) | **À écrire** dans `docs/exploitation.md` |
| Pages vues jointes à la demande (`sessionStorage`) | **À mentionner** dans la politique des sites : c'est un traceur rattaché à une personne identifiée |
| Recherches dans les prospects (`?q=`) | **Fuite dans les journaux et Sentry**, voir P1 |

## 7. Liste priorisée avant la mise en production

### Suivi au 4 novembre 2026

Corrigés : 1 à 6 et 8 à 13 (`fix/audit-production`, `fix/legal-pre-launch`), puis 12 et
15 à 21 (`fix/audit-p2-p3`), plus 23 (dossiers en double déplacés hors du dépôt) et 22
(`fix/a11y-onboarding-editor` : le focus suit le contenu, aides et erreurs reliées aux champs,
test e2e au clavier). Restent : 6 (relecture juridique), 7 et 14 (demandent la
préproduction), et un essai avec un vrai lecteur d'écran (VoiceOver, NVDA).

### P1 : avant les premiers clients

1. **Remboursement d'un abonnement en double jamais retenté.**
   `apps/worker/src/billing/stripe-sync.service.ts:248-287` : si le remboursement échoue, le
   rejeu voit l'abonnement déjà `CANCELED` et saute toute l'étape. Le client reste débité deux
   fois sans alerte. Sortir le remboursement de la garde (la clé d'idempotence existe déjà),
   test « remboursement en échec puis rejeu ».
2. **Domaine inclus obtenable à répétition.** Le code de transfert est donné dès l'achat, et un
   domaine transféré libère le droit de la formule (`domains.service.ts:457-473`,
   `domain-sync.service.ts:401-425`, `purchase.ts:18-29`). Un abonné peut faire payer à Weboria
   un domaine par semaine. Limiter à un domaine inclus par période de 12 mois (garder une trace
   des domaines transférés) et ne donner le code qu'après un délai ou à la résiliation.
3. **Un collaborateur peut exporter et supprimer tous les prospects**
   (`leads.controller.ts:77-90` et `:130-134`), alors que le rôle affiché dit « pas d'accès aux
   données ». `@SiteRoles('OWNER')` sur l'export et la suppression, test e2e EDITOR → 403.
4. **Blocage de la connexion d'un client par un tiers** (`auth.service.ts:91-102`) : 11
   mauvais mots de passe sur un e-mail public bloquent aussi le bon mot de passe pendant
   15 minutes, indéfiniment. Compter par couple e-mail et réseau IP, avec un plafond par e-mail
   plus haut.
5. **Recherches des prospects dans les journaux et Sentry**
   (`libs/server/observability/src/lib/logging.ts:7` et `:76-81`) : `?q=Dupont` ou un numéro
   de téléphone part en clair. Ne garder que les paramètres connus (ou ajouter `q` aux
   paramètres masqués), test dans `logging.spec`.
6. **RGPD** : relecture juridique des textes, accord de sous-traitance (article 28), procédure
   de violation de données, mention du `sessionStorage` dans la politique des sites.
7. **Préproduction** : test à travers le CDN (section 5), Lighthouse avec un site complet, et
   vérifier qu'un refus de l'endpoint `ask` ne fait pas apparaître `?token=` dans les journaux
   d'erreur TLS de Caddy (sinon, jeton dédié à `ask`).

### P2 : dans le premier mois

8. **Checkout : nouveau clic dans la même minute = session expirée**
   (`billing.service.ts:98-109` et `:141-144`) : la clé d'idempotence rejoue une session que
   l'appel vient d'expirer. Renvoyer la session ouverte de même formule plutôt que l'expirer.
9. **Suppression du compte immédiate, sans nouvelle authentification**
   (`gdpr.controller.ts:60-64`) : exiger le mot de passe (ou une connexion récente pour Google)
   et différer l'effacement de quelques jours avec un lien d'annulation.
10. **Notification d'un prospect perdue si Redis tombe au mauvais moment**
    (`site-leads.service.ts:97-105`) : suivi `notifiedAt` et tâche de rattrapage.
11. **En-têtes de sécurité** : HSTS, `nosniff`, `frame-ancestors 'self'` et `Referrer-Policy` sur
    les sites des clients ; CSP stricte sur le dashboard.
12. **Le dashboard prend une erreur temporaire pour une déconnexion**
    (`auth-store.ts:82`) : ne passer en anonyme que sur un 401.
13. **E-mail jamais vérifié à l'inscription, et inscription qui révèle les comptes existants**
    (`auth.service.ts:76-78`) : un compte peut être créé avec l'adresse d'un tiers. Confirmation
    par e-mail avant d'envoyer des notifications.
14. **E2E en CI** : lancer `apps/e2e` contre la préproduction après chaque déploiement.

### P3 : à planifier

15. Domaine vérifié puis désactivé (3 jours de DNS en panne) supprimable par un autre compte
    (`domains.service.ts:612-625`) : ne libérer tout de suite que les `FAILED` jamais vérifiés.
16. Panier OVH expiré qui bloque une commande sans message (`domain-sync.service.ts:129-157`).
17. Le balayage Stripe peut traiter un événement dont le job attend encore une nouvelle
    tentative (`stripe-sync.service.ts:134-141`).
18. Facture d'un abonnement en double affichée « payée » et comptée pour le domaine inclus
    (`stripe-sync.service.ts:304-311`).
19. Durée de grâce définie à deux endroits (`billing.service.ts:50`, `BILLING_GRACE_DAYS` du
    worker) : une seule source.
20. Adresses e-mail des erreurs SMTP envoyées à Sentry (`lead-notifications.service.ts:104-106`,
    `worker-health.ts:75-81`) : masquer les e-mails dans `scrubEvent`.
21. Formulaire d'un site coupé une heure par un attaquant qui passe Turnstile
    (`site-leads.service.ts:57-63`) : prévenir le propriétaire, fenêtre glissante.
22. Passage au clavier et au lecteur d'écran sur l'assistant et l'éditeur.
23. Dossiers vides en double (`apps/sites/src 2`, `libs/ui/src 2`, `prisma/migrations 2`…)
    laissés par une synchronisation de fichiers : à supprimer, ils ne sont pas versionnés.
