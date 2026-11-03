# Modèle de données

Source de vérité : `prisma/schema.prisma`. Base PostgreSQL 16, client Prisma 7 généré dans
`libs/server/prisma/src/generated`. Les types que partagent l'API et les fronts sont dans
`libs/shared/types` (`enums.ts`, `models.ts`), avec un test qui vérifie que leurs enums
restent identiques à ceux du schéma (`libs/server/prisma/src/lib/enum-parity.spec.ts`).

## Principes

- **Un tenant = un site.** Toute table métier porte `siteId` et ses index commencent par
  `siteId`. Les seules tables sans `siteId` sont les comptes (`User`, `Session`) et `Site`.
- **Isolation garantie par la base, pas seulement par le code.** Quand une table métier
  référence une autre table métier, la clé étrangère est composite `(id, siteId)` :
  un événement ne peut pas pointer vers le prospect d'un autre site, une facture vers
  l'abonnement d'un autre site, etc. D'où les `@@unique([id, siteId])` sur les tables
  référencées. Côté services, ces contraintes permettent aussi
  `findUnique({ where: { id_siteId: { id, siteId } } })`.
  Exception : `Site.publishedContentId` est une clé simple, et c'est un trigger
  (`Site_publishedContent_same_site`) qui refuse une version appartenant à un autre site.
  Une clé composite incluant `Site.id` empêcherait Prisma de générer l'id des sites. Un
  second trigger interdit de changer le `siteId` d'une version de contenu.
- **Suppressions bloquées volontairement** (`NO ACTION`) : on ne peut pas supprimer la
  version en ligne d'un site, ni un abonnement qui a des factures, ni un rapport qui a des
  conseils. La suppression du site entier, elle, passe (cascade).
- **Identifiants** : UUID v7 (triables dans le temps), générés par le client Prisma.
  La base n'a pas de valeur par défaut pour `id` : une insertion en SQL brut doit le fournir.
- **Montants** en centimes entiers, **dates** en `timestamp(3)` UTC, jours calendaires
  en `date` (jour de Paris pour les statistiques). Les bornes des partitions de
  `AnalyticsEvent` sont en UTC : sans importance, elles ne servent qu'à la purge.
- **Minuscules** pour `User.email` et `Domain.hostname` : garanties par l'application
  (normalisation à l'écriture), pas par la base.

## Tables

### Comptes

| Table     | Rôle                                                                                   |
| --------- | -------------------------------------------------------------------------------------- |
| `User`    | Compte d'un indépendant. E-mail unique en minuscules, mot de passe argon2id (nullable). |
| `Session` | Session de connexion (refresh token). Seul le hash du jeton est stocké.                |

### Site

| Table         | Rôle                                                                                                                                                                                                    |
| ------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `Site`        | Le tenant : nom, sous-domaine (`slug`), métier, style, typographie, statut, durée de conservation des prospects, étape d'onboarding et réponses de l'inscription (`onboarding`, JSON validé par Zod). `publishedContentId` désigne la version en ligne (clé composite : forcément une version de ce site). Voir `onboarding.md`. |
| `SiteMember`  | Qui a accès à quel site, et avec quel rôle (`OWNER`, `EDITOR`). C'est la table que lira le `SiteAccessGuard`.                                                                                          |
| `SiteInvitation` | Invitation d'un collaborateur (e-mail, rôle, invitant). Seul le SHA-256 du jeton du lien est stocké (tiré par le worker à l'envoi) ; une invitation par adresse et par site, 7 jours. Voir `rgpd.md`. |
| `SiteContent` | Contenu du site en JSON (validé par `siteContentSchema`) et apparence (couleur, modèle, typographie), versionnés : `version` croissante par site, statut brouillon / publié / archivé, `revision` (verrou optimiste du brouillon), `schemaVersion` pour migrer le format. Un seul brouillon par site (index unique partiel). Voir `editeur.md`. |
| `Media`       | Photo envoyée par l'éditeur : statut (envoi, traitement, prête, échec), URL publique et dimensions de l'image traitée. Fichiers sous `uploads/<siteId>/` puis `sites/<siteId>/` dans le stockage S3. |
| `Domain`      | Sous-domaine Weboria, domaine inclus acheté par Weboria (`managedByWeboria`) ou domaine du client relié. `hostname` unique sert à résoudre le site depuis l'en-tête Host (via un cache Redis, jamais une requête par page vue). Statut (`REGISTERING` → `PENDING_VERIFICATION` → `ACTIVE`, `FAILED`, `EXPIRED`), commande en étapes (`registrarCartId`, `registrarOrderId`), dernier problème (`lastIssue`), dates d'enregistrement et d'expiration. Index uniques partiels : un seul domaine principal et un seul domaine inclus non échoué par site (voir `domaines.md`). |
| `AiGeneration` | Rédaction des textes par l'IA à l'inscription : entrée (métier, activité), copie validée, modèle, appels, tokens et coût estimé. Une seule en cours par site (index unique partiel). Écrite par le worker, lue par l'API. Voir `onboarding.md`. |
| `StripeEvent` | Événements Stripe reçus par le webhook : idempotence et reprise (traités par le worker). Sans `siteId` (site connu au traitement, par le client Stripe). Purgé après 90 jours. Voir `abonnement.md`. |

