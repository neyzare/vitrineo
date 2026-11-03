import {
  AngularNodeAppEngine,
  createNodeRequestHandler,
  isMainModule,
  writeResponseToNodeResponse,
} from '@angular/ssr/node';
import {
  normalizeHostname,
  PREVIEW_PATH_PREFIX,
  PREVIEW_TOKEN_PATTERN,
} from '@weboria/shared-types';
import * as Sentry from '@sentry/node';
import { loggerOptions, sentryOptions } from '@weboria/server-observability';
import express, { type ErrorRequestHandler } from 'express';
import { existsSync } from 'node:fs';
import type { Server } from 'node:http';
import { dirname, resolve } from 'node:path';
import pino from 'pino';
import { fileURLToPath } from 'node:url';
import type { BookingState } from './app/core/site';
import {
  appointmentByToken,
  bookingValues,
  cancelAppointment,
  fetchAvailability,
  submitAppointment,
  toAppointmentRequest,
} from './server/booking';
import { cityFromHeader, clientIpOf, submitCollect, toCollectRequest } from './server/collect';
import {
  FORBIDDEN_PAGE,
  formPagePath,
  hiddenCityPageRedirect,
  hiddenPageRedirect,
  NOT_FOUND_PAGE,
  PREVIEW_EXPIRED_PAGE,
  robotsTxt,
  sitemapXml,
  stripClientScripts,
  suspendedPage,
  UNAVAILABLE_PAGE,
  withBaseHref,
} from './server/documents';
import { readSitesEnv } from './server/env';
import { securityHeaders } from './server/security-headers';
import {
  isSameSiteRequest,
  isSpamTrap,
  submitLead,
  submittedValues,
  toLeadRequest,
} from './server/lead-form';
import { lookupPreview, lookupSite, type RenderedSite } from './server/site-api';

// Hors production, le .env du dépôt (INTERNAL_API_URL, INTERNAL_API_TOKEN) s'il existe.
if (process.env['NODE_ENV'] !== 'production' && existsSync('.env')) {
  process.loadEnvFile('.env');
}
/** Sites d'exemple des modèles : une heure au CDN, aucune purge (contenu issu du code). */
const PREVIEW_SAMPLE_CACHE_CONTROL = 'public, max-age=0, s-maxage=3600';
const env = readSitesEnv(process.env);

// Journaux JSON (pino) sans IP ni cookie ; Sentry côté serveur seulement (jamais dans les pages
// des clients), désactivé sans SENTRY_DSN.
// Toujours en JSON, sans transport : le bundle serveur est un module ESM, où le transport
// pino-pretty (fil d'exécution séparé, `__dirname`) ne fonctionne pas.
const logger = pino(
  loggerOptions({ service: 'sites', production: true, level: process.env['LOG_LEVEL'] }),
);
const sentry = sentryOptions(process.env, 'sites');
if (sentry) Sentry.init(sentry);

const serverDistFolder = dirname(fileURLToPath(import.meta.url));
const browserDistFolder = resolve(serverDistFolder, '../browser');

/**
 * Pages d'un site : servies par le CDN, invalidées à la publication (purge par hôte). En cas
 * d'erreur du serveur, le CDN continue de servir sa copie un jour (stale-if-error).
 */
const PAGE_CACHE_CONTROL =
  'public, max-age=0, s-maxage=86400, stale-while-revalidate=604800, stale-if-error=86400';
/** Réponses 404 : courtes, pour qu'un domaine tout juste activé réponde vite. */
const NOT_FOUND_CACHE_CONTROL = 'public, max-age=0, s-maxage=60';
/** Erreurs : jamais mises en cache (une panne ne doit pas se transformer en 404 durable). */
const ERROR_CACHE_CONTROL = 'no-store';

const app = express();
app.disable('x-powered-by');
// En-têtes de sécurité de toutes les réponses (l'aperçu redéfinit `frame-ancestors`).
app.use(securityHeaders);

