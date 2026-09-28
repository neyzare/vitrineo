import type { Prisma } from '@vitrio/server-prisma';
import { planStepSchema } from '@vitrio/site-schema';
import { effectivePlan, type PlanId, type SubscriptionStatus } from '@vitrio/shared-types';

/** Sélection Prisma suffisante pour la formule effective d'un site. */
export const SITE_PLAN_SELECT = {
  onboarding: true,
  subscription: { select: { plan: true, status: true } },
} as const;

export interface SitePlanRow {
  onboarding: Prisma.JsonValue;
  subscription: { plan: PlanId; status: SubscriptionStatus } | null;
}

/** Formule choisie à l'inscription (sites mis en ligne sans paiement, démo). */
function chosenPlan(onboarding: Prisma.JsonValue): PlanId | null {
  const plan = (onboarding as { plan?: unknown } | null)?.plan;
  const parsed = planStepSchema.safeParse(plan);
  return parsed.success ? parsed.data.plan : null;
}

/** Formule effective du site (`effectivePlan` partagé avec le dashboard). */
export function sitePlan(site: SitePlanRow): PlanId | null {
  return effectivePlan(site.subscription, chosenPlan(site.onboarding));
}
