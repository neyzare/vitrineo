import {
  INTERNAL_TOKEN_HEADER,
  normalizeHostname,
  PREVIEW_TOKEN_PATTERN,
  type SuspendedSiteResponse,
} from '@weboria/shared-types';
import type { RenderedSite } from '../app/core/site';
import type { InternalApiEnv } from './env';

export type { RenderedSite };

export type SiteLookup =
  | { kind: 'found'; site: RenderedSite }
  /** Site en pause : page d'indisponibilité (503), sans contenu. */
  | { kind: 'suspended'; name: string }
  | { kind: 'unknown' }
  | { kind: 'unavailable'; reason: string };

/** Délai maximal d'une résolution : au-delà, 503 (le CDN sert sa copie grâce à stale-if-error). */
const TIMEOUT_MS = 3_000;

/**
 * Site publié pour ce Host, via l'API interne (qui le met en cache dans Redis). Une seule
 * requête par page rendue ; aucune donnée gardée ici entre deux requêtes (pas de cache en
 * mémoire : il pourrait mélanger les sites).
 */
export async function lookupSite(
  host: string | undefined,
  env: InternalApiEnv,
  fetcher: typeof fetch = fetch,
): Promise<SiteLookup> {
  // Host invalide : 404 sans appeler l'API (ni erreur 400 transformée en 503 journalisée).
  const hostname = normalizeHostname(host);
  if (!hostname) return { kind: 'unknown' };
  return fetchSite(`/internal/sites/by-host?host=${encodeURIComponent(hostname)}`, env, fetcher);
}

/**
 * Brouillon d'un site pour un jeton d'aperçu (lien signé de l'éditeur). Jeton mal formé,
 * expiré ou invalide : `unknown`. Jamais mis en cache.
 */
export async function lookupPreview(
  token: string,
  env: InternalApiEnv,
  fetcher: typeof fetch = fetch,
): Promise<SiteLookup> {
  if (!PREVIEW_TOKEN_PATTERN.test(token)) return { kind: 'unknown' };
  return fetchSite(`/internal/sites/preview?token=${encodeURIComponent(token)}`, env, fetcher);
}

async function fetchSite(
  path: string,
  env: InternalApiEnv,
  fetcher: typeof fetch,
): Promise<SiteLookup> {
  try {
    const response = await fetcher(`${env.internalApiUrl}${path}`, {
      headers: { [INTERNAL_TOKEN_HEADER]: env.internalApiToken, accept: 'application/json' },
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if (response.status === 404) return { kind: 'unknown' };
    if (!response.ok) return { kind: 'unavailable', reason: `API ${response.status}` };
    const body = (await response.json()) as RenderedSite | SuspendedSiteResponse;
    if ('suspended' in body && body.suspended) return { kind: 'suspended', name: body.name };
    return { kind: 'found', site: body as RenderedSite };
  } catch (error) {
    return { kind: 'unavailable', reason: String(error) };
  }
}
