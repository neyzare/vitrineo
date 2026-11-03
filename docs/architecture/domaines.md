# Noms de domaine et HTTPS (étape 12)

Chaque site a toujours son **sous-domaine gratuit** `<slug>.<SITES_BASE_DOMAIN>`, créé à la mise
en ligne. S'y ajoute au plus un **domaine inclus** dans la formule (acheté par Weboria chez
OVHcloud, au nom de l'artisan) et des **domaines reliés** (le client garde son registrar et
crée quelques enregistrements DNS). Un domaine actif devient l'adresse principale du site
(URL canoniques, sitemap) ; le sous-domaine continue de répondre.

```
Dashboard ─▶ API /sites/:siteId/domains ─▶ Domain (REGISTERING | PENDING_VERIFICATION)
                                              │ file `domains`
Worker ─ register : panier ▶ paiement ▶ livraison ▶ zone DNS ─┐
       ─ check    : TXT de propriété + A/CNAME vers le proxy ─┴▶ ACTIVE (+ principal, purge)
Visiteur ─TLS─▶ Caddy ─ask─▶ API /internal/domains/check ─▶ 200 : certificat à la demande
```

## Données

`Domain` (voir `donnees.md`) : `type` (`SUBDOMAIN`, `CUSTOM`), `managedByWeboria` (domaine
inclus), `status` :

| Statut                 | Sens                                                                 |
| ---------------------- | -------------------------------------------------------------------- |
| `REGISTERING`          | Domaine inclus choisi : commande à venir (après paiement) ou en cours |
| `PENDING_VERIFICATION` | DNS pas encore vérifiés (domaine relié, ou acheté en configuration)   |
| `ACTIVE`               | Servi, certificat délivrable                                          |
| `FAILED`               | Commande refusée, DNS jamais configurés, ou domaine qui ne pointe plus |
| `EXPIRED`              | Domaine inclus non renouvelé                                          |

`VERIFIED` n'est pas utilisé : propriété et routage sont vérifiés ensemble. Deux **index
uniques partiels** (migration `20260929100000_domains`) : un seul domaine principal par site, et
un seul domaine inclus non échoué (un double clic ou deux onglets ne commandent pas deux
domaines). Un nom n'appartient qu'à un site (`hostname` unique).

## Domaine inclus (achat)

- **Recherche** (`GET /sites/:siteId/domains/search?q=`, propriétaire) : 8 noms au plus (nom
  saisi sur chaque extension de `DOMAIN_TLDS`, mots inversés, ville), disponibilité et prix
  demandés au registrar en parallèle (3 s par nom, cache Redis 10 min, 30 recherches par
  utilisateur sur 10 min). Un nom est **inclus** s'il est disponible, sur une extension
  proposée, et sous `DOMAIN_PRICE_CAP_CENTS` HT par an. Au-dessus : non proposé (pas de
  supplément).
