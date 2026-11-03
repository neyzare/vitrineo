import { InjectionToken } from '@angular/core';

/** Adresses absolues, propres à chaque déploiement (lues au pré-rendu). */
export interface LandingEnv {
  /** Adresse publique de la landing, sans barre finale : canonical, Open Graph, sitemap. */
  siteUrl: string;
  /** Tableau de bord : inscription et connexion. */
  appUrl: string;
  /**
   * Domaine des sites des clients (`https://weboria.fr`) : sites d'exemple des modèles,
   * `https://modele-<id>.weboria.fr`.
   */
  sitesUrl: string;
}

export const LANDING_ENV = new InjectionToken<LandingEnv>('LANDING_ENV');

const DEFAULTS: LandingEnv = {
  siteUrl: 'http://localhost:4400',
  appUrl: 'http://localhost:4200',
  sitesUrl: 'http://localhost:4300',
};

const LOCAL_HOSTS = new Set(['localhost', '127.0.0.1', '[::1]']);

/**
 * `LANDING_SITE_URL`, `LANDING_APP_URL` et `LANDING_SITES_URL` (voir .env.example). Build de production
 * (`nx run landing:build:production`, qui pose `LANDING_STRICT=1`) : `LANDING_SITE_URL` et `LANDING_APP_URL` obligatoires (`LANDING_SITES_URL` reprend
 * `LANDING_SITE_URL` par défaut),
 * en https et hors localhost, sinon le build échoue. Une landing pré-rendue avec des liens vers
 * localhost ne doit jamais pouvoir être publiée.
 */
export function readLandingEnv(env: Record<string, string | undefined>): LandingEnv {
  const strict = env['LANDING_STRICT'] === '1';
  const read = (key: string, fallback: string): string => {
    const raw = env[key]?.trim();
    if (!raw) {
      if (strict) throw new Error(`${key} est obligatoire pour un build de production.`);
      return fallback;
    }
    let url: URL;
    try {
      url = new URL(raw);
    } catch {
      throw new Error(`${key} n'est pas une adresse valide : ${raw}`);
    }
    if (strict && (url.protocol !== 'https:' || LOCAL_HOSTS.has(url.hostname))) {
      throw new Error(`${key} doit être une adresse https publique pour un build de production.`);
    }
    return url.origin + url.pathname.replace(/\/+$/, '');
  };
  return {
    siteUrl: read('LANDING_SITE_URL', DEFAULTS.siteUrl),
    appUrl: read('LANDING_APP_URL', DEFAULTS.appUrl),
    // Domaine des sites : celui de la landing par défaut (weboria.fr pour les deux en production).
    sitesUrl: env['LANDING_SITES_URL']?.trim()
      ? read('LANDING_SITES_URL', DEFAULTS.sitesUrl)
      : strict
        ? read('LANDING_SITE_URL', DEFAULTS.siteUrl)
        : DEFAULTS.sitesUrl,
  };
}
