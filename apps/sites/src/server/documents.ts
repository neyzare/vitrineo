import type { RenderedSite } from './site-api';

/**
 * Pages et fichiers produits par le serveur Express, hors Angular : erreurs, robots.txt,
 * sitemap.xml. Les URL absolues viennent toujours de `canonicalHost` (base), jamais du Host
 * de la requête.
 */

/** Pages d'un site (sitemap) ; les ancres de la page d'accueil n'y figurent pas. */
export const SITE_PAGES = ['/', '/mentions-legales', '/confidentialite'] as const;

export function robotsTxt(site: RenderedSite): string {
  return `User-agent: *\nAllow: /\n\nSitemap: https://${site.canonicalHost}/sitemap.xml\n`;
}

export function sitemapXml(site: RenderedSite): string {
  const lastmod = site.publishedAt ? `<lastmod>${site.publishedAt.slice(0, 10)}</lastmod>` : '';
  const urls = SITE_PAGES.map(
    (path) => `  <url><loc>https://${escapeXml(site.canonicalHost)}${path}</loc>${lastmod}</url>`,
  ).join('\n');
  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls}\n</urlset>\n`;
}

/** Page d'erreur autonome (aucune ressource externe), en français. */
export function errorPage(title: string, message: string): string {
  return `<!doctype html>
<html lang="fr">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex">
<title>${escapeXml(title)}</title>
<style>
body{margin:0;min-height:100vh;display:grid;place-items:center;background:#f5f6f2;color:#0f172a;font:16px/1.5 system-ui,sans-serif;padding:24px;box-sizing:border-box}
main{max-width:440px;text-align:center}
h1{font-size:26px;margin:0 0 8px}
p{color:#5b6472;margin:0}
</style>
</head>
<body><main><h1>${escapeXml(title)}</h1><p>${escapeXml(message)}</p></main></body>
</html>
`;
}

export const NOT_FOUND_PAGE = errorPage(
  'Site introuvable',
  'Aucun site n’est publié à cette adresse. Vérifiez l’adresse saisie.',
);

export const UNAVAILABLE_PAGE = errorPage(
  'Site momentanément indisponible',
  'Le site ne peut pas être affiché pour le moment. Réessayez dans quelques minutes.',
);

/**
 * Filet de sécurité « aucun JavaScript » : retire du HTML rendu les scripts et préchargements
 * de module du bundle Angular. Seules les données structurées (JSON-LD) restent.
 */
export function stripClientScripts(html: string): string {
  return html
    .replace(/<script\b(?![^>]*type="application\/ld\+json")[^>]*>[\s\S]*?<\/script>/gi, '')
    .replace(/<link\b[^>]*rel="modulepreload"[^>]*>/gi, '');
}

function escapeXml(value: string): string {
  return value.replace(/[<>&'"]/g, (char) => `&#${char.charCodeAt(0)};`);
}