- **Choix** : à l'étape Domaine de l'inscription (`answers.domain.choice`, revérifié au
  paiement sans bloquer si le registrar est en panne, domaine créé à la mise en ligne sans
  jamais la bloquer ; limite connue : un arrêt de l'API juste après la mise en ligne perd ce
  choix, à refaire depuis l'écran Nom de domaine), ou depuis l'écran Nom de
  domaine (`POST …/domains/purchase`). Le domaine est créé en `REGISTERING`.
- **Commande** (worker, job `register`) **seulement après le premier paiement** : abonnement
  `ACTIVE` avec une facture payée (`includedDomainPaid`, même règle dans l'API). Déclenchée par
  `invoice.paid` et reprise par le balayage. Étapes enregistrées, pour qu'une relance ne paie
  jamais deux fois : panier (titulaire = l'entreprise de l'artisan, depuis ses mentions légales
  publiées : le domaine lui appartient), **prix relu juste avant de payer** (domaine premium,
  hausse : refusé), domaine déjà à nous (commande perdue) = livré, paiement, livraison, zone
  DNS (A/AAAA vers le proxy, `www` en CNAME), renouvellement automatique. Le marqueur
  `registrarOrderId = checkout-started` est posé **avant** de payer : si la réponse se perd,
  la relance ne repaie jamais (commande retrouvée si le domaine est à nous, sinon alerte). Nom
  pris entre-temps, commande refusée ou prix au-dessus du plafond : `FAILED`, le droit de la
  formule est libéré et le nom au bout de 30 jours. Commande bloquée chez le registrar
  (paiement du compte refusé, documents) : alerte, message à l'artisan, suivi continué.
- **Vérification** d'un domaine inclus seulement une fois enregistré à notre nom (sans preuve
  TXT, jamais un nom non acheté). Transféré ailleurs par l'artisan, il devient un domaine relié
  en échec (plus servi) ; toujours à nous mais injoignable, alerte sans désactivation.
- **Renouvellement** : actif tant que l'abonnement donne accès (actif, essai, relance), arrêté
  sinon ; expiration relue dans les 30 jours qui précèdent. Un domaine expiré n'est plus servi.
- **Transfert** : `POST …/domains/:id/transfer-code` déverrouille le domaine et remet le code
  AuthInfo au propriétaire du site. À la résiliation, l'artisan garde son domaine.

`DOMAINS_REGISTRAR=sandbox` (développement, CI) : prix fixes par extension, quelques noms
« pris », commande livrée immédiatement, aucun appel externe. `ovh` est obligatoire en
production (clés `OVH_*`, le compte OVH paie avec son moyen de paiement par défaut). La
commande réelle (contact titulaire, statuts de commande) est à valider en préproduction avec un
compte OVH.

## Domaine relié

- `POST …/domains/connect` : nom normalisé (sans `www.`, punycode), suffixe public reconnu,
  jamais une adresse Weboria. Un jeton de preuve est créé ; l'écran affiche les enregistrements :
  TXT `_weboria.<domaine>` = `weboria-verification=<jeton>`, puis A (et AAAA) vers
  `SITES_INGRESS_IPV4/6` et `www` en CNAME vers `SITES_CNAME_TARGET` (domaine nu), ou un CNAME
  seul (sous-domaine). 5 domaines reliés au plus par site.
- **Vérification** (job `check`) sur des résolveurs publics (1.1.1.1, 8.8.8.8) : la preuve TXT
  empêche de s'approprier le domaine d'un autre. Toutes les 15 minutes le premier jour, puis
  toutes les heures ; bouton « Vérifier maintenant » (une vérification par minute). Échec au
  bout de 7 jours ; supprimé après 30 jours d'échec (le nom redevient disponible).
- **Squat** : la demande d'un autre site jamais vérifiée (en échec, ou en attente depuis plus
  de 24 h) ne bloque pas un nouveau venu, qui la remplace. Un inconnu ne peut donc retenir le
  domaine de quelqu'un d'autre plus de 24 h ; la preuve TXT départage.
- Un domaine actif est revérifié chaque jour : s'il ne pointe plus vers Weboria pendant 3 jours
  (domaine vendu, DNS changés), il est désactivé et le sous-domaine redevient principal. Son
  nouveau propriétaire peut alors le relier. Un DNS derrière un proxy (Cloudflare en orange)
  ne pointe pas vers nous : la raison affichée le dit.
- Activation, désactivation, retrait : dans une transaction avec le verrou du site, adresse
  principale recalculée, `cachePurgePendingSince` posé (outbox), clés Redis effacées, purge CDN.

## HTTPS : Caddy

