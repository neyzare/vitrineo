/**
 * Rendu des sites clients : contrat de l'API interne `GET /api/internal/sites/by-host`
 * (appelée par le SSR de apps/sites uniquement) et règles communes de résolution des domaines.
 */
import type { DomainStatus, DomainType, SiteFont, SiteStyle } from './enums';
import type { IsoDateTime } from './models';

/**
 * Jeton interne de développement (routes `/api/internal/*`), partagé par défaut entre l'API et
 * le SSR des sites hors production. Jamais accepté en production.
 */
export const DEV_INTERNAL_API_TOKEN = 'dev-internal-token-weboria-not-for-production';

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

/** Couleur principale par défaut des sites (fond du héros de la maquette, token site-hero). */
export const DEFAULT_SITE_COLOR = '#0b3b33';

/**
 * Rapport de contraste WCAG entre une couleur `#RRGGBB` et le blanc (texte des bandeaux
 * colorés). 4,5 au moins pour du texte courant (AA).
 */
export function contrastWithWhite(hex: string): number {
  const channel = (index: number) => {
    const value = parseInt(hex.slice(index, index + 2), 16) / 255;
    return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
  };
  const luminance = 0.2126 * channel(1) + 0.7152 * channel(3) + 0.0722 * channel(5);
  return 1.05 / (luminance + 0.05);
}

/**
 * Couleur utilisable comme fond sous du texte blanc : la couleur choisie si elle est valide et
 * assez sombre, sinon la couleur par défaut (jamais une valeur libre dans le CSS).
 */
export function siteColor(hex: string): string {
  return HEX_COLOR.test(hex) && contrastWithWhite(hex) >= 4.5 ? hex : DEFAULT_SITE_COLOR;
}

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
  /** Typographie ; absente des réponses mises en cache avant son ajout (« Moderne »). */
  font?: SiteFont;
  /** Domaine des URL absolues (canonical, sitemap) : jamais le Host de la requête. */
  canonicalHost: string;
  publishedAt: IsoDateTime | null;
  /** Conservation des demandes reçues (politique de confidentialité), en mois. */
  retentionMonths: number;
  content: TContent;
  /**
   * Droit multipage de la formule (Pro, Premium) : sans lui, toutes les sections s'affichent
   * sur l'accueil. Absent des réponses mises en cache avant son ajout : monopage.
   */
  multiPage?: boolean;
  /**
   * Droit aux pages par ville (Premium) : sans lui, elles ne sont pas servies. Absent des
   * réponses mises en cache avant son ajout : aucune.
   */
  cityPages?: boolean;
  /** Réservation en ligne ouverte (droit Premium et réglage activé) : page `/rendez-vous`. */
  appointments?: boolean;
  /** Aperçu du brouillon (éditeur) : jamais indexé, ni formulaire ni statistiques. */
  preview?: boolean;
}

/**
 * Aperçu du brouillon dans l'éditeur : `<SITES_PREVIEW_URL>/apercu/<jeton>/`, servi par
 * apps/sites sur un hôte dédié (jamais sur le domaine d'un client), sans cache. Le jeton,
 * signé et de courte durée, désigne le site ; il est vérifié par l'API interne
 * (`GET /api/internal/sites/preview?token=`).
 */
export const PREVIEW_PATH_PREFIX = '/apercu/';

/** Forme d'un jeton d'aperçu (`<données>.<signature>`, base64url). */
export const PREVIEW_TOKEN_PATTERN = /^[A-Za-z0-9_-]{10,200}\.[A-Za-z0-9_-]{43}$/;

/** Durée de validité d'un lien d'aperçu. */
export const PREVIEW_TOKEN_TTL_SECONDS = 30 * 60;

/** Site en pause (impayé, fin d'abonnement) : le SSR rend une page d'indisponibilité (503). */
export interface SuspendedSiteResponse {
  suspended: true;
  siteId: string;
  name: string;
}

/** Réponse de `GET /api/internal/sites/by-host`. */
export type SiteHostResponse<TContent = unknown> =
  SiteRenderResponse<TContent> | SuspendedSiteResponse;

export interface SiteDomainRow {
  hostname: string;
  type: DomainType;
  status: DomainStatus;
  isPrimary: boolean;
}

/**
 * Domaine canonique d'un site parmi ses domaines actifs : le principal, sinon le sous-domaine
 * Weboria, sinon le premier. `null` quand aucun domaine n'est servi.
 */
export function canonicalHostname(domains: readonly SiteDomainRow[]): string | null {
  const active = domains.filter((domain) => isServableDomain(domain.status));
  const canonical =
    active.find((domain) => domain.isPrimary) ??
    active.find((domain) => domain.type === 'SUBDOMAIN') ??
    active[0];
  return canonical?.hostname ?? null;
}
