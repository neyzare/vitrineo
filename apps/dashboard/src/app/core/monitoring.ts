import { ErrorHandler, Injectable } from '@angular/core';

/** Configuration servie par le conteneur du dashboard (`/config.json`), écrite au démarrage. */
interface RuntimeConfig {
  sentryDsn?: string;
  environment?: string;
  release?: string;
}

let capture: ((error: unknown) => void) | null = null;

/** Adresse sans query ni fragment. */
export function withoutQuery(url: string): string {
  return url.split(/[?#]/)[0] ?? url;
}

/**
 * Sentry du dashboard, configuré à l'exécution : la même image sert la préproduction et la
 * production (`/config.json` absent en développement : rien n'est chargé). Le SDK n'est
 * téléchargé que si un DSN est configuré. Aucune donnée personnelle : ni IP, ni cookies, ni
 * paramètres d'URL (jetons d'invitation ou de réinitialisation).
 */
export async function startMonitoring(): Promise<void> {
  try {
    const response = await fetch('/config.json', { cache: 'no-store' });
    if (!response.ok) return;
    const config = (await response.json()) as RuntimeConfig;
    if (!config.sentryDsn) return;
    const Sentry = await import('@sentry/angular');
    Sentry.init({
      dsn: config.sentryDsn,
      environment: config.environment || 'production',
      release: config.release || undefined,
      tracesSampleRate: 0,
      dataCollection: {
        userInfo: false,
        cookies: false,
        httpHeaders: false,
        httpBodies: [],
        urlQueryParams: false,
      },
      beforeSend: (event) => {
        delete event.user;
        if (event.request?.url) event.request.url = withoutQuery(event.request.url);
        return event;
      },
      // Navigations et requêtes : jamais de paramètres (jetons d'invitation, de réinitialisation).
      beforeBreadcrumb: (breadcrumb) => {
        const data = breadcrumb.data;
        if (data) {
          for (const key of ['url', 'from', 'to']) {
            if (typeof data[key] === 'string') data[key] = withoutQuery(data[key]);
          }
        }
        return breadcrumb;
      },
    });
    capture = (error) => Sentry.captureException(error);
  } catch {
    // Configuration absente ou illisible : le dashboard fonctionne sans suivi des erreurs.
  }
}

/** Erreurs Angular non gérées : console, puis Sentry s'il est actif. */
@Injectable()
export class MonitoringErrorHandler implements ErrorHandler {
  handleError(error: unknown): void {
    console.error(error);
    capture?.(error);
  }
}
