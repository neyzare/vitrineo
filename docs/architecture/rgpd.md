# Paramètres et RGPD (étape 14)

Écran Paramètres (maquette AppParametres), un onglet par adresse :

| Onglet          | Adresse                    | Qui                  | Contenu                                                    |
| --------------- | -------------------------- | -------------------- | ---------------------------------------------------------- |
| Entreprise      | `/parametres/entreprise`   | tous                 | Profil du compte (nom, téléphone des SMS), lien Mon site.  |
| Notifications   | `/parametres/notifications`| propriétaire         | Préférences appliquées par le worker.                      |
| Données et RGPD | `/parametres/donnees`      | propriétaire         | Conservation des prospects, export, suppression du compte. |
| Accès           | `/parametres/acces`        | propriétaire         | Collaborateurs et invitations.                             |

Côté API, `apps/api/src/settings` (préférences, profil, accès) et `apps/api/src/gdpr` (export,
suppression), toutes les routes `sites/:siteId/...` sous `SiteAccessGuard` et
`@SiteRoles('OWNER')`. Côté worker, file `privacy` (`apps/worker/src/privacy`).

## Préférences de notification

`NotificationSettings` (une ligne par site, créée au premier enregistrement ; sans ligne, les
valeurs par défaut `DEFAULT_NOTIFICATION_PREFERENCES` s'appliquent). Chaque interrupteur
s'enregistre aussitôt (`PATCH /sites/:siteId/settings`, envoi partiel).

| Préférence             | Appliquée par                                                    |
| ---------------------- | ---------------------------------------------------------------- |
| `emailOnLead`, `smsOnUrgentLead`, `followUpReminder`, `followUpDelayMinutes` | `LeadNotificationsService` (étape 07) |
| `weeklyDigest`         | `WeeklyDigestService` : lundi 8 h (Paris), 7 jours de `DailyStat` |
| `monthlyReport`        | `MonthlyReportService`, `ReportMailService` (étape 13)           |
| `adHocAdvice`          | `AdviceDetectionService` (étape 13)                              |
| `pushOnLead`           | Enregistrée seulement : application mobile à venir               |

## Conservation et purge

Tâche de nuit `privacy-maintenance` (3 h 30, Paris, job scheduler BullMQ : une seule
planification quel que soit le nombre de workers), idempotente :

1. prospects dont `lastActivityAt` dépasse la conservation de leur site (historique en
   cascade), site par site ;
2. exports arrivés à expiration : fichier effacé, statut `EXPIRED` ; exports en attente depuis
   plus de 6 h marqués `FAILED` ;
3. invitations expirées ou acceptées ;
4. suppressions de site demandées depuis plus d'une heure et toujours là : job relancé.

## Export des données

```
Bouton « Exporter » ─▶ POST /sites/:siteId/exports (DataExport PENDING) ─▶ export-data
  worker : requêtes filtrées par siteId ─▶ ZIP (CSV + JSON) ─▶ exports/<siteId>/<id>.zip (privé)
         ─▶ READY, expiresAt = +7 jours ─▶ e-mail « export prêt » (lien vers /parametres/donnees)
Bouton « Télécharger » ─▶ GET /sites/:siteId/exports/:id/download (l'API relaie l'objet S3)
```

- Un export en attente à la fois, et un toutes les 10 minutes au plus.
- L'e-mail ne contient pas de lien direct vers l'archive : un e-mail transféré ne donne pas
  accès aux données, le téléchargement exige une session de propriétaire.
- Jamais exportés : jetons des intégrations, mots de passe, sessions.
- Rejoué après un échec d'e-mail, le job ne refait pas l'archive. Au dernier essai raté,
  l'export passe `FAILED` et le demandeur est prévenu.
- Le bucket expire aussi `exports/*` au bout de 8 jours (`pnpm storage:init`), en filet.

## Suppression du compte

`POST /sites/:siteId/deletion` avec le nom du site recopié (espaces et casse ignorés). Dans la
requête : statut `CLOSED` (le site sort du tableau de bord et des sites publics),
`deletionRequestedAt`, invalidation du cache, job `delete-site`. Le worker, en étapes
rejouables :

1. résilie immédiatement les abonnements Stripe ouverts du client, sans prorata ;
2. purge le cache (Redis puis CDN) tant que les domaines sont connus ;
3. efface `sites/<siteId>/`, `uploads/<siteId>/` et `exports/<siteId>/` ;
4. supprime la ligne du site (cascade) ;
5. supprime le compte des propriétaires qui n'ont plus aucun site (le compte d'un
   collaborateur lui appartient et reste), puis envoie la confirmation.

Les factures restent chez Stripe (obligation comptable). Un domaine acheté par Vitrio n'est
plus renouvelé (sa ligne a disparu) et expire chez le registrar. Les webhooks Stripe reçus
ensuite sont ignorés : le client Stripe ne correspond plus à aucun site.

## Accès et invitations

- Rôles : `OWNER` (tout) et `EDITOR` (site et prospects ; ni abonnement, ni paramètres, ni
  données). 10 accès au plus par site, invitations en attente comprises.
- L'API enregistre l'invitation avec l'empreinte d'un jeton jeté ; le worker tire le vrai
  jeton, enregistre son SHA-256 (le lien précédent cesse de fonctionner) et envoie l'e-mail.
- Lien `/invitation?jeton=…` : aperçu public (`GET /invitations/preview`, limité par IP),
  acceptation par un compte connecté dont l'e-mail est celui invité (usage unique, 7 jours).
  Sans compte, l'inscription revient sur le lien (`?redirect=`) au lieu de lancer l'onboarding.
- Un propriétaire ne peut pas retirer son propre accès : il reste toujours un propriétaire.

## Documents juridiques

`docs/legal/` : registre des traitements et renvoi vers la politique de confidentialité
(page publique `/confidentialite`). **Modèles à faire relire par un juriste** ; la page affiche
un avertissement tant que `PRIVACY_POLICY_REVIEWED` vaut `false`.
