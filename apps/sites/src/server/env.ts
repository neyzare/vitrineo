import { DEV_INTERNAL_API_TOKEN, normalizeHostname } from '@weboria/shared-types';

/** Hébergeur des sites, obligatoire dans les mentions légales (LCEN, art. 6). */
export interface HostingProvider {
  name: string;
  address: string;
  phone: string;
}

export interface SitesEnv {
  production: boolean;
  hosting: HostingProvider;
  /** Clé publique Cloudflare Turnstile (obligatoire en production). */
  turnstileSiteKey?: string;
  /** API interne (`…/api`), jamais exposée publiquement en production. */
  internalApiUrl: string;
  internalApiToken: string;
  /**
   * Proxys de confiance devant ce serveur (CDN, Caddy) : l'IP du visiteur est lue dans
   * X-Forwarded-For à cette profondeur. 0 : IP de la connexion (local).
   */
  trustProxyHops: number;
  /**
   * En-tête du CDN qui donne la commune du visiteur (ex. `cf-ipcity`), lu seulement derrière
   * un proxy de confiance : sinon n'importe qui pourrait l'inventer.
   */
  geoCityHeader?: string;
  /**
   * Hôte dédié à l'aperçu des brouillons (éditeur « Mon site »), jamais le domaine d'un client.
   * Déduit de SITES_PREVIEW_URL (même variable que l'API, qui construit les liens).
   */
  previewHost: string;
  /** Origine du dashboard (APP_URL) : seule page autorisée à afficher l'aperçu dans une iframe. */
  dashboardOrigin: string;
}

/** Accès à l'API interne : tout ce dont ont besoin les appels du serveur de rendu. */
export type InternalApiEnv = Pick<SitesEnv, 'internalApiUrl' | 'internalApiToken'>;

/**
 * Configuration du serveur de rendu, validée au démarrage (fail fast) : en production, l'URL
 * et le jeton de l'API interne sont obligatoires ; hors production, valeurs locales par défaut.
 */
export function readSitesEnv(env: NodeJS.ProcessEnv): SitesEnv {
  const production = env['NODE_ENV'] === 'production';
  const internalApiUrl = env['INTERNAL_API_URL'] || (production ? '' : 'http://localhost:3000/api');
  const internalApiToken = env['INTERNAL_API_TOKEN'] || (production ? '' : DEV_INTERNAL_API_TOKEN);

  const errors: string[] = [];
  try {
    const url = new URL(internalApiUrl);
    if (!/^https?:$/.test(url.protocol)) errors.push('INTERNAL_API_URL doit être en http(s).');
  } catch {
    errors.push('INTERNAL_API_URL est obligatoire (URL de l’API interne).');
  }
  if (internalApiToken.length < 32) {
    errors.push('INTERNAL_API_TOKEN est obligatoire (32 caractères au moins).');
  }
  const placeholder = 'À renseigner (HOSTING_PROVIDER_*)';
  const hosting: HostingProvider = {
    name: env['HOSTING_PROVIDER_NAME'] || (production ? '' : placeholder),
    address: env['HOSTING_PROVIDER_ADDRESS'] || (production ? '' : placeholder),
    phone: env['HOSTING_PROVIDER_PHONE'] || (production ? '' : placeholder),
  };
  if (!hosting.name || !hosting.address || !hosting.phone) {
    errors.push(
      'HOSTING_PROVIDER_NAME, HOSTING_PROVIDER_ADDRESS et HOSTING_PROVIDER_PHONE sont obligatoires (mentions légales).',
    );
  }
  const trustProxyHops = Number(env['TRUST_PROXY_HOPS'] || 0);
  if (!Number.isInteger(trustProxyHops) || trustProxyHops < 0 || trustProxyHops > 5) {
    errors.push('TRUST_PROXY_HOPS doit être un entier entre 0 et 5.');
  }
  const geoCityHeader = env['GEO_CITY_HEADER']?.trim().toLowerCase() || undefined;
  if (geoCityHeader && !(trustProxyHops > 0)) {
    errors.push('GEO_CITY_HEADER exige un proxy de confiance (TRUST_PROXY_HOPS ≥ 1).');
  }
  const previewUrl = env['SITES_PREVIEW_URL'] || (production ? '' : 'http://apercu.localhost:4300');
  const appUrl = env['APP_URL'] || (production ? '' : 'http://localhost:4200');
  let previewHost: string | null = null;
  let dashboardOrigin = '';
  try {
    previewHost = normalizeHostname(new URL(previewUrl).host);
    if (production && !previewUrl.startsWith('https://')) previewHost = null;
  } catch {
    previewHost = null;
  }
  if (!previewHost) {
    errors.push('SITES_PREVIEW_URL est obligatoire (adresse https de l’aperçu des brouillons).');
  }
  try {
    dashboardOrigin = new URL(appUrl).origin;
  } catch {
    errors.push('APP_URL est obligatoire (origine du dashboard, qui affiche l’aperçu).');
  }
  const turnstileSiteKey = env['TURNSTILE_SITE_KEY'] || undefined;
  if (production && !turnstileSiteKey) {
    errors.push('TURNSTILE_SITE_KEY est obligatoire en production (formulaire des sites).');
  }
  if (errors.length) throw new Error(`Configuration invalide :\n${errors.join('\n')}`);

  return {
    production,
    hosting,
    ...(turnstileSiteKey ? { turnstileSiteKey } : {}),
    internalApiUrl: internalApiUrl.replace(/\/$/, ''),
    internalApiToken,
    trustProxyHops,
    ...(geoCityHeader ? { geoCityHeader } : {}),
    previewHost: previewHost ?? '',
    dashboardOrigin,
  };
}
