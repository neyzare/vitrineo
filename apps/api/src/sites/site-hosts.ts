export { canonicalHostname, type SiteDomainRow } from '@weboria/shared-types';

/** Sélection Prisma des domaines nécessaire à `canonicalHostname`. */
export const SITE_DOMAIN_SELECT = {
  hostname: true,
  type: true,
  status: true,
  isPrimary: true,
} as const;
