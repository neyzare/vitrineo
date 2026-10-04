// Après le pré-rendu de la landing (nx run landing:build) :
// - retire les scripts Angular des pages et les fichiers du rendu côté navigateur (aucun JavaScript côté navigateur), en gardant les
//   données structurées JSON-LD ;
// - publie la page 404 en 404.html (servie par le CDN pour toute adresse inconnue) ;
// - écrit sitemap.xml et robots.txt pour l'adresse publique LANDING_SITE_URL.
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

/** Retire les `<script>` (sauf JSON-LD) et les préchargements de modules. */
export function stripClientScripts(html) {
  return html
    .replace(/<script\b([^>]*)>[\s\S]*?<\/script>/gi, (tag, attributes) =>
      /type="application\/ld\+json"/i.test(attributes) ? tag : '',
    )
    .replace(/<link\b[^>]*rel="modulepreload"[^>]*>/gi, '');
}

/** Chemins publics des pages pré-rendues (`/`, `/cgv`), hors 404. */
export function pagePaths(root) {
  const paths = [];
  const walk = (dir) => {
    for (const name of readdirSync(dir)) {
      const file = join(dir, name);
      if (statSync(file).isDirectory()) walk(file);
      else if (name === 'index.html') {
        const folder = relative(root, dir).split(sep).join('/');
        if (folder !== '404') paths.push(folder ? `/${folder}` : '/');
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

export function robotsTxt(siteUrl) {
  return `User-agent: *\nAllow: /\n\nSitemap: ${siteUrl}/sitemap.xml\n`;
}

function htmlFiles(dir) {
  return readdirSync(dir).flatMap((name) => {
    const file = join(dir, name);
    if (statSync(file).isDirectory()) return htmlFiles(file);
    return name.endsWith('.html') ? [file] : [];
  });
}

function main() {
  const root = process.argv[2];
  if (!root || !existsSync(root)) throw new Error(`Dossier du build introuvable : ${root}`);
  const siteUrl = (process.env.LANDING_SITE_URL?.trim() || 'http://localhost:4400').replace(
    /\/+$/,
    '',
  );
  // Gabarit du rendu côté navigateur et point d'entrée vide : jamais servis.
  for (const name of readdirSync(root)) {
    if (name === 'index.csr.html' || /^main-[A-Z0-9]+\.js$/.test(name)) rmSync(join(root, name));
  }
  for (const file of htmlFiles(root)) {
    writeFileSync(file, stripClientScripts(readFileSync(file, 'utf8')));
  }
  if (existsSync(join(root, '404', 'index.html'))) {
    copyFileSync(join(root, '404', 'index.html'), join(root, '404.html'));
  }
  const paths = pagePaths(root);
  writeFileSync(join(root, 'sitemap.xml'), sitemapXml(siteUrl, paths));
  writeFileSync(join(root, 'robots.txt'), robotsTxt(siteUrl));
  console.log(`Landing : ${paths.length} page(s), sitemap pour ${siteUrl}.`);
}

if (import.meta.url === `file://${process.argv[1]}`) main();
