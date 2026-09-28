import { type DomainStatus, type DomainType, isServableDomain } from '@vitrio/shared-types';

export interface SiteDomainRow {
  hostname: string;
  type: DomainType;
  status: DomainStatus;
  isPrimary: boolean;
}

/**
 * Domaine canonique d'un site parmi ses domaines actifs : le principal, sinon le sous-domaine
 * Vitrio, sinon le premier. `null` quand aucun domaine n'est servi.
 */
export function canonicalHostname(domains: readonly SiteDomainRow[]): string | null {
  const active = domains.filter((domain) => isServableDomain(domain.status));
  const canonical =
    active.find((domain) => domain.isPrimary) ??
    active.find((domain) => domain.type === 'SUBDOMAIN') ??
    active[0];
  return canonical?.hostname ?? null;
}

/** Sélection Prisma des domaines nécessaire à `canonicalHostname`. */
export const SITE_DOMAIN_SELECT = {
  hostname: true,
  type: true,
  status: true,
  isPrimary: true,
} as const;
