import type { BillingInterval, SubscriptionStatus } from './enums';

/** Formules d'abonnement Weboria (prix HT mensuels, en centimes). */
export const PLAN_IDS = ['essentiel', 'pro', 'premium'] as const;

export type PlanId = (typeof PLAN_IDS)[number];

export const PLAN_MONTHLY_PRICE_CENTS: Readonly<Record<PlanId, number>> = {
  essentiel: 2900,
  pro: 5900,
  premium: 9900,
};

/** Taux de TVA appliqué aux abonnements (France métropolitaine). */
export const VAT_RATE = 0.2;

/** Prix HT par période, en centimes : l'annuel offre 2 mois (10 × le mensuel). */
export const PLAN_PRICE_CENTS: Readonly<Record<PlanId, Record<BillingInterval, number>>> = {
  essentiel: { MONTH: 2900, YEAR: 29000 },
  pro: { MONTH: 5900, YEAR: 59000 },
  premium: { MONTH: 9900, YEAR: 99000 },
};

/** Clé de recherche du prix Stripe (`lookup_key`), posée par `tools/stripe/setup.ts`. */
export function stripeLookupKey(plan: PlanId, interval: BillingInterval): string {
  return `weboria_${plan}_${interval === 'MONTH' ? 'monthly' : 'yearly'}`;
}

interface PlanDetails {
  label: string;
  /** Promesse courte (maquette Onb5Formule). */
  description: string;
  /** Accroche de la carte (maquette AppAbonnement). */
  tagline: string;
  /** Ce qui est inclus, dans l'ordre de la maquette. */
  includes: readonly string[];
  /** Ce qui ne l'est pas (grisé) : incite à monter en gamme. */
  excludes: readonly string[];
}

/** Libellé et promesse de chaque formule (maquettes Onb5Formule et AppAbonnement). */
export const PLAN_DETAILS: Readonly<Record<PlanId, PlanDetails>> = {
  essentiel: {
    label: 'Essentiel',
    description: 'Site, hébergement, domaine et maintenance',
    tagline: 'Un site pro en ligne, entretenu pour vous.',
    includes: [
      'Site adapté à votre métier',
      'Hébergement, SSL et sauvegardes',
      'Nom de domaine inclus',
      'Maintenance et mises à jour',
      'Statistiques de base',
    ],
    excludes: ['Suivi des prospects', 'Rapport mensuel IA'],
  },
  pro: {
    label: 'Pro',
    description: 'Tout Essentiel, suivi des prospects et conseils IA',
    tagline: 'Votre site devient un outil pour trouver des clients.',
    includes: [
      'Tout Essentiel, et en plus :',
      'Suivi des prospects et mini-CRM',
      'Statistiques avancées et Search Console',
      'Rapport mensuel et conseils IA',
      'Modèles Pro : Éditorial, Atelier noir, Bistrot',
      'Alertes SMS pour les urgences',
      'Adresse e-mail pro',
    ],
    excludes: ['Pages par ville', 'Éditeur avancé'],
  },
  premium: {
    label: 'Premium',
    description: 'Tout Pro, pages par ville et prise de rendez-vous',
    tagline: 'Pour dominer les recherches de votre secteur.',
    includes: [
      'Tout Pro, et en plus :',
      'Pages par ville pour le référencement local',
      'Prise de rendez-vous en ligne',
      'Éditeur avancé : sections et pages à votre main',
      'Modèles Premium : Prestige, Galerie, Horizon',
      'Réponses aux avis assistées',
      '2 modifications par mois faites pour vous',
      'Support prioritaire par téléphone',
    ],
    excludes: [],
  },
};

/** Fonctionnalités réservées à certaines formules (droits vérifiés par l'API et le dashboard). */
export const PLAN_FEATURES = [
  'leads',
  'advice',
  'searchConsole',
  'smsAlerts',
  'cityPages',
  'appointments',
  'multiPage',
  'advancedEditor',
  'proModels',
  'premiumModels',
] as const;
export type PlanFeature = (typeof PLAN_FEATURES)[number];

const ENTITLEMENTS: Readonly<Record<PlanId, readonly PlanFeature[]>> = {
  essentiel: [],
  pro: ['leads', 'advice', 'searchConsole', 'smsAlerts', 'multiPage', 'proModels'],
  premium: [
    'leads',
    'advice',
    'searchConsole',
    'smsAlerts',
    'cityPages',
    'appointments',
    'multiPage',
    'advancedEditor',
    'proModels',
    'premiumModels',
  ],
};

export function hasFeature(plan: PlanId | null, feature: PlanFeature): boolean {
  return !!plan && ENTITLEMENTS[plan].includes(feature);
}

/** Formule la moins chère qui donne une fonctionnalité (« Passer à Pro »). */
export function planFor(feature: PlanFeature): PlanId {
  return PLAN_IDS.find((plan) => ENTITLEMENTS[plan].includes(feature)) ?? 'premium';
}

/**
 * Statuts d'abonnement qui donnent accès aux fonctionnalités de la formule. `PAST_DUE` en
 * fait partie : Stripe relance le paiement pendant la période de grâce, puis résilie.
 */
export const ACCESS_STATUSES: readonly SubscriptionStatus[] = ['ACTIVE', 'TRIALING', 'PAST_DUE'];

/**
 * Formule effective d'un site, source unique de l'API (droits) et du dashboard : celle de
 * l'abonnement s'il donne accès ; sans abonnement (site mis en ligne sans paiement, en
 * développement, ou démo), la formule choisie à l'inscription.
 */
export function effectivePlan(
  subscription: { plan: PlanId; status: SubscriptionStatus } | null,
  chosenPlan: PlanId | null,
): PlanId | null {
  if (subscription) return ACCESS_STATUSES.includes(subscription.status) ? subscription.plan : null;
  return chosenPlan;
}