// Sonde de vie (healthcheck Docker) : ne dépend ni de l'API ni du Host demandé.
app.get('/healthz', (_req, res) => {
  res.setHeader('cache-control', ERROR_CACHE_CONTROL).type('text/plain').send('ok');
});

// Chaque client a son propre domaine : la liste ne peut pas être figée ici. Un domaine
// inconnu donne une 404 à la résolution du site (API interne). Aucun appel HTTP relatif
// n'est fait côté serveur : l'API interne a une URL absolue.
const angularApp = new AngularNodeAppEngine({ allowedHosts: ['*'] });

/** Fichiers du build dont le nom contient un hash (ex. main-AB12CD34.js). */
const HASHED_ASSET = /-[A-Z0-9]{8}\.(?:js|mjs|css|woff2)$/;

// Fichiers statiques (CSS, polices) : communs à tous les sites, sans donnée d'un client.
const staticFiles = express.static(browserDistFolder, {
  index: false,
  redirect: false,
  setHeaders: (res, filePath) => {
    res.setHeader(
      'cache-control',
      HASHED_ASSET.test(filePath) ? 'public, max-age=31536000, immutable' : 'public, max-age=3600',
    );
  },
});
app.use(staticFiles);

// L'URL de la requête ne doit dépendre que du Host réel : on ignore les en-têtes
// X-Forwarded-* (sinon une page mise en cache par le CDN pourrait être empoisonnée).
// Les URL absolues (canonical, og:url, sitemap) viennent du domaine stocké en base.
// À revoir derrière un proxy de confiance (étape 16).
app.use((req, _res, next) => {
  delete req.headers['x-forwarded-host'];
  delete req.headers['x-forwarded-proto'];
  delete req.headers['x-forwarded-port'];
  delete req.headers['x-forwarded-prefix'];
  delete req.headers['forwarded'];
  next();
});

/**
 * Aperçu du brouillon (iframe de l'éditeur « Mon site ») : `/apercu/<jeton>/<page>` sur l'hôte
 * dédié (SITES_PREVIEW_URL), jamais sur le domaine d'un client. Le jeton signé désigne le
 * site ; l'API interne le vérifie et renvoie le brouillon. Jamais mis en cache ni indexé,
 * affichable seulement dans le dashboard, sans formulaire actif ni statistiques.
 */
const PREVIEW_ROUTE = new RegExp(`^${PREVIEW_PATH_PREFIX}([^/]+)(/.*)?$`);
/** Fichiers du build (à la racine de l'hôte) : les pages d'aperçu y renvoient en absolu. */
const PREVIEW_ASSET = /^\/[\w.-]+\.(?:css|js|mjs|woff2|ico|svg|png|webp)$/;

app.use((req, res, next) => {
  if (normalizeHostname(req.headers.host) !== env.previewHost) {
    next();
    return;
  }
  res.setHeader('cache-control', ERROR_CACHE_CONTROL);
  res.setHeader('x-robots-tag', 'noindex, nofollow');
  // Le jeton est dans l'URL : il ne doit fuiter vers aucun autre site.
  res.setHeader('referrer-policy', 'no-referrer');
  res.setHeader('content-security-policy', `frame-ancestors ${env.dashboardOrigin}`);

  // Fichiers du build (feuilles de style, polices) : servis à la racine, comme sur les sites.
  if (PREVIEW_ASSET.test(req.path)) {
    next();
    return;
  }
  const match = PREVIEW_ROUTE.exec(req.path);
  const token = match?.[1] ?? '';
  if (!match || !PREVIEW_TOKEN_PATTERN.test(token)) {
    res.status(404).type('html').send(NOT_FOUND_PAGE);
    return;
  }
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    res.status(405).setHeader('allow', 'GET, HEAD').end();
    return;
  }
  const baseHref = `${PREVIEW_PATH_PREFIX}${token}/`;
  const page = match[2];
  if (!page) {
    res.redirect(302, baseHref);
    return;
  }

  lookupPreview(token, env)
    .then(async (lookup) => {
      if (lookup.kind === 'unknown') {
        res.status(404).type('html').send(PREVIEW_EXPIRED_PAGE);
        return;
      }
      if (lookup.kind !== 'found') {
        // L'API ne renvoie jamais un aperçu « en pause » : traité comme une panne.
        logger.error(
          `Aperçu impossible : ${lookup.kind === 'unavailable' ? lookup.reason : lookup.kind}`,
        );
        res.status(503).type('html').send(UNAVAILABLE_PAGE);
        return;
      }
      // URL complète (base comprise) : le routeur retire lui-même la base (APP_BASE_HREF).
      const response = await angularApp.handle(
        new Request(`http://${env.previewHost}${baseHref}${page.slice(1)}`, {
          headers: { host: env.previewHost, accept: 'text/html' },
        }),
        { site: { ...lookup.site, preview: true }, hosting: env.hosting, form: {}, baseHref },
      );
      if (!response) {
        next();
        return;
      }
      const html = withBaseHref(
        stripClientScripts(await response.text(), { preview: true }),
        baseHref,
      );
      res.status(response.status).type('html').send(html);
    })
    .catch(next);
});

