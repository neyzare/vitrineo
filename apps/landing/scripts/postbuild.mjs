// Après le pré-rendu de la landing (nx run landing:build) :
// - retire les scripts Angular des pages et les fichiers du rendu côté navigateur, en gardant
//   les données structurées JSON-LD ;
// - publie la page 404 en 404.html (servie par le CDN pour toute adresse inconnue) ;
// - écrit sitemap.xml et robots.txt pour l'adresse publique LANDING_SITE_URL ;
// - build de production (LANDING_STRICT=1) : échoue si une page mentionne encore localhost.
//   Hors production, robots.txt interdit l'indexation (préproduction, essais).
import {
  copyFileSync,
  existsSync,
  readdirSync,
  readFileSync,
  rmSync,
  statSync,
  writeFileSync,
} from 'node:fs';
import { join, relative, sep } from 'node:path';
import { pathToFileURL } from 'node:url';

/**
 * Retire les `<script>` Angular et les préchargements de modules. Restent le JSON-LD et
 * `/site.js` (mesure d'audience et bandeau de consentement, servi par apps/sites).
 */
export function stripClientScripts(html) {
  return html
    .replace(/<script\b([^>]*)>[\s\S]*?<\/script>/gi, (tag, attributes) =>
      /type="application\/ld\+json"|src="\/site\.js"/i.test(attributes) ? tag : '',
    )
    .replace(/<link\b[^>]*rel="modulepreload"[^>]*>/gi, '');
}

/** Chemins publics des pages pré-rendues (`/`, `/cgv/`), hors 404, avec la barre finale. */
export function pagePaths(root) {
  const paths = [];
  const walk = (dir) => {
    for (const name of readdirSync(dir)) {
      const file = join(dir, name);
      if (statSync(file).isDirectory()) walk(file);
      else if (name === 'index.html') {
        const folder = relative(root, dir).split(sep).join('/');
        if (folder !== '404') paths.push(folder ? `/${folder}/` : '/');
      }
    }
  };
  walk(root);
  return paths.sort((a, b) => (a === '/' ? -1 : b === '/' ? 1 : a.localeCompare(b)));
}

export function sitemapXml(siteUrl, paths) {
  const urls = paths.map((path) => `  <url><loc>${siteUrl}${path}</loc></url>`).join('\n');
  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls}\n</urlset>\n`;
}

export function robotsTxt(siteUrl, indexable) {
  return indexable
    ? `User-agent: *\nAllow: /\n\nSitemap: ${siteUrl}/sitemap.xml\n`
    : 'User-agent: *\nDisallow: /\n';
}

/** Adresse publique normalisée (origine et chemin, sans barre finale). */
export function siteUrlFrom(env) {
  const raw = env.LANDING_SITE_URL?.trim() || 'http://localhost:4400';
  const url = new URL(raw);
  return url.origin + url.pathname.replace(/\/+$/, '');
}

/** Fichiers produits qui mentionnent encore une adresse locale. */
export function filesWithLocalhost(files) {
  return files.filter(({ content }) => /\b(?:localhost|127\.0\.0\.1)\b/.test(content));
}

function filesIn(dir, extension) {
  return readdirSync(dir).flatMap((name) => {
    const file = join(dir, name);
    if (statSync(file).isDirectory()) return filesIn(file, extension);
    return name.endsWith(extension) ? [file] : [];
  });
}

function main() {
  const root = process.argv[2];
  if (!root || !existsSync(root)) throw new Error(`Dossier du build introuvable : ${root}`);
  const strict = process.env.LANDING_STRICT === '1';
  const siteUrl = siteUrlFrom(process.env);

  // Gabarit du rendu côté navigateur et point d'entrée vide : jamais servis.
  for (const name of readdirSync(root)) {
    if (name === 'index.csr.html' || /^main-[A-Z0-9]+\.js$/.test(name)) rmSync(join(root, name));
  }
  for (const file of filesIn(root, '.html')) {
    writeFileSync(file, stripClientScripts(readFileSync(file, 'utf8')));
  }
  if (existsSync(join(root, '404', 'index.html'))) {
    copyFileSync(join(root, '404', 'index.html'), join(root, '404.html'));
  }
  const paths = pagePaths(root);
  writeFileSync(join(root, 'sitemap.xml'), sitemapXml(siteUrl, paths));
  writeFileSync(join(root, 'robots.txt'), robotsTxt(siteUrl, strict));

  if (strict) {
    const produced = [
      ...filesIn(root, '.html'),
      join(root, 'sitemap.xml'),
      join(root, 'robots.txt'),
    ];
    const local = filesWithLocalhost(
      produced.map((file) => ({ file, content: readFileSync(file, 'utf8') })),
    );
    if (local.length) {
      throw new Error(
        `Build de production refusé : adresse locale dans ${local.map(({ file }) => relative(root, file)).join(', ')}.`,
      );
    }
  }
  console.log(
    `Landing : ${paths.length} page(s), sitemap pour ${siteUrl}${strict ? '' : ' (indexation interdite hors production)'}.`,
  );
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) main();
