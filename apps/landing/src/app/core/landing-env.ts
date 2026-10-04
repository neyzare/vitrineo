import { InjectionToken } from '@angular/core';

/** Adresses absolues, propres à chaque déploiement (lues au pré-rendu). */
export interface LandingEnv {
  /** Adresse publique de la landing, sans barre finale : canonical, Open Graph, sitemap. */
  siteUrl: string;
  /** Tableau de bord : inscription et connexion. */
  appUrl: string;
}

export const LANDING_ENV = new InjectionToken<LandingEnv>('LANDING_ENV');

const DEFAULTS: LandingEnv = {
  siteUrl: 'http://localhost:4400',
  appUrl: 'http://localhost:4200',
};

/**
 * `LANDING_SITE_URL` et `LANDING_APP_URL` (voir .env.example). En production, toutes deux
 * obligatoires et en https : une landing pré-rendue avec des liens vers localhost serait
 * publiée telle quelle.
 */
export function readLandingEnv(env: Record<string, string | undefined>): LandingEnv {
  const production = env['NODE_ENV'] === 'production';
  const read = (key: string, fallback: string): string => {
    const raw = env[key]?.trim();
    if (!raw) {
      if (production) throw new Error(`${key} est obligatoire en production.`);
      return fallback;
    }
    const url = new URL(raw);
    if (production && url.protocol !== 'https:') {
      throw new Error(`${key} doit être en https en production.`);
    }
    return url.origin + url.pathname.replace(/\/+$/, '');
  };
  return {
    siteUrl: read('LANDING_SITE_URL', DEFAULTS.siteUrl),
    appUrl: read('LANDING_APP_URL', DEFAULTS.appUrl),
  };
}