/** IP du visiteur (limitation de débit, Turnstile) : jamais conservée. */
function clientIp(req: express.Request): string {
  return clientIpOf(req.headers['x-forwarded-for'], req.socket.remoteAddress, env.trustProxyHops);
}

// Statistiques anonymes envoyées par le script du site (sendBeacon). Avant la résolution du
// site : ce chemin, appelé à chaque page vue, ne coûte qu'un relais vers l'API (qui résout le
// Host dans son cache). Réponse immédiate, relais sans attendre. `/e` : ancien nom (clics).
const collect: express.RequestHandler = (req, res) => {
  res.setHeader('cache-control', ERROR_CACHE_CONTROL);
  const host = normalizeHostname(req.headers.host);
  if (!isSameSiteRequest(req.headers as Record<string, string>)) {
    res.status(403).end();
    return;
  }
  res.status(204).end();
  if (!host) return;
  const request = toCollectRequest(req.body, {
    host,
    clientIp: clientIp(req),
    userAgent: req.get('user-agent'),
    city: env.geoCityHeader ? cityFromHeader(req.headers[env.geoCityHeader]) : undefined,
  });
  if (request) void submitCollect(request, env);
};
const collectBody = express.json({ limit: '2kb', type: () => true });
app.post('/collect', collectBody, collect);
app.post('/e', collectBody, collect);

// Site servi pour ce Host, résolu une fois par requête.
app.use((req, res, next) => {
  lookupSite(req.headers.host, env)
    .then((lookup) => {
      if (lookup.kind === 'found') {
        res.locals['site'] = lookup.site;
        next();
        return;
      }
      if (lookup.kind === 'unknown') {
        res.status(404).setHeader('cache-control', NOT_FOUND_CACHE_CONTROL).type('html');
        res.send(NOT_FOUND_PAGE);
        return;
      }
      if (lookup.kind === 'suspended') {
        // 503 temporaire (les moteurs gardent le site indexé), cache court : le site revient
        // en ligne dès le paiement, sans attendre l'expiration du CDN.
        res
          .status(503)
          .setHeader('retry-after', '86400')
          .setHeader('cache-control', NOT_FOUND_CACHE_CONTROL)
          .setHeader('x-robots-tag', 'noindex')
          .type('html');
        res.send(suspendedPage(lookup.name));
        return;
      }
      logger.error(`Résolution du site impossible (${req.headers.host}) : ${lookup.reason}`);
      res.status(503).setHeader('cache-control', ERROR_CACHE_CONTROL).type('html');
      res.send(UNAVAILABLE_PAGE);
    })
    .catch(next);
});