`infra/caddy/Caddyfile` (production, image `infra/caddy/Dockerfile` avec les modules DNS
Cloudflare et plages d'adresses Cloudflare) :

- **Sous-domaines** `*.<SITES_BASE_DOMAIN>` : **un certificat générique** obtenu par défi DNS-01
  (jeton `CLOUDFLARE_DNS_API_TOKEN` limité à la zone Weboria). Pas de certificat à la demande
  pour eux : Let's Encrypt limite les nouveaux certificats par domaine enregistré (50 par
  semaine). Le domaine nu sert la landing, `app.` le tableau de bord (et `/api/*` vers l'API),
  `api.` l'API, `www.` redirige vers le domaine nu.
- **Domaines des clients** : bloc `https://` en **on-demand TLS**. Avant chaque émission,
  Caddy appelle `ask` : `GET /api/internal/domains/check?token=…&domain=…`. L'API répond 200
  seulement pour un domaine `ACTIVE` (ou le `www.` de celui-ci) d'un site en ligne ou en
  pause, 404 sinon : domaine non enregistré, en attente, sous-domaine Weboria, nom invalide,
  base indisponible. Le jeton interne est dans l'URL (Caddy n'envoie pas d'en-tête), comparé à
  temps constant : 401 sans lui ; il est masqué dans les journaux (`token=[masqué]`). La
  résolution passe par le cache des hôtes (cache négatif compris) : un flot de noms inconnus ne
  touche pas la base. Redis indisponible, elle lit la base à chaque demande (pas de cache),
  comme le rendu des sites.
- `www.<domaine>` est redirigé (308) vers le domaine nu ; HTTP vers HTTPS.
- `/api/internal/*` répond 404 sur tous les hôtes publics (sur `app.`, par un `handle` dédié :
  `handle` passe avant `respond` dans l'ordre des directives de Caddy).
- **IP des visiteurs** : `CF-Connecting-IP` n'est cru que venant des plages de Cloudflare
  (`trusted_proxies cloudflare`, `trusted_proxies_strict`) ; l'API et les sites reçoivent l'IP
  réelle dans `X-Forwarded-For` (`TRUST_PROXY_HOPS=1`), que la requête passe par le CDN
  (sous-domaines) ou non (domaines des clients).

Déploiement (docs/exploitation.md) : Caddy en frontal sur les ports 80 et 443 (IPv4 et IPv6
annoncées dans `SITES_INGRESS_*`), le proxy de Coolify désactivé sur le serveur, **volume
persistant** pour `/data` (certificats et comptes ACME : sans lui, chaque redémarrage redemande
tous les certificats), variables `ACME_EMAIL`, `SITES_BASE_DOMAIN`, `INTERNAL_API_TOKEN`,
`CLOUDFLARE_DNS_API_TOKEN`. Un seul Caddy : ses certificats sont un état ; pour plusieurs
instances, partager le stockage (module de stockage Redis ou S3).

DNS de Weboria (zone chez Cloudflare) :

| Enregistrement               | Cible                     | Proxy Cloudflare (CDN) |
| ---------------------------- | ------------------------- | ---------------------- |
| `weboria.fr`, `www`, `app`, `api` | IP du serveur (A, AAAA) | oui                    |
| `*.weboria.fr` (sous-domaines des sites) | IP du serveur | oui                    |
| `sites.weboria.fr` (`SITES_CNAME_TARGET`) | IP du serveur | **non** (DNS seul)    |
| `apercu.weboria.fr` (aperçu des brouillons) | IP du serveur | oui, cache contourné |

`sites.weboria.fr` reste hors proxy : le `www.` d'un client pointe dessus par CNAME, et
Cloudflare refuse un CNAME venant d'une autre zone vers un enregistrement proxifié
(erreur 1014).

CDN : un CDN placé devant les domaines des clients terminerait lui-même le TLS, et Caddy ne
verrait plus les négociations ; il imposerait aussi un CNAME, impossible à la racine d'un
domaine chez la plupart des registrars. Choix retenu : Cloudflare ne sert que la zone de Weboria
(sous-domaines, landing, tableau de bord) ; les domaines des clients restent servis par Caddy
(cache applicatif Redis et en-têtes `Cache-Control`). Purge à la publication par nom d'hôte
(`CloudflareCdnPurger`, `CDN_PROVIDER=cloudflare`), relancée par l'outbox en cas d'échec.
Réglages de la zone : respecter les en-têtes de cache de l'origine, désactiver Bot Fight Mode
(cookie `__cf_bm`), Rocket Loader et l'obfuscation des e-mails (ils réécrivent le HTML).

## Démonstration locale

`Caddyfile.dev` + service `caddy` (profil `caddy` de docker-compose) : autorité de
certification locale de Caddy, `ask` vers l'API locale, proxy vers les sites (:4300). Les
domaines en `.test` sont vérifiés d'office en bac à sable. Pas à pas dans le README.
