export { sitePlan } from '@weboria/site-schema';

/** Sélection Prisma suffisante pour la formule effective d'un site (`sitePlan`). */
export const SITE_PLAN_SELECT = {
  onboarding: true,
  subscription: { select: { plan: true, status: true } },
} as const;
