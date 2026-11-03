# Éditeur « Mon site » (étape 09)

L'artisan modifie son site depuis le dashboard (`/mon-site`, maquette `AppMonSite`), voit le
résultat en direct, puis publie en un clic. Chaque publication crée une version ; une version
précédente peut être remise en ligne.

## Versions du contenu

`SiteContent` porte le contenu (JSON validé par `siteContentSchema`) **et** l'apparence
(`primaryColor`, `style`) : restaurer une version restaure aussi sa couleur.

| Statut      | Combien par site                           | Rôle                                  |
| ----------- | ------------------------------------------ | ------------------------------------- |
| `DRAFT`     | 0 ou 1 (index unique partiel en base)      | brouillon, enregistré automatiquement |
| `PUBLISHED` | 1, désignée par `Site.publishedContentId`  | seule version lue par le rendu public |
| `ARCHIVED`  | les 29 précédentes (`SITE_VERSIONS_KEPT`)  | historique, restaurables              |

- **Brouillon** : créé au premier enregistrement (copie de la version en ligne), avec le
  numéro de version suivant. Toujours valide (schéma Zod partagé, images du dossier du site,
  couleur lisible sous du texte blanc) : il est donc toujours affichable et publiable.
- **Verrou optimiste** : chaque enregistrement renvoie la `revision` reçue. Si le brouillon a
  changé entre-temps (autre onglet, publication), l'API répond 409 `STALE_DRAFT` et l'éditeur
  demande de recharger. La condition est dans l'écriture elle-même (`updateMany … revision`),
  pas seulement dans une lecture préalable.
- **Publication** (`POST /content/publish { revision }`) : une transaction, verrou
  `SELECT … FOR UPDATE` sur la ligne du site (une publication à la fois), nouvelle validation,
  brouillon → `PUBLISHED`, ancienne version → `ARCHIVED`, apparence et nom recopiés sur `Site`,
  purge du cache notée (`Site.cachePurgePendingSince`), historique élagué.
- **Restauration** (`POST /content/versions/:version/restore`) : publie une **copie** de la
  version choisie (nouveau numéro, `restoredFromVersion`) : l'historique reste linéaire. Le
  brouillon en cours est abandonné ; l'éditeur le signale avant de confirmer.

## Mise en ligne en quelques secondes

Après le commit, `SiteCacheService.invalidate` supprime tout de suite les clés Redis du site
(le rendu relit la base à la page suivante), puis enfile le job `purge-cache` (Redis puis CDN,
regroupé sur 2 s). Mesuré en local : nouvelle version servie en moins de 50 ms.

