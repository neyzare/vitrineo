import { DEV_INTERNAL_API_TOKEN } from '@vitrio/shared-types';

export interface SitesEnv {
  production: boolean;
  /** API interne (`…/api`), jamais exposée publiquement en production. */
  internalApiUrl: string;
  internalApiToken: string;
}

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
  if (errors.length) throw new Error(`Configuration invalide :\n${errors.join('\n')}`);

  return { production, internalApiUrl: internalApiUrl.replace(/\/$/, ''), internalApiToken };
}
