import {
  AngularNodeAppEngine,
  createNodeRequestHandler,
  isMainModule,
  writeResponseToNodeResponse,
} from '@angular/ssr/node';
import { normalizeHostname } from '@vitrio/shared-types';
import express from 'express';
import { existsSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { cityFromHeader, clientIpOf, submitCollect, toCollectRequest } from './server/collect';
import {
  FORBIDDEN_PAGE,
  NOT_FOUND_PAGE,
  robotsTxt,
  sitemapXml,
  stripClientScripts,
  UNAVAILABLE_PAGE,
} from './server/documents';
import { readSitesEnv } from './server/env';
import {
  isSameSiteRequest,
  isSpamTrap,
  submitLead,
  submittedValues,
  toLeadRequest,
} from './server/lead-form';
import { lookupSite, type RenderedSite } from './server/site-api';

// Hors production, le .env du dépôt (INTERNAL_API_URL, INTERNAL_API_TOKEN) s'il existe.
if (process.env['NODE_ENV'] !== 'production' && existsSync('.env')) {
  process.loadEnvFile('.env');
}
const env = readSitesEnv(process.env);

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

// Chaque client a son propre domaine : la liste ne peut pas être figée ici. Un domaine
// inconnu donne une 404 à la résolution du site (API interne). Aucun appel HTTP relatif
// n'est fait côté serveur : l'API interne a une URL absolue.
const angularApp = new AngularNodeAppEngine({ allowedHosts: ['*'] });

/** Fichiers du build dont le nom contient un hash (ex. main-AB12CD34.js). */
const HASHED_ASSET = /-[A-Z0-9]{8}\.(?:js|mjs|css|woff2)$/;

// Fichiers statiques (CSS, polices) : communs à tous les sites, sans donnée d'un client.
app.use(
  express.static(browserDistFolder, {
    index: false,
    redirect: false,
    setHeaders: (res, filePath) => {
      res.setHeader(
        'cache-control',
        HASHED_ASSET.test(filePath)
          ? 'public, max-age=31536000, immutable'
          : 'public, max-age=3600',
      );
    },
  }),
);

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
      console.error(`Résolution du site impossible (${req.headers.host}) : ${lookup.reason}`);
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
      const page = await angularApp.handle(
        new Request(`http://${req.headers.host ?? 'localhost'}/`, {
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

app.get('/robots.txt', (_req, res) => {
  res.setHeader('cache-control', PAGE_CACHE_CONTROL).type('text/plain');
  res.send(robotsTxt(res.locals['site'] as RenderedSite));
});

app.get('/sitemap.xml', (_req, res) => {
  res.setHeader('cache-control', PAGE_CACHE_CONTROL).type('application/xml');
  res.send(sitemapXml(res.locals['site'] as RenderedSite));
});

// Rendu Angular : le site passe par le contexte de la requête (REQUEST_CONTEXT), jamais par
// un état global du serveur.
app.use((req, res, next) => {
  angularApp
    .handle(req, {
      site: res.locals['site'] as RenderedSite,
      hosting: env.hosting,
      form: env.turnstileSiteKey ? { turnstileSiteKey: env.turnstileSiteKey } : {},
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
            ? PAGE_CACHE_CONTROL
            : response.status === 404
              ? NOT_FOUND_CACHE_CONTROL
              : ERROR_CACHE_CONTROL,
        );
      }
      if (!response.headers.get('content-type')?.includes('text/html')) {
        return writeResponseToNodeResponse(response, res);
      }
      const html = stripClientScripts(await response.text());
      const headers = new Headers(response.headers);
      headers.delete('content-length');
      return writeResponseToNodeResponse(
        new Response(html, { status: response.status, headers }),
        res,
      );
    })
    .catch(next);
});

if (isMainModule(import.meta.url) || process.env['pm_id']) {
  const port = Number(process.env['PORT'] ?? 4000);
  app.listen(port, (error?: Error) => {
    if (error) {
      throw error;
    }
    console.log(`Rendu des sites clients sur http://localhost:${port}`);
  });
}

/** Handler utilisé par le dev-server Angular et au build. */
export const reqHandler = createNodeRequestHandler(app);
