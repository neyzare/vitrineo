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
   └─ iframe https://apercu.vitrio.fr/apercu/<jeton>/#<section>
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

## Hors de cette étape

- « Réécrire avec l'IA » et sections suggérées : étapes 10 et 13.
- Score d'audit : étapes 13 et 17.
- Nettoyage des photos plus utilisées par aucune version : à planifier avec la suppression de
  compte (étape 14).
- Déclaration DNS et certificat de `apercu.vitrio.fr` : étape 16.