// Formulaire de demande : vrai formulaire HTML envoyé au domaine du site (sans JavaScript).
// Envoi réussi : redirection vers /merci (Post/Redirect/Get). Envoi refusé : la page d'accueil
// est rendue de nouveau avec la saisie et un message qui reçoit le focus (jamais mise en cache).
app.post('/demande', express.urlencoded({ extended: false, limit: '16kb' }), (req, res, next) => {
  const site = res.locals['site'] as RenderedSite;
  res.setHeader('cache-control', ERROR_CACHE_CONTROL);
  const body = (req.body ?? {}) as Record<string, unknown>;
  if (!isSameSiteRequest(req.headers as Record<string, string>)) {
    res.status(403).type('html').send(FORBIDDEN_PAGE);
    return;
  }
  if (isSpamTrap(body)) {
    res.redirect(303, '/merci');
    return;
  }
  submitLead(toLeadRequest(body, req.headers.host ?? '', clientIp(req), req.get('user-agent')), env)
    .then(async (outcome) => {
      if (outcome.kind === 'sent') return res.redirect(303, '/merci');
      if (outcome.kind === 'unknown-site') return res.status(404).type('html').send(NOT_FOUND_PAGE);
      // Page qui contient le formulaire (accueil, ou page Contact d'un site multipage) :
      // calculée depuis le contenu, jamais depuis la requête.
      const page = await angularApp.handle(
        new Request(`http://${req.headers.host ?? 'localhost'}${formPagePath(site)}`, {
          headers: { host: req.headers.host ?? '', accept: 'text/html' },
        }),
        {
          site,
          hosting: env.hosting,
          form: {
            ...(env.turnstileSiteKey ? { turnstileSiteKey: env.turnstileSiteKey } : {}),
            submission: { error: outcome.message, values: submittedValues(body) },
          },
        },
      );
      if (!page) return next();
      res
        .status(outcome.status)
        .type('html')
        .send(stripClientScripts(await page.text()));
      return undefined;
    })
    .catch(next);
});

// --- Réservation en ligne (Premium) ------------------------------------------------------
// Pages rendues avec les données de l'API interne (créneaux, envoi refusé, lien d'annulation),
// jamais mises en cache : les créneaux changent à chaque réservation.
const BOOKING_CACHE_CONTROL = 'private, no-store';

async function renderBooking(
  req: express.Request,
  res: express.Response,
  path: string,
  booking: BookingState,
  status = 200,
): Promise<void> {
  const site = res.locals['site'] as RenderedSite;
  const page = await angularApp.handle(
    new Request(`http://${req.headers.host ?? 'localhost'}${path}`, {
      headers: { host: req.headers.host ?? '', accept: 'text/html' },
    }),
    {
      site,
      hosting: env.hosting,
      booking,
      form: env.turnstileSiteKey ? { turnstileSiteKey: env.turnstileSiteKey } : {},
    },
  );
  if (!page) {
    res
      .status(404)
      .setHeader('cache-control', NOT_FOUND_CACHE_CONTROL)
      .type('html')
      .send(NOT_FOUND_PAGE);
    return;
  }
  res
    .status(page.status === 200 ? status : page.status)
    .setHeader('cache-control', BOOKING_CACHE_CONTROL)
    .type('html')
    .send(stripClientScripts(await page.text()));
}

app.get(/^\/rendez-vous\/?$/, (req, res, next) => {
  const site = res.locals['site'] as RenderedSite;
  // Réservation fermée : 404 d'Angular (la route ne correspond pas).
  if (site.appointments !== true) {
    next();
    return;
  }
  fetchAvailability(req.headers.host ?? '', clientIp(req), env)
    .then((availability) => renderBooking(req, res, req.originalUrl, { availability }))
    .catch(next);
});