### Prospects

| Table       | Rôle                                                                                                                                                                                              |
| ----------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `Lead`      | Une demande reçue : coordonnées, message, canal (`QUOTE_FORM`, `MISSED_CALL`…), source du trafic, page d'arrivée, statut (`NEW` → `TO_CALL` → `QUOTE_SENT` → `WON` / `LOST`), montant, prochaine relance, note. `lastActivityAt` est le point de départ de la purge RGPD. |
| `LeadEvent` | Historique d'un prospect : réception, appels, e-mails, devis envoyé ou consulté, changements de statut, notes. `data` dépend du type (voir `LeadEventDataByType` dans `libs/shared/types`).       |

`Lead.searchQuery` n'est rempli que si la recherche est connue (paramètre UTM, lien de
campagne) : Google ne la transmet pas dans le référent.

### Statistiques

Anonymes et sans cookies : ni IP, ni identifiant de visiteur, ni empreinte. La commune est
estimée côté serveur au moment de la requête, puis l'IP est oubliée.

| Table             | Rôle                                                                                                                                                                                          |
| ----------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `AnalyticsEvent`  | Événement brut (page vue, clic sur « Appeler », envoi de formulaire). `isEntry` marque la première page d'une visite (référent externe ou absent) : c'est ainsi qu'on compte les visites sans identifiant. Table partitionnée, voir plus bas. |
| `DailyStat`       | Agrégats par site et par jour, calculés par le worker. Les écrans lisent ici, jamais les événements bruts. Les répartitions (source, page, commune) sont en JSON, limitées au top N à l'agrégation. L'agrégat réécrit la journée entière (idempotent). |
| `SearchQueryStat` | Données Google Search Console par jour et par recherche (top N par jour).                                                                                                                  |

### Abonnement et facturation

| Table          | Rôle                                                                                                                                                                        |
| -------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `Subscription` | Reflet de l'abonnement Stripe du site (un par site) : formule, période, statut, résumé de la carte (marque, 4 derniers chiffres). Mis à jour par les webhooks.            |
| `Invoice`      | Factures Stripe, pour l'écran Abonnement. Stripe reste la source légale des factures (conservation 10 ans) : la copie locale peut disparaître avec le site.               |

### Conseils IA et rapports

| Table           | Rôle                                                                                                                                                  |
| --------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------- |
| `Advice`        | Conseil de l'IA : texte, effet attendu, impact, statut (`TODO`, `APPLIED`, `IGNORED`), action du bouton principal. `key` évite de reproposer le même conseil. |
| `MonthlyReport` | Rapport du mois (un par site et par mois) : titre, résumé, points forts (`highlights`), chiffres clés figés (`ReportMetrics`), modèle d'IA rédacteur (`null` : rapport par règles). |
| `Review`        | Avis Google d'un site (note, commentaire, réponse publiée) et brouillon de réponse rédigé par l'IA. Unique par `externalId` Google ; rempli par la synchro Business Profile (à venir) et par le seed. |

Ni `Advice` ni `MonthlyReport` ne doivent contenir de données personnelles (noms de
prospects) : ils ne sont pas purgés avec les prospects.

### Réglages et intégrations

