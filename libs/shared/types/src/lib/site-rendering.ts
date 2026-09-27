/**
 * Rendu des sites clients : contrat de l'API interne `GET /api/internal/sites/by-host`
 * (appelée par le SSR de apps/sites uniquement) et règles communes de résolution des domaines.
 */
import type { DomainStatus, SiteStyle } from './enums';
import type { IsoDateTime } from './models';

/**
 * Jeton interne de développement (routes `/api/internal/*`), partagé par défaut entre l'API et
 * le SSR des sites hors production. Jamais accepté en production.
 */
export const DEV_INTERNAL_API_TOKEN = 'dev-internal-token-vitrio-not-for-production';

/** En-tête qui porte le jeton interne. */
export const INTERNAL_TOKEN_HEADER = 'x-internal-token';

/**
 * Seuls les domaines actifs (vérifiés, certificat en place) sont servis. Même règle pour la
 * résolution du Host et pour l'endpoint `ask` de Caddy (étape 12).
 */
export function isServableDomain(status: DomainStatus): boolean {
  return status === 'ACTIVE';
}

/** Couleur principale acceptée dans le CSS d'un site (`#RRGGBB`). */
export const HEX_COLOR = /^#[0-9a-f]{6}$/i;

/**
 * Nom d'hôte normalisé (minuscules, sans port ni point final), ou `null` s'il n'est pas un
 * nom d'hôte valide. Sert de clé de cache : deux écritures d'un même hôte donnent la même clé,
 * deux hôtes différents jamais.
 */
export function normalizeHostname(host: string | null | undefined): string | null {
  if (!host || host.length > 260) return null;
  const hostname = host
    .trim()
    .toLowerCase()
    .replace(/:\d{1,5}$/, '')
    .replace(/\.$/, '');
  const label = '[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?';
  return hostname.length <= 253 && new RegExp(`^${label}(?:\\.${label})+$`).test(hostname)
    ? hostname
    : null;
}

/** Site publié, tel que le SSR le rend. Le contenu est validé par `siteContentSchema`. */
export interface SiteRenderResponse<TContent = unknown> {
  siteId: string;
  name: string;
  trade: string;
  style: SiteStyle;
  primaryColor: string;
  /** Domaine des URL absolues (canonical, sitemap) : jamais le Host de la requête. */
  canonicalHost: string;
  publishedAt: IsoDateTime | null;
  /** Conservation des demandes reçues (politique de confidentialité), en mois. */
  retentionMonths: number;
  content: TContent;
}
