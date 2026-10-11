import type { LoggerOptions } from 'pino';

/**
 * Paramètres d'URL dont la valeur peut être journalisée : pagination, filtres et choix sans
 * donnée personnelle. Tous les autres sont masqués (recherche d'un prospect `q`, jetons,
 * adresses e-mail…) : un paramètre ajouté plus tard ne fuit pas par oubli.
 */
const SAFE_PARAMS = new Set([
  'page',
  'pagesize',
  'status',
  'source',
  'period',
  'host',
  'domain',
  'hostname',
  'slug',
  'v',
  'error',
  'fonction',
  'paiement',
  'modele',
  // Réservation en ligne : prestation, jour et heure choisis (aucune donnée personnelle).
  'prestation',
  'jour',
  'heure',
]);

/**
 * Jetons portés par le chemin : aperçu du brouillon (`/apercu/<jeton>/…`, PREVIEW_PATH_PREFIX)
 * et lien d'annulation d'un rendez-vous (`/rendez-vous/annuler/<jeton>`).
 */
const SECRET_PATHS: readonly [RegExp, string][] = [
  [/\/apercu\/[^/?#]+/, '/apercu/[masqué]'],
  [/\/rendez-vous\/annuler\/[^/?#]+/, '/rendez-vous/annuler/[masqué]'],
];

/** URL sans secret ni donnée personnelle (`?q=[masqué]`, `/apercu/[masqué]`). */
export function sanitizeUrl(url: string | undefined): string | undefined {
  if (!url) return url;
  for (const [pattern, replacement] of SECRET_PATHS) url = url.replace(pattern, replacement);
  const query = url.indexOf('?');
  if (query === -1) return url;
  const params = new URLSearchParams(url.slice(query + 1));
  for (const name of [...new Set(params.keys())]) {
    if (!SAFE_PARAMS.has(name.toLowerCase())) params.set(name, '[masqué]');
  }
  const rest = params.toString();
  return rest ? `${url.slice(0, query)}?${decodeURIComponent(rest)}` : url.slice(0, query);
}

/**
 * Chemins jamais écrits dans les journaux : cookies, en-têtes d'authentification et adresses
 * IP (principe 5 de CLAUDE.md : aucune IP conservée, même dans les logs).
 */
export const REDACTED_PATHS = [
  'req.headers.cookie',
  'req.headers.authorization',
  'req.headers["x-internal-token"]',
  'req.headers["x-forwarded-for"]',
  'req.headers["cf-connecting-ip"]',
  'req.headers["x-real-ip"]',
  'req.remoteAddress',
  'req.remotePort',
  'res.headers["set-cookie"]',
];

export interface LoggingEnv {
  service: 'api' | 'worker' | 'sites';
  production: boolean;
  level?: string;
}

/**
 * Options pino communes : JSON d'une ligne en production (lu par Coolify et l'agrégateur de
 * logs), lisible en développement (pino-pretty).
 */
export function loggerOptions({ service, production, level }: LoggingEnv): LoggerOptions {
  return {
    level: level || (production ? 'info' : 'debug'),
    base: { service },
    messageKey: 'msg',
    timestamp: () => `,"time":"${new Date().toISOString()}"`,
    redact: { paths: REDACTED_PATHS, remove: true },
    ...(production
      ? {}
      : { transport: { target: 'pino-pretty', options: { singleLine: true, colorize: true } } }),
  };
}

interface SerializableRequest {
  id?: unknown;
  method?: string;
  url?: string;
  originalUrl?: string;
}

/**
 * Sérialiseurs de pino-http : méthode, chemin (secrets masqués) et statut ; ni en-têtes, ni
 * IP, ni corps.
 */
export const httpSerializers = {
  req: (req: SerializableRequest) => ({
    id: req.id,
    method: req.method,
    url: sanitizeUrl(req.originalUrl ?? req.url),
  }),
  res: (res: { statusCode?: number }) => ({ statusCode: res.statusCode }),
};
