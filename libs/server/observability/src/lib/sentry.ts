import type { ErrorEvent, NodeOptions } from '@sentry/node';
import { sanitizeUrl } from './logging';

export interface SentryEnv {
  SENTRY_DSN?: string;
  SENTRY_ENVIRONMENT?: string;
  /** Version déployée (SHA de l'image, posé par le build). */
  APP_VERSION?: string;
  NODE_ENV?: string;
}

/**
 * Événement Sentry sans donnée personnelle : ni IP, ni cookies, ni en-têtes d'authentification,
 * ni secret dans l'URL. Appliqué à tout événement avant l'envoi.
 */
export function scrubEvent<T extends ErrorEvent>(event: T): T {
  if (event.user) {
    delete event.user.ip_address;
    delete event.user.email;
  }
  const request = event.request;
  if (request) {
    delete request.cookies;
    delete request.data;
    if (request.headers) {
      for (const name of Object.keys(request.headers)) {
        if (
          /^(cookie|authorization|x-forwarded-for|x-real-ip|cf-connecting-ip|x-internal-token)$/i.test(
            name,
          )
        ) {
          delete request.headers[name];
        }
      }
    }
    if (request.url) request.url = sanitizeUrl(request.url);
    delete request.query_string;
  }
  return event;
}

/**
 * Options Sentry d'un service serveur ; `null` sans `SENTRY_DSN` (Sentry désactivé, cas du
 * développement et des tests).
 */
export function sentryOptions(
  env: SentryEnv,
  service: 'api' | 'worker' | 'sites',
): NodeOptions | null {
  const dsn = env.SENTRY_DSN?.trim();
  if (!dsn) return null;
  return {
    dsn,
    environment: env.SENTRY_ENVIRONMENT || env.NODE_ENV || 'development',
    release: env.APP_VERSION || undefined,
    serverName: service,
    initialScope: { tags: { service } },
    // Aucune donnée personnelle collectée (Sentry 11) ; scrubEvent est la seconde barrière.
    dataCollection: {
      userInfo: false,
      cookies: false,
      httpHeaders: {
        request: { allow: ['user-agent', 'content-type', 'accept'] },
        response: false,
      },
      httpBodies: [],
      urlQueryParams: false,
      genAI: { inputs: false, outputs: false },
    },
    // Erreurs seulement : pas de traces de performance (coût, et données de requête).
    tracesSampleRate: 0,
    beforeSend: (event) => scrubEvent(event),
  };
}
