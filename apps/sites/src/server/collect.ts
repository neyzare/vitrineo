import {
  ANALYTICS_LIMITS,
  type InternalCollectRequest,
  INTERNAL_TOKEN_HEADER,
  SITE_PATH,
  type SiteEventType,
} from '@vitrio/shared-types';
import type { InternalApiEnv } from './env';

/**
 * Types envoyés par le script du site (codes d'une lettre : le script reste sous 1 ko), et
 * noms complets de l'ancien script (clics seulement), encore en cache chez certains visiteurs.
 */
const EVENT_TYPES: Readonly<Record<string, SiteEventType>> = {
  V: 'PAGE_VIEW',
  C: 'CALL_CLICK',
  M: 'EMAIL_CLICK',
  E: 'ENGAGEMENT',
  CALL_CLICK: 'CALL_CLICK',
  EMAIL_CLICK: 'EMAIL_CLICK',
};

/** Contexte serveur de l'envoi : jamais lu dans le corps envoyé par le navigateur. */
export interface CollectContext {
  host: string;
  clientIp: string;
  userAgent?: string;
  city?: string;
}

/**
 * Statistique envoyée par le script du site (sendBeacon) → requête interne, ou `null` si elle
 * est invalide. Le site, l'IP, l'appareil et la commune viennent du serveur, pas du corps.
 */
export function toCollectRequest(
  body: unknown,
  context: CollectContext,
): InternalCollectRequest | null {
  if (!body || typeof body !== 'object') return null;
  const data = body as Record<string, unknown>;
  const rawType = data['t'] ?? data['type'];
  const type = typeof rawType === 'string' ? EVENT_TYPES[rawType] : undefined;
  const rawPath = data['p'] ?? data['path'];
  const path = typeof rawPath === 'string' ? rawPath : '';
  if (!type || path.length > ANALYTICS_LIMITS.path || !SITE_PATH.test(path)) return null;

  let seconds: number | undefined;
  if (type === 'ENGAGEMENT') {
    const value = Number(data['s']);
    if (!Number.isFinite(value) || value < 1) return null;
    seconds = Math.min(Math.round(value), ANALYTICS_LIMITS.engagedSecondsMax);
  }
  const rawReferrer = data['r'] ?? data['referrer'];
  const referrer =
    typeof rawReferrer === 'string' ? rawReferrer.slice(0, ANALYTICS_LIMITS.referrer) : '';
  return {
    host: context.host,
    clientIp: context.clientIp,
    type,
    path,
    ...(referrer ? { referrer } : {}),
    ...(type === 'PAGE_VIEW' && (data['e'] === 1 || data['e'] === true) ? { entry: true } : {}),
    ...(seconds ? { seconds } : {}),
    ...(context.userAgent
      ? { userAgent: context.userAgent.slice(0, ANALYTICS_LIMITS.userAgent) }
      : {}),
    ...(context.city ? { city: context.city } : {}),
  };
}

/**
 * IP du visiteur : celle de la connexion, ou, derrière `hops` proxys de confiance, l'adresse
 * que le premier d'entre eux a ajoutée à X-Forwarded-For (même règle qu'Express avec
 * `trust proxy = hops`). Les entrées plus à gauche, écrites par le client, sont ignorées.
 */
export function clientIpOf(
  forwardedFor: string | string[] | undefined,
  socketIp: string | undefined,
  hops: number,
): string {
  const chain = (Array.isArray(forwardedFor) ? forwardedFor.join(',') : (forwardedFor ?? ''))
    .split(',')
    .map((entry) => entry.trim())
    .filter(Boolean)
    .reverse();
  const addresses = [socketIp ?? 'inconnue', ...chain];
  return addresses[Math.min(hops, addresses.length - 1)] ?? 'inconnue';
}

/**
 * Commune donnée par le CDN. Cloudflare envoie les caractères accentués en UTF-8 brut, que
 * Node lit en latin-1 : on les redécode. Valeur bornée, sans caractère de contrôle.
 */
export function cityFromHeader(value: string | string[] | undefined): string | undefined {
  const raw = Array.isArray(value) ? value[0] : value;
  if (!raw) return undefined;
  let city = raw;
  if (/[\u0080-ÿ]/.test(raw)) {
    const decoded = Buffer.from(raw, 'latin1').toString('utf8');
    if (!decoded.includes('�')) city = decoded;
  }
  city = city.replace(/[\p{Cc}]/gu, '').trim();
  return city && city.length <= ANALYTICS_LIMITS.city ? city : undefined;
}

/**
 * Relais en cours au plus : si l'API ralentit, les statistiques au-delà sont abandonnées
 * plutôt que d'accumuler des requêtes en attente (mémoire, sockets).
 */
export const MAX_IN_FLIGHT = 500;
let inFlight = 0;

/** Transmet la statistique ; les erreurs sont ignorées (une statistique perdue n'est pas grave). */
export async function submitCollect(
  request: InternalCollectRequest,
  env: InternalApiEnv,
  fetcher: typeof fetch = fetch,
): Promise<void> {
  if (inFlight >= MAX_IN_FLIGHT) return;
  inFlight += 1;
  try {
    const response = await fetcher(`${env.internalApiUrl}/internal/sites/collect`, {
      method: 'POST',
      headers: {
        [INTERNAL_TOKEN_HEADER]: env.internalApiToken,
        'content-type': 'application/json',
      },
      body: JSON.stringify(request),
      signal: AbortSignal.timeout(3_000),
    });
    // Corps consommé : la connexion keep-alive retourne au pool.
    await response.body?.cancel();
  } catch {
    // Statistique perdue : sans conséquence pour le visiteur.
  } finally {
    inFlight -= 1;
  }
}