app.post(
  '/rendez-vous',
  express.urlencoded({ extended: false, limit: '16kb' }),
  (req, res, next) => {
    const site = res.locals['site'] as RenderedSite;
    const body = (req.body ?? {}) as Record<string, unknown>;
    if (!isSameSiteRequest(req.headers as Record<string, string>)) {
      res
        .status(403)
        .setHeader('cache-control', ERROR_CACHE_CONTROL)
        .type('html')
        .send(FORBIDDEN_PAGE);
      return;
    }
    const request = toAppointmentRequest(
      body,
      req.headers.host ?? '',
      clientIp(req),
      req.get('user-agent'),
    );
    const query = new URLSearchParams({
      prestation: request.service,
      jour: request.day,
      heure: request.time,
    }).toString();
    if (isSpamTrap(body)) {
      res.redirect(303, `/rendez-vous/confirme?${query}`);
      return;
    }
    if (site.appointments !== true) {
      next();
      return;
    }
    submitAppointment(request, env)
      .then(async (outcome) => {
        if (outcome.kind === 'booked') return res.redirect(303, `/rendez-vous/confirme?${query}`);
        if (outcome.kind === 'unknown-site') {
          return res.status(404).type('html').send(NOT_FOUND_PAGE);
        }
        // Créneau pris entre-temps : retour au choix du jour, sans l'heure.
        const back =
          outcome.status === 409
            ? `prestation=${encodeURIComponent(request.service)}&jour=${request.day}`
            : query;
        const availability = await fetchAvailability(req.headers.host ?? '', clientIp(req), env);
        return renderBooking(
          req,
          res,
          `/rendez-vous?${back}`,
          { availability, submission: { error: outcome.message, values: bookingValues(body) } },
          outcome.status,
        );
      })
      .catch(next);
  },
);

app.get(/^\/rendez-vous\/annuler\/([A-Za-z0-9_-]{20,100})\/?$/, (req, res, next) => {
  const token = req.path.split('/')[3] ?? '';
  appointmentByToken(req.headers.host ?? '', token, env)
    .then((appointment) =>
      renderBooking(
        req,
        res,
        req.path,
        { cancellation: { appointment, done: false } },
        appointment ? 200 : 404,
      ),
    )
    .catch(next);
});

app.post(
  /^\/rendez-vous\/annuler\/([A-Za-z0-9_-]{20,100})\/?$/,
  express.urlencoded({ extended: false, limit: '1kb' }),
  (req, res, next) => {
    if (!isSameSiteRequest(req.headers as Record<string, string>)) {
      res
        .status(403)
        .setHeader('cache-control', ERROR_CACHE_CONTROL)
        .type('html')
        .send(FORBIDDEN_PAGE);
      return;
    }
    const host = req.headers.host ?? '';
    const token = req.path.split('/')[3] ?? '';
    cancelAppointment(host, token, env)
      .then(async (done) => {
        const appointment = await appointmentByToken(host, token, env);
        return renderBooking(
          req,
          res,
          req.path,
          { cancellation: { appointment, done } },
          done ? 200 : 503,
        );
      })
      .catch(next);
  },
);

// Page d'un site multipage qui n'est plus affichée (formule sans le multipage, sections
// désactivées) : redirection temporaire (302, l'état peut s'inverser) vers sa première
// section sur l'accueil, plutôt qu'une 404 pour une adresse déjà indexée.
app.get(/^\/([a-z0-9-]{1,40})\/?$/, (req, res, next) => {
  const target = hiddenPageRedirect(
    res.locals['site'] as RenderedSite,
    req.path.replace(/^\/|\/$/g, ''),
  );
  if (!target) {
    next();
    return;
  }
  res.setHeader('cache-control', PAGE_CACHE_CONTROL);
  res.redirect(302, target);
});

// Page par ville qui n'est plus servie (formule sans le droit) : même principe, vers l'accueil.
app.get(/^\/ville\/([a-z0-9-]{1,40})\/?$/, (req, res, next) => {
  const target = hiddenCityPageRedirect(
    res.locals['site'] as RenderedSite,
    req.path.replace(/^\/ville\/|\/$/g, ''),
  );
  if (!target) {
    next();
    return;
  }
  res.setHeader('cache-control', PAGE_CACHE_CONTROL);
  res.redirect(302, target);
});

