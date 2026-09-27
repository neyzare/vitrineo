/** Formules d'abonnement Vitrio (prix HT mensuels, en centimes). */
export const PLAN_IDS = ['essentiel', 'pro', 'premium'] as const;

export type PlanId = (typeof PLAN_IDS)[number];

export const PLAN_MONTHLY_PRICE_CENTS: Readonly<Record<PlanId, number>> = {
  essentiel: 2900,
  pro: 5900,
  premium: 9900,
};
