# Statistiques sans cookies et écran Visibilité

Les sites clients mesurent leur audience sans cookie, sans IP stockée et sans identifiant
de visiteur. Aucun bandeau de consentement n'est donc nécessaire. L'écran Visibilité du
dashboard lit uniquement des agrégats quotidiens et les données Google Search Console.

## Chaîne de collecte

```
navigateur ── sendBeacon ──> https://<domaine du site>/collect      (apps/sites, même origine)
                               │ 204 immédiat, relais sans attendre
                               v
                 POST /api/internal/sites/collect                    (apps/api, jeton interne)
                               │ Host → site (cache Redis), limites, source, appareil
                               v
                 liste Redis `analytics:events`                     (une opération O(1))
                               │ toutes les 5 s, lots de 500, verrou
                               v
                 AnalyticsEvent (partitionnée par mois)             (apps/worker)
                               │ chaque heure (et au démarrage, et la nuit pour J-1, J-2)
                               v
                 DailyStat  ──>  GET /api/sites/:siteId/visibility  ──>  écran Visibilité
```

### Script des sites

- Source lisible : `apps/sites/src/tracker/site.js`. Le fichier servi, `public/site.js`, est
  minifié par `nx run sites:tracker` (cible jouée avant `build`, `serve` et `test`), qui
  échoue au-delà de 1 ko. Il fait aujourd'hui 1 014 octets, environ 630 une fois compressé.
- Envois : page vue (`V`, avec `e: 1` pour la première page de la visite), clic sur
  « Appeler » (`C`) ou sur l'e-mail (`M`), secondes passées au premier plan (`E`), envoyées à
  chaque passage de la page en arrière-plan.
- La visite est décidée par le navigateur. L'objet de visite vit dans `sessionStorage`
  (onglet en cours seulement, sans identifiant) et sert déjà au formulaire. Ainsi, la source
  d'une visite est celle de sa première page. Les rechargements et les pages pré-rendues
  jamais affichées ne comptent pas. `sessionStorage` est propre à chaque origine : passer de
  l'apex au `www` d'un même site ouvre une nouvelle visite, tant que la redirection vers le
  domaine canonique (étape 12, domaines) n'existe pas.
- Le formulaire envoyé (`FORM_SUBMIT`) est enregistré par l'API à la création du prospect,
  ce qui est plus fiable qu'un signal du navigateur.
- Le prompt de l'étape parle de `POST /public/collect`. Ce point d'entrée public est
  `/collect` sur le domaine de chaque site : même origine, pas de CORS, pas de requête vers un
  domaine tiers. `/e`, l'ancien nom des clics, reste un alias. À l'étape 16, Caddy pourra
  router ce chemin directement vers l'API.

### Données personnelles

