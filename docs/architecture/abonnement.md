# Abonnements Stripe (étape 11)

Chaque site a au plus un abonnement Stripe (formule Essentiel, Pro ou Premium, mensuelle ou
annuelle). Stripe est la source de vérité ; la base en garde une copie (`Subscription`,
`Invoice`) écrite **uniquement** par le traitement des webhooks.

```
Dashboard ─POST /billing/checkout─▶ API ─▶ Stripe Checkout ─▶ paiement
                                                           │
Stripe ─webhook─▶ POST /api/webhooks/stripe (signature) ─▶ StripeEvent + job `billing`
                                                           │
Worker ─relit l'objet chez Stripe─▶ Subscription / Invoice ─▶ effets sur le site
          (mise en ligne via l'API interne, pause, réactivation, e-mails)
```

## Catalogue

`pnpm stripe:setup` (idempotent, `tools/stripe/setup.ts`) crée ou met à jour :

- un produit par formule (metadata `vitrio_plan`) ;
- deux prix HT par formule, mensuel et annuel (« 2 mois offerts » : 10 × le mensuel),
  retrouvés par `lookup_key` (`vitrio_pro_monthly`…). Aucun identifiant de prix dans la
  configuration ; un nouveau montant crée un nouveau prix qui reprend la clé ;
- le taux de TVA de 20 % (hors taxes) appliqué aux abonnements ;
- la configuration du portail client (carte, factures, informations de facturation,
  résiliation en fin de période, changement de formule entre nos prix).

## Paiement et gestion

- **Checkout** (`POST /sites/:siteId/billing/checkout`, propriétaire) : refusé si un
  abonnement est déjà en cours (un seul par site). Client Stripe créé une fois (clé
  d'idempotence, `Site.stripeCustomerId`), adresse de facturation obligatoire, numéro de
  TVA intracommunautaire proposé.
- **Portail** (`POST /sites/:siteId/billing/portal`) : ouvert directement sur le parcours
  demandé (`payment_method`, `change_plan` avec le prix visé et prorata, `cancel` en fin de
  période, ou l'accueil). Aucun changement d'abonnement ne passe par notre API.

## Webhooks

`POST /api/webhooks/stripe` : sans session ni contrôle d'origine, corps brut, signature
vérifiée (`STRIPE_WEBHOOK_SECRET`). L'événement est enregistré dans `StripeEvent` (clé =
identifiant Stripe : un rejeu ne crée rien) puis confié au worker ; la réponse est immédiate.

Le worker (`apps/worker/src/billing`) **relit toujours l'objet chez Stripe** avant d'écrire :
l'ordre d'arrivée des événements n'a pas d'importance. Le site est retrouvé par son client
Stripe ; une metadata `vitrio_site_id` qui désignerait un autre site fait refuser
l'événement. Un événement jamais traité (Redis indisponible) est repris par le balayage
toutes les 5 minutes ; le journal est purgé après 90 jours.

Un second abonnement payé pour un site qui en a déjà un (deux Checkout en parallèle) est
annulé aussitôt et journalisé (remboursement à vérifier à la main).

## Inscription payée

À l'étape Formule, `POST /sites/:siteId/onboarding/checkout` vérifie toutes les réponses et
**réserve l'adresse** (domaine en attente et slug du site) avant de partir chez Stripe : un
paiement ne peut pas aboutir à un site impossible à publier. Quand l'abonnement est actif
(3D Secure compris), le worker appelle `POST /api/internal/onboarding/:siteId/launch` (jeton
interne) : la mise en ligne se fait même si l'artisan a fermé l'onglet. La page
`/inscription/paiement` attend cet état puis ouvre l'écran Succès.

`POST …/onboarding/launch` exige un abonnement `ACTIVE` ou `TRIALING`. La mise en ligne
gratuite (`ONBOARDING_FREE_LAUNCH`) n'existe qu'en développement sans Stripe : la
configuration la refuse en production et dès que Stripe est configuré.

## Droits par formule

`PLAN_FEATURES` et `hasFeature` (`libs/shared/types`) : prospects, conseils IA, Search Console
et alertes SMS à partir de Pro ; pages par ville et rendez-vous en Premium. La formule
effective (`sitePlan`, partagée par l'API, le worker et le dashboard) est celle de
l'abonnement s'il donne accès (actif, en essai, ou en relance après un paiement refusé), sinon
la formule choisie à l'inscription (site mis en ligne sans paiement, démo).

- API : `@RequiresFeature('leads')` + `FeatureGuard` (403 `PLAN_REQUIRED` avec la formule
  qui débloque), la formule étant chargée par `SiteAccessGuard` dans la même requête.
- Worker : SMS des demandes urgentes seulement avec `smsAlerts`.
- Dashboard : entrées de navigation verrouillées, `featureGuard` qui mène à l'écran
  Abonnement avec la formule à prendre. La réception des demandes (e-mail) reste pour toutes
  les formules.

## Impayés et mise en pause

1. Paiement refusé (`invoice.payment_failed`) : `Subscription.pastDueSince`, e-mail avec le
   lien de mise à jour de la carte (une fois par facture), bandeau dans le tableau de bord.
   Les droits sont conservés pendant les relances de Stripe (`PAST_DUE`).
2. Relances épuisées : Stripe résilie l'abonnement (réglage du compte : relances sur 7 jours
   puis résiliation), `customer.subscription.deleted` ou `unpaid` → site `SUSPENDED` avec un
   motif (`suspendedReason`), e-mail « site en pause ».
3. Résiliation demandée : le site reste en ligne jusqu'à la fin de la période payée, puis
   même mise en pause.
4. Paiement repris : seul un site mis en pause **pour une raison de facturation** est
   réactivé (une pause décidée pour une autre raison ne l'est pas).

Pause et réactivation passent par l'outbox de purge (`cachePurgePendingSince`) : clés Redis
du site et de ses hôtes supprimées tout de suite, CDN purgé par le job. Filet de sécurité :
un abonnement impayé depuis plus de `BILLING_GRACE_DAYS` + 2 jours est relu chez Stripe.

Un site en pause répond par une page propre à son nom (503, `Retry-After`, `noindex`, cache
court pour revenir vite en ligne) ; ni statistiques ni demandes ne sont acceptées.
