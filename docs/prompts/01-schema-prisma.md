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
