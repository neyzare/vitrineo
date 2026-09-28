/** Formules d'abonnement Vitrio (prix HT mensuels, en centimes). */
export const PLAN_IDS = ['essentiel', 'pro', 'premium'] as const;

export type PlanId = (typeof PLAN_IDS)[number];

export const PLAN_MONTHLY_PRICE_CENTS: Readonly<Record<PlanId, number>> = {
  essentiel: 2900,
  pro: 5900,
  premium: 9900,
};

/** Taux de TVA appliqué aux abonnements (France métropolitaine). */
export const VAT_RATE = 0.2;

/** Libellé et promesse de chaque formule (maquettes Onb5Formule et Abonnement). */
export const PLAN_DETAILS: Readonly<Record<PlanId, { label: string; description: string }>> = {
  essentiel: { label: 'Essentiel', description: 'Site, hébergement, domaine et maintenance' },
  pro: { label: 'Pro', description: 'Tout Essentiel, suivi des prospects et conseils IA' },
  premium: { label: 'Premium', description: 'Tout Pro, pages par ville et prise de rendez-vous' },
};
