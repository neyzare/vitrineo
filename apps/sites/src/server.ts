import {
  AngularNodeAppEngine,
  createNodeRequestHandler,
  isMainModule,
  writeResponseToNodeResponse,
} from '@angular/ssr/node';
import express from 'express';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const serverDistFolder = dirname(fileURLToPath(import.meta.url));
const browserDistFolder = resolve(serverDistFolder, '../browser');

/** Cache CDN des pages rendues : servies depuis le cache, invalidées à la publication. */
const PAGE_CACHE_CONTROL = 'public, max-age=0, s-maxage=86400, stale-while-revalidate=604800';

const app = express();
app.disable('x-powered-by');

// Chaque client a son propre domaine : la liste ne peut pas être figée ici.
// Le Host est validé en amont par le reverse proxy (TLS à la demande, étape 12) et
// un domaine inconnu donne une 404 à la résolution du site (étape 06).
// Aucun appel HTTP relatif n'est fait côté serveur : l'API interne a une URL absolue.
const angularApp = new AngularNodeAppEngine({ allowedHosts: ['*'] });

/** Fichiers du build dont le nom contient un hash (ex. main-AB12CD34.js). */
const HASHED_ASSET = /-[A-Z0-9]{8}\.(?:js|mjs|css)$/;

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
// Les URL absolues (canonical, og:url) se construisent depuis le domaine stocké en base,
// jamais depuis la requête. À revoir derrière un proxy de confiance (étape 16).
app.use((req, _res, next) => {
  delete req.headers['x-forwarded-host'];
  delete req.headers['x-forwarded-proto'];
  delete req.headers['x-forwarded-port'];
  delete req.headers['x-forwarded-prefix'];
  delete req.headers['forwarded'];
  next();
});

app.use((req, res, next) => {
  angularApp
    .handle(req)
    .then((response) => {
      if (!response) {
        next();
        return;
      }
      if (response.ok && !response.headers.has('cache-control')) {
        response.headers.set('cache-control', PAGE_CACHE_CONTROL);
      }
      return writeResponseToNodeResponse(response, res);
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