| Table                  | Rôle                                                                                                                                     |
| ---------------------- | ---------------------------------------------------------------------------------------------------------------------------------------- |
| `NotificationSettings` | Préférences de notification du site (e-mail, SMS urgent, push, relance après délai, récapitulatifs).                                     |
| `DataExport`           | Export RGPD d'un site : statut (`PENDING`, `READY`, `FAILED`, `EXPIRED`), taille, date d'effacement. Archive dans `exports/<siteId>/` (S3 privé). Voir `rgpd.md`. |
| `Integration`          | Connexions Google (Search Console, fiche Google Business). Jetons OAuth chiffrés en AES-256-GCM par l'application, `encryptionKeyVersion` permet de faire tourner la clé. |

## Partitionnement de `AnalyticsEvent`

C'est la seule table dont le volume grandit avec le trafic des sites clients (une ligne
par page vue). Elle est partitionnée par mois sur `createdAt` :

- **Purge bon marché** : supprimer un mois revient à détacher puis supprimer sa partition,
  au lieu d'un `DELETE` massif qui gonfle la table et le WAL.
- **Requêtes bornées** : l'agrégation quotidienne ne lit que la partition du jour.
- **Pas de rendu par page vue** : les écrans lisent `DailyStat`, pas cette table.

Prisma ne gère pas le partitionnement. La migration `20260926000000_init` a donc été
générée par Prisma puis modifiée à la main (tout ajout manuel y est signalé en commentaire) :

1. `CREATE TABLE "AnalyticsEvent" (...) PARTITION BY RANGE ("createdAt")`. Les noms de
   contraintes et d'index générés par Prisma sont conservés, sinon Prisma verrait une dérive.
   La clé primaire est `(id, createdAt)`, car la clé de partition doit en faire partie.
2. Les partitions sont créées dans un schéma PostgreSQL à part, `analytics_partitions`.
   Prisma n'introspecte que `public` : il ne voit que la table parente, et ne prend pas les
   partitions pour des tables en trop à supprimer.
3. Deux fonctions SQL dans ce schéma :
   - `ensure_analytics_event_partitions(months_ahead)` crée les partitions du mois précédent
     jusqu'à `months_ahead` mois à venir (3 par défaut). Idempotente, et sûre si plusieurs
     workers l'appellent en même temps (verrou consultatif). Appelée par la migration, au
     démarrage du worker et chaque nuit (voir `docs/architecture/analytics.md`).
   - `expired_analytics_event_partitions(keep_months)` liste les partitions plus anciennes
     que `keep_months` mois (13 par défaut, 2 au minimum). Elle ne supprime rien : le job
     détache chaque partition avec `DETACH PARTITION ... CONCURRENTLY` (hors transaction,
     sans bloquer l'ingestion), puis la supprime. Un `DROP TABLE` direct prendrait un verrou
     exclusif sur la table parente.
4. Rôles : les fonctions s'exécutent avec les droits de l'appelant. Le rôle du worker doit
   donc pouvoir créer des tables dans `analytics_partitions` et être propriétaire de
   `"AnalyticsEvent"` (en pratique : le même rôle que celui des migrations).

Pas de partition `DEFAULT` : une ligne hors des partitions existantes est refusée. C'est
voulu. Une partition par défaut qui se remplit silencieusement empêche ensuite de créer la
partition du mois concerné et impose un parcours complet sous verrou. Avec 3 mois d'avance
et un job quotidien, le cas ne se présente que si le job est arrêté depuis des semaines, et
l'erreur d'insertion le signale.

Contrôle de dérive (à lancer après toute nouvelle migration) :

```bash
pnpm prisma migrate diff --from-config-datasource --to-schema prisma/schema.prisma --exit-code
```

## RGPD

- Prospects supprimés chaque nuit `Site.leadRetentionMonths` mois (6, 12, 24 ou 36 ; 36 par
  défaut, contrainte CHECK) après leur dernière activité (`Lead.lastActivityAt`, index
  `siteId, lastActivityAt`).
- Suppression d'un site à la demande du propriétaire : `Site.deletionRequestedAt` et statut
  `CLOSED` posés par l'API, puis job BullMQ `delete-site` (pas dans la requête HTTP, à cause du
  volume des événements bruts) : cascade sur toutes les tables métier.