| Donnée | Usage | Conservée ? |
| --- | --- | --- |
| IP | Limites de débit (empreinte HMAC avec `IP_HASH_SECRET`, clé Redis d'une minute) | Non |
| User-Agent | Type d'appareil, exclusion des robots | Non (seul l'appareil l'est) |
| Référent | Source de la visite (Google, Maps, réseaux, direct) | Non (seule la source l'est) |
| Commune | En-tête du CDN (`GEO_CITY_HEADER`, ex. `cf-ipcity`) | Oui, sans lien avec une personne |
| Chemin | Pages connues du site seulement (`SITE_PAGE_LABELS`), autres sous `*` | Oui |

L'en-tête de commune n'est lu que derrière un proxy de confiance (`TRUST_PROXY_HOPS ≥ 1`
sur `apps/sites`), sinon n'importe qui pourrait l'inventer. Sans lui, aucune commune n'est
enregistrée. C'est le cas en local, où l'écran le signale.

### Protection

- Côté serveur des sites : contrôle de même origine (`Sec-Fetch-Site`, `Origin`), corps de
  2 ko au plus. La route passe avant la résolution du site, pour n'ajouter aucun appel au
  rendu.
- Côté API, trois limites « silencieuses » (l'événement est ignoré, la réponse reste 204) :
  600 envois par minute et par IP tous sites confondus, testés avant toute résolution de
  Host, ce qui arrête un script qui invente des domaines ; 120 par minute et par site et IP ;
  20 000 par minute et par site.
- Le serveur des sites relaie au plus 500 envois en même temps. Si l'API ralentit, les
  suivants sont abandonnés plutôt que de s'accumuler.
- Robots exclus (User-Agent). Chemins inconnus regroupés sous `*`. Dans `DailyStat`, les JSON
  gardent au plus 50 chemins et 20 communes par jour, le reste sous `*`.
- La file Redis est bornée à 1 000 000 d'événements. Au-delà (worker arrêté), les nouveaux
  sont perdus plutôt que de saturer Redis, et l'API le signale dans ses journaux.

### Écriture et agrégation (worker, file `analytics`)

- Planification par des job schedulers BullMQ (une seule planification dans Redis, quel que
  soit le nombre de workers), avec une concurrence de 1 :
  - `drain-events` toutes les 5 s ;
  - `aggregate` chaque heure à h05 (heure de Paris), plus une fois au démarrage (rattrapage
    de la veille et du jour) ;
  - `consolidate` à 3 h 15 : J-2 et J-1, partitions à venir, purge des partitions expirées.
- Écriture au moins une fois. Un lot n'est retiré de la liste qu'après son écriture, et
  seulement si le worker tient encore le verrou (script Lua, qui le prolonge au passage). Les
  identifiants UUIDv7 sont fixés par l'API, et `ON CONFLICT DO NOTHING` empêche les doublons
  en cas de réécriture. La jointure sur `Site` ignore les événements d'un site supprimé
  entre-temps. Une base indisponible laisse les lots en attente, sans rien perdre. Une erreur
  de données répétée 5 fois envoie le lot dans `analytics:events:dead`, pour ne pas bloquer
  les autres sites (à rejouer à la main après correction).
- L'agrégation recalcule entièrement un jour de Paris pour tous les sites, en une requête
  (`INSERT … SELECT … GROUP BY "siteId" ON CONFLICT DO UPDATE`). Elle lit les événements de la
  journée via l'index BRIN sur `createdAt` et compte les demandes du jour dans `Lead`
  (index `receivedAt`, saisies manuelles exclues). Chaque ligne produite est clé par son
  propre `siteId`. Les lignes du jour qui n'ont plus ni événement ni demande (prospect
  supprimé) sont remises à zéro dans la même transaction. Un verrou consultatif sérialise
  les recalculs.
- `FORM_SUBMIT` est horodaté à l'heure pleine : il ne peut pas être rapproché du prospect,
  qui est nominatif, par son heure exacte.
- Au démarrage, le worker crée les partitions manquantes. La rétention des événements bruts
  est de 13 mois (`ANALYTICS_RAW_RETENTION_MONTHS`) ; ils sont résumés dans `DailyStat`
  dès le jour même.

### Mesures de l'écran

- **Visites** : premières pages vues d'une visite (`isEntry`). Il n'y a pas de « visiteurs
  uniques » : c'est impossible sans identifiant, d'où le libellé « Visites » au lieu de
  « Visiteurs uniques » de la maquette.
- **Temps passé** : somme des secondes au premier plan divisée par le nombre de visites.
  **Pages vues par visite** : pages vues divisées par les visites.
- La carte « Score mobile » de la maquette est omise : aucune donnée réelle (PageSpeed) ne
  l'alimente pour l'instant.

## Google Search Console

- Connexion par le propriétaire du site (`POST /sites/:siteId/integrations/search-console`).
  C'est de l'OAuth 2 avec PKCE, en accès hors ligne, sur le scope
  `webmasters.readonly` plus `email`. Le state est gardé 10 minutes dans Redis, à usage
  unique, et lié au site et à l'utilisateur.
- Retour sur `GET /api/integrations/google/callback`, sous session (le cookie `SameSite=Lax`
  part sur la navigation) :
  - l'utilisateur doit être celui du state et encore propriétaire du site ;
  - on choisit une propriété de domaine (`sc-domain:`) qui couvre un domaine actif du site,
    sinon une propriété préfixe d'URL ;
  - les jetons sont chiffrés en AES-256-GCM (`libs/server/crypto`). Le contexte
    `<siteId>:GOOGLE_SEARCH_CONSOLE` est authentifié : un jeton recopié sur la ligne d'un
    autre site est illisible ;
  - la redirection vers `/visibilite?searchConsole=connected|property-not-found|error`
    termine l'aller-retour.
- Synchro (worker, file `google-sync`) :
  - un job par site connecté chaque matin à 7 h, dédoublonné par site et par jour pour
    ménager le quota Google ;
  - 90 jours d'historique à la connexion, puis relecture des 5 derniers jours, que Google
    consolide en 2 à 3 jours ;
  - la fenêtre est remplacée dans une transaction filtrée par `siteId`.
- États affichés :
  - `NOT_CONNECTED` ;
  - `CONNECTED` ;
  - `PROPERTY_NOT_FOUND` : le domaine n'est pas dans Search Console ;
  - `ACCESS_REVOKED` (`invalid_grant`, 401 ou 403) : à reconnecter, sans nouvel essai ;
  - `SYNC_FAILED` : dernière tentative en échec, nouvel essai le lendemain ;
  - `UNAVAILABLE` : Google n'est pas configuré.
- Rotation de clé : `TOKEN_ENCRYPTION_KEY` et `TOKEN_ENCRYPTION_KEY_VERSION` pour la clé
  courante, `TOKEN_ENCRYPTION_OLD_KEYS` (`1:<base64>`) pour les anciennes, à garder le temps
  que les jetons soient réécrits.

### Avant la production

- Le scope `webmasters.readonly` est « sensible ». L'écran de consentement doit être vérifié
  par Google (compter plusieurs semaines) et passer en mode « Production ». En mode
  « Testing », les refresh tokens expirent au bout de 7 jours, et seuls les comptes de test
  peuvent se connecter.
- Déclarer l'URL de retour `…/api/integrations/google/callback` dans la console Google
  Cloud (`GOOGLE_OAUTH_REDIRECT_URI`).
- Seuls les domaines personnalisés sont concernés : un sous-domaine `*.weboria.fr` ne peut pas
  être validé par le client dans Search Console.

## Tests

- `nx e2e api` : collecte (site du Host, aucune IP ni User-Agent en file, limites, robots),
  isolation de l'écran Visibilité, droits et retour de la connexion Search Console.
- `nx e2e worker` : SQL brut sur une vraie base (`weboria_worker_test`). Il vérifie
  l'écriture sans doublon, un site supprimé ignoré, les agrégats séparés par site, les bornes
  de minuit à Paris, le regroupement sous `*`, l'idempotence et la remise à zéro des demandes.
- Unitaires : script et relais des sites, file Redis (verrou, panne de base, mise de côté),
  choix des jours, synchro Search Console, retour OAuth (state, propriétaire, scope,
  chiffrement), écran Visibilité.

## Test de charge

Script : `tools/load/collect-load.mjs` (autocannon). Il faut Postgres et Redis
(`docker compose up -d`), l'API, le worker et le serveur des sites construit (`nx build
sites`), lancé avec `PORT=4400 TRUST_PROXY_HOPS=1 node dist/apps/sites/server/server.mjs`.
Chaque requête simule un visiteur différent via `X-Forwarded-For`.

```
node tools/load/collect-load.mjs 15 50   # durée (s), connexions
```

Résultats du 27 septembre 2026 : Apple M4 (10 cœurs, 24 Go), un seul processus par service,
Postgres 16 et Redis 7 sous Docker, 50 connexions, 15 s.

| Mesure | Débit | Latence p50 / p99 | Erreurs |
| --- | --- | --- | --- |
| `POST /collect` (chaîne complète : sites puis API puis Redis) | 9 800 req/s | 3 ms / 18 ms | 0 |
| `POST /api/internal/sites/collect` (API seule) | 13 200 req/s | 3 ms / 8 ms | 0 |
| Écriture par le worker (50 000 événements en file) | 3 700 événements/s | - | 0 |
| Agrégation d'une journée (90 000 événements, 2 jours) | moins de 0,4 s | - | - |

À retenir :

- La collecte tient environ 10 000 pages vues par seconde par processus. C'est des ordres
  de grandeur au-dessus du besoin : 10 000 sites à 200 pages vues par jour font environ
  25 pages vues par seconde en moyenne.
- Le worker écrit environ 13 millions d'événements par heure. La file Redis absorbe les pics
  et les arrêts du worker jusqu'à un million d'événements.
- Pendant le test, la limite de 20 000 envois par minute et par site écarte la plupart des
  événements (réponse 204 quand même) : c'est voulu. Les phases 1 et 2 mesurent le coût du
  point d'entrée, la phase 3 celui de l'écriture.
- Le test laisse des événements factices sur le site de démo : relancer
  `pnpm prisma db seed` après.
