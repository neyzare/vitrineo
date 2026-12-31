import type { LoggerOptions } from 'pino';

/**
 * Paramètres d'URL jamais journalisés : jeton interne de `ask` (Caddy), jeton d'invitation ou
 * de réinitialisation, jeton d'aperçu, page de retour (elle peut contenir un jeton d'invitation).
 */
const SECRET_PARAMS = ['token', 'jeton', 'key', 'code', 'state', 'signature', 'redirect'];

/** Jeton d'aperçu dans le chemin (`/apercu/<jeton>/…`, PREVIEW_PATH_PREFIX). */
const PREVIEW_PATH = /\/apercu\/[^/?#]+/;

/** URL sans les valeurs des paramètres secrets (`?token=[masqué]`, `/apercu/[masqué]`). */
export function sanitizeUrl(url: string | undefined): string | undefined {
  if (!url) return url;
  url = url.replace(PREVIEW_PATH, '/apercu/[masqué]');
  const query = url.indexOf('?');
  if (query === -1) return url;
  const params = new URLSearchParams(url.slice(query + 1));
  for (const name of [...params.keys()]) {
    if (SECRET_PARAMS.includes(name.toLowerCase())) params.set(name, '[masqué]');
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