**Outbox** : si Redis est indisponible au moment de publier, le job peut être perdu. La
transaction de publication pose donc `Site.cachePurgePendingSince` ; le worker l'efface après
une purge réussie (seulement si aucune publication n'a eu lieu depuis sa lecture), et un job
planifié `sweep-purges` reprend chaque minute les purges en attente depuis plus de 30 s.

## Aperçu en direct

```
dashboard ──POST /content/preview──▶ API : lien signé (30 min)
   │
   └─ iframe https://apercu.weboria.fr/apercu/<jeton>/#<section>
             │  (apps/sites, hôte dédié, jamais le domaine d'un client)
             └─GET /api/internal/sites/preview?token=──▶ API : brouillon (sinon version en ligne)
```

- **Jeton** : `base64url({ s: siteId, e: expiration }).HMAC-SHA256` (`PREVIEW_TOKEN_SECRET`),
  sans état. Il ne donne que la lecture du brouillon d'un site.
- **Rendu** : le vrai rendu SSR des sites, avec `APP_BASE_HREF = /apercu/<jeton>/` (liens
  internes et ancres restent dans l'aperçu). Réponses `no-store`, `X-Robots-Tag: noindex`,
  `Referrer-Policy: no-referrer` (le jeton est dans l'URL), `frame-ancestors <APP_URL>`.
  Ni script de statistiques, ni Turnstile ; formulaire de demande affiché mais désactivé.
- **En direct** : l'iframe est rechargée après chaque enregistrement (≈ 800 ms après la
  dernière frappe), positionnée sur la section en cours de modification. Ordinateur : rendu à
  1280 px réduit pour tenir dans la carte ; mobile : 390 px.

## Photos

```
navigateur ──POST /media { type, taille }──▶ API : ligne Media (UPLOADING) + POST présigné
navigateur ──POST fichier──▶ S3 uploads/<siteId>/<mediaId>   (privé, clé/type/taille imposés)
navigateur ──POST /media/:id/complete──▶ API : HeadObject, Media → PROCESSING, job `media`
worker : format réel vérifié (JPEG, PNG, WebP), 40 Mpx max, rotation EXIF, 1600 px, WebP,
         métadonnées retirées → S3 sites/<siteId>/<mediaId>.webp (public), original supprimé
navigateur ──GET /media/:id (toutes les secondes)──▶ READY : { url, width, height }
```

- L'API ne voit jamais le fichier (apps sans état). 10 Mo maximum, 60 envois par site et par
  heure.
- **Isolation** : clés toujours préfixées par le site ; à l'enregistrement du brouillon, toute
  image hors de `<S3_PUBLIC_URL>/sites/<siteId>/` est refusée, et le rendu la retire aussi.
- Bucket préparé par `pnpm storage:init` : lecture publique limitée à `sites/*`, CORS du
  dashboard (POST), originaux `uploads/*` expirés au bout d'un jour.
- En local : RustFS (`docker compose up -d`, port 9100, console 9101). Production : Hetzner
  Object Storage (étape 16).

## Dispositions et styles (étape 18)

Maquettes `SiteDispositions` et `SiteStyles`.

- **Dispositions** : chaque section porte `variant`, choisi dans `SECTION_VARIANTS`
  (`libs/shared/site-schema`). La première est la disposition d'origine et la valeur par
  défaut : un contenu sans `variant` s'affiche comme avant, sans migration. Le rendu passe par
  `effectiveVariant`, qui se replie sur la disposition d'origine quand il manque ce qu'il
  faut (photo plein fond sans photo, galerie mise en avant avec moins de 5 photos, avis mis en
  avant sans avis, valeur inconnue venue d'un cache ou d'un déploiement décalé).
- **Choix de la disposition** : l'inscription (et l'IA, étape 20) la choisit ; ensuite,
  seul l'éditeur avancé (Premium, étape 23) la change.
- **Styles** : `data-style` sur le gabarit des sites et variables CSS (`apps/sites/src/styles.css`).
  En-tête et contact sont des bandeaux (`.band`) dont les couleurs passent par `--band-*` :
  foncés en Moderne, clairs en Classique (et l'en-tête en Chaleureux). Chaque style a sa
  typographie par défaut (`STYLE_DEFAULT_FONTS`), que le client peut changer. Un style ouvert
  ne se retire plus jamais : la restauration d'une ancienne version serait refusée.
- **Ajouter une disposition** est compatible ; en retirer ou en renommer une impose une montée
  de `SITE_CONTENT_VERSION` avec migration. Déployer api, worker et sites ensemble.

## Sites multipages (étape 19)

- **Contenu** : `pages[]` (slug, titre, description, identifiants de sections) **référence**
  des sections de `sections[]`, qui reste la seule liste (une section par type, un seul ordre).
  L'accueil affiche les sections qui ne sont sur aucune page ; l'en-tête et les mentions
  légales y restent toujours. Adresses réservées : `RESERVED_PAGE_SLUGS` (pages fixes, routes
  du serveur des sites, `ville` pour les futures pages par ville), confrontées aux routes par
  un test.
- **Droit `multiPage`** (Pro, Premium) : calculé par l'API interne (`sitePlan` + `hasFeature`)
  et transmis au rendu et à l'aperçu. Sans lui (Essentiel), le rendu ignore les pages : tout
  s'affiche sur l'accueil, sans transformer les données, et les pages reviennent si la formule
  le permet de nouveau. Une page qui n'est plus affichée répond 301 vers sa première section
  sur l'accueil. Un changement de formule purge le cache du site (worker, `stripe-sync`).
- **Placement** (`libs/shared/site-schema/src/lib/pages.ts`) : `visiblePages`,
  `pageOfSection`, `sectionsOfPage`, `sectionRoute`, partagés par le rendu, le formulaire
  `/demande` (qui réaffiche la page du contact), le sitemap et l'aperçu du dashboard.
- **Liens** : toujours `routerLink` + `fragment`, relatifs à la base du document (site ou
  aperçu), jamais `href="#id"`, que `<base href>` résoudrait sur l'accueil.
- **Rendu d'une page** : fil d'Ariane (et JSON-LD `BreadcrumbList`), titre et description de
  la page, ses sections dans l'ordre du contenu, puis un appel à l'action vers le contact si
  le formulaire est sur une autre page. Canonical et sitemap par page ; le menu affiche une
  page une fois, à la place de sa première section.
- **Structure** : l'IA (étape 20) ou un modèle crée les pages ; ensuite, seul l'éditeur
  avancé (étape 23) les modifie. Le site de démo du seed est un site Pro sur 3 pages.

## Éditeur avancé, Premium (étape 23)

- **Droit `advancedEditor`** (Premium seulement). La **structure** (`siteStructure` dans
  `libs/shared/site-schema/src/lib/editor.ts`) comprend les sections présentes, leur ordre,
  leur disposition, et l'adresse et les sections de chaque page. Se modifient avec toutes les
  formules : les textes (titres et descriptions des pages compris), les photos, et
  l'affichage ou le masquage d'une section. Le masquage reste libre même pour le contact
  avec les prospects : la section, ses textes et sa place sont gardés pour la réafficher.
- **API** (`ContentService.saveDraft`) : la structure reçue est comparée à celle du brouillon,
  sinon à celle de la version en ligne, après le contrôle de révision (un onglet périmé
  reçoit 409, jamais un refus de formule). Une différence sans le droit donne un 403
  `PLAN_REQUIRED` (`plan: premium`). Passer de Premium à Pro garde donc la structure choisie,
  mais ne permet plus de la modifier. La restauration d'une version reste libre : c'est
  l'historique du client.
- **Garde-fous** (`structureIssues` ; 400 sinon), vérifiés quand la structure change : l'en-tête
  reste en premier (titre principal et appel) et les mentions légales en dernier ; aucun des
  deux ne se supprime, ni le formulaire de contact quand la formule inclut les prospects. Un
  contenu ancien qui ne les respecte pas reste enregistrable tant que sa structure ne change
  pas.
- **Dashboard** « Mon site » :
  - ordre par glisser-déposer ou avec les flèches au clavier ;
  - suppression avec confirmation (`removeSection` retire aussi la section de sa page) ;
  - « Ajouter » : la section ajoutée a des textes de départ et se place avant les mentions
    légales (`addSection`) ;
  - « Disposition » et « Afficher sur » dans le formulaire de la section (`placeSection`) ;
  - carte « Pages du site » (titre, adresse, description, nouvelle page à partir d'une
    section de l'accueil).

  Sans le droit, la carte des sections renvoie vers la formule Premium.
- **Statistiques** : les chemins au format d'une page (`/<slug>`) sont comptés, bornés par
  `pathsPerDay`, sans lecture du contenu à la collecte.

## Hors de cette étape

- « Réécrire avec l'IA » et sections suggérées : étapes 10 et 13.
- Score d'audit : étapes 13 et 17.
- Nettoyage des photos plus utilisées par aucune version : à planifier avec la suppression de
  compte (étape 14).
- Déclaration DNS et certificat de `apercu.weboria.fr` : étape 16.