- Export complet, invitations, documents juridiques : voir `rgpd.md`.
- Aucune IP stockée, nulle part.

## Seed

`pnpm prisma db seed` crée le site de démonstration « Plomberie Martin » des maquettes :
26 prospects (dont l'historique complet de Camille Moreau), 60 jours de statistiques
(1 284 visites et 14 demandes sur les 30 derniers jours), recherches Google, 12 conseils,
3 rapports, abonnement Pro et 4 factures.

- Les dates sont recalées pour que le 25 septembre 2026 des maquettes devienne le jour du
  seed, sans jamais dater dans le futur ce qui a déjà eu lieu. Les signatures de septembre
  restent dans le mois en cours (« 3 400 € signés ce mois-ci »).
- Idempotent : le site de démo est recréé, mais seulement s'il appartient à l'utilisateur
  de démo. Refusé en production sauf `ALLOW_DEMO_SEED=true`.
- Téléphones dans la plage réservée à la fiction (06 39 98 xx xx), e-mails de prospects
  en `example.com`, domaine de démo sans renouvellement automatique.
- La maquette affiche « 42 contacts » mais la somme de ses colonnes fait 26 : le seed suit
  les colonnes.

## Authentification (étape 03)

- **Session opaque** plutôt que JWT : un jeton aléatoire de 256 bits dans un cookie
  `httpOnly`, `SameSite=Lax` (`__Host-weboria_session` en production, `Secure`, sans
  `Domain`, donc impossible à poser depuis un sous-domaine client). La base ne garde que son
  SHA-256 (`Session.tokenHash`). Avantages : révocation immédiate (déconnexion, changement de
  mot de passe), aucune clé de signature à gérer ; coût : une requête indexée par appel.
  Durée glissante de 30 jours, prolongée au plus une fois par jour.
- **Jetons à usage unique** (`VerificationToken`) : seul le hash est stocké ; le jeton en
  clair n'existe que dans l'e-mail. Le worker les crée (l'API n'enfile que l'adresse e-mail) ;
  l'API les consomme de façon atomique.
- **Google** : `User.googleId`. Un compte trouvé par e-mail qui n'a jamais prouvé la
  possession de son adresse perd son mot de passe et ses sessions au rattachement.
- **Isolation** : `SiteAccessGuard` sur tout contrôleur `sites/:siteId` (un test e2e échoue si
  une route y échappe) ; un site inconnu, fermé ou d'un autre utilisateur répond 404.
  L'extension Prisma qui refuserait toute requête métier sans `siteId` est reportée : le
  guard, `@CurrentSite()` et ce test tiennent lieu de garde-fou en attendant.
- **Purge** : sessions et jetons expirés supprimés chaque heure par le worker.
- **Limites** : 10 requêtes par minute, par IP et par route d'authentification (compteurs
  Redis) ; 10 tentatives de connexion par e-mail sur 15 minutes ; une demande de
  réinitialisation par e-mail et par 5 minutes. Sessions de 90 jours au maximum.

Compromis acceptés en attendant la vérification de l'adresse e-mail à l'inscription :

- L'inscription répond « un compte existe déjà » (409) : elle révèle qu'une adresse est
  inscrite, contrairement à la connexion et au mot de passe oublié. Le corriger suppose de
  toujours répondre « vérifiez vos e-mails » et d'envoyer le message adapté.
- Un compte créé par mot de passe n'a pas d'e-mail vérifié : s'il se connecte ensuite avec
  Google, son mot de passe est désactivé (protection contre les comptes créés à l'avance
  avec l'adresse d'autrui). Il peut le recréer par « mot de passe oublié ».
- RGPD : une demande de réinitialisation en échec reste 24 h dans Redis avec l'adresse
  e-mail (diagnostic), puis est supprimée.

## Prévu aux étapes suivantes

- Vérification de l'adresse e-mail à l'inscription (`VerificationToken` de type
  `EMAIL_VERIFY`), appareils pour les notifications push.
- Extension Prisma restreinte au `siteId` du contexte ; vérifier que `LeadEvent.authorId`
  est membre du site (étape 05).
- **12 (domaines)** : statut TLS, identifiant chez le fournisseur, libération des domaines
  jamais vérifiés.
