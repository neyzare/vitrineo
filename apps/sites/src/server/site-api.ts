import { INTERNAL_TOKEN_HEADER, normalizeHostname } from '@vitrio/shared-types';
import type { RenderedSite } from '../app/core/site';
import type { SitesEnv } from './env';

export type { RenderedSite };

export type SiteLookup =
  | { kind: 'found'; site: RenderedSite }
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
  env: SitesEnv,
  fetcher: typeof fetch = fetch,
): Promise<SiteLookup> {
  // Host invalide : 404 sans appeler l'API (ni erreur 400 transformée en 503 journalisée).
  const hostname = normalizeHostname(host);
  if (!hostname) return { kind: 'unknown' };
  const url = `${env.internalApiUrl}/internal/sites/by-host?host=${encodeURIComponent(hostname)}`;
  try {
    const response = await fetcher(url, {
      headers: { [INTERNAL_TOKEN_HEADER]: env.internalApiToken, accept: 'application/json' },
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if (response.status === 404) return { kind: 'unknown' };
    if (!response.ok) return { kind: 'unavailable', reason: `API ${response.status}` };
    return { kind: 'found', site: (await response.json()) as RenderedSite };
  } catch (error) {
    return { kind: 'unavailable', reason: String(error) };
  }
}