app.get('/robots.txt', (_req, res) => {
  res.setHeader('cache-control', PAGE_CACHE_CONTROL).type('text/plain');
  res.send(robotsTxt(res.locals['site'] as RenderedSite));
});

app.get('/sitemap.xml', (_req, res, next) => {
  const site = res.locals['site'] as RenderedSite;
  // Site d'exemple : jamais indexé, pas de plan du site (404 d'Angular).
  if (site.preview) {
    next();
    return;
  }
  res.setHeader('cache-control', PAGE_CACHE_CONTROL).type('application/xml');
  res.send(sitemapXml(site));
});

// Rendu Angular : le site passe par le contexte de la requête (REQUEST_CONTEXT), jamais par
// un état global du serveur.
app.use((req, res, next) => {
  const site = res.locals['site'] as RenderedSite;
  angularApp
    .handle(req, {
      site,
      hosting: env.hosting,
      // Site d'exemple (formulaire désactivé) : pas de Turnstile, script tiers inutile.
      form: env.turnstileSiteKey && !site.preview ? { turnstileSiteKey: env.turnstileSiteKey } : {},
    })
    .then(async (response) => {
      if (!response) {
        next();
        return;
      }
      if (!response.headers.has('cache-control')) {
        response.headers.set(
          'cache-control',
          response.ok
            ? // Site d'exemple : aucune purge à la publication, cache court (catalogue du code).
              site.preview
              ? PREVIEW_SAMPLE_CACHE_CONTROL
              : PAGE_CACHE_CONTROL
            : response.status === 404
              ? NOT_FOUND_CACHE_CONTROL
              : ERROR_CACHE_CONTROL,
        );
      }
      // Site d'exemple d'un modèle : jamais indexé, quel que soit le moteur.
      if (site.preview) {
        response.headers.set('x-robots-tag', 'noindex');
      }
      if (!response.headers.get('content-type')?.includes('text/html')) {
        return writeResponseToNodeResponse(response, res);
      }
      // Site d'exemple : sans le script de statistiques (rien à mesurer).
      const html = stripClientScripts(await response.text(), { preview: site.preview === true });
      const headers = new Headers(response.headers);
      headers.delete('content-length');
      return writeResponseToNodeResponse(
        new Response(html, { status: response.status, headers }),
        res,
      );
    })
    .catch(next);
});

// Erreurs non gérées : envoyées à Sentry puis journalisées ; page d'indisponibilité jamais
// mise en cache.
if (sentry) Sentry.setupExpressErrorHandler(app);
const handleError: ErrorRequestHandler = (error: unknown, _req, res, _next) => {
  logger.error({ err: error }, 'Rendu impossible');
  if (res.headersSent) return;
  res
    .status(500)
    .setHeader('cache-control', ERROR_CACHE_CONTROL)
    .type('html')
    .send(UNAVAILABLE_PAGE);
};
app.use(handleError);

if (isMainModule(import.meta.url) || process.env['pm_id']) {
  const port = Number(process.env['PORT'] ?? 4000);
  const server: Server = app.listen(port, (error?: Error) => {
    if (error) {
      throw error;
    }
    logger.info(`Rendu des sites clients sur le port ${port}`);
  });
  // Arrêt propre (déploiement) : plus de nouvelle connexion, les rendus en cours se terminent,
  // puis sortie ; au-delà de 25 s (stop_grace_period de 30 s), sortie forcée.
  const shutdown = (signal: string) => {
    logger.info(`${signal} reçu : arrêt du serveur des sites`);
    server.close(() => process.exit(0));
    setTimeout(() => process.exit(1), 25_000).unref();
  };
  process.once('SIGTERM', () => shutdown('SIGTERM'));
  process.once('SIGINT', () => shutdown('SIGINT'));
}

/** Handler utilisé par le dev-server Angular et au build. */
export const reqHandler = createNodeRequestHandler(app);
