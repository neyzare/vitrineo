import {
  cityPagePath,
  findSection,
  sectionRoute,
  visibleCityPages,
  visiblePages,
} from '@weboria/site-schema';
import type { RenderedSite } from './site-api';

/**
 * Pages et fichiers produits par le serveur Express, hors Angular : erreurs, robots.txt,
 * sitemap.xml. Les URL absolues viennent toujours de `canonicalHost` (base), jamais du Host
 * de la requête.
 */

/** Pages d'un site (sitemap) ; les ancres de la page d'accueil n'y figurent pas. */
export const SITE_PAGES = ['/', '/mentions-legales', '/confidentialite'] as const;

export function robotsTxt(site: RenderedSite): string {
  // Site d'exemple d'un modèle (rendu comme un aperçu) : jamais indexé.
  if (site.preview) return 'User-agent: *\nDisallow: /\n';
  return `User-agent: *\nAllow: /\n\nSitemap: https://${site.canonicalHost}/sitemap.xml\n`;
}

export function sitemapXml(site: RenderedSite): string {
  const lastmod = site.publishedAt ? `<lastmod>${site.publishedAt.slice(0, 10)}</lastmod>` : '';
  const pages = visiblePages(site.content, site.multiPage === true).map(
    (page) => `/${escapeXml(page.slug)}`,
  );
  const cities = visibleCityPages(site.content, site.cityPages === true).map(
    (page) => `/${escapeXml(cityPagePath(page))}`,
  );
  const urls = [SITE_PAGES[0], ...pages, ...cities, ...SITE_PAGES.slice(1)]
    .map(
      (path) => `  <url><loc>https://${escapeXml(site.canonicalHost)}${path}</loc>${lastmod}</url>`,
    )
    .join('\n');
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

export const FORBIDDEN_PAGE = errorPage(
  'Envoi refusé',
  'Cette demande doit être envoyée depuis le formulaire du site. Revenez sur le site, puis réessayez.',
);

export const UNAVAILABLE_PAGE = errorPage(
  'Site momentanément indisponible',
  'Le site ne peut pas être affiché pour le moment. Réessayez dans quelques minutes.',
);

/**
 * Site en pause (impayé, fin d'abonnement) : page propre au nom du site, jamais une erreur
 * technique ni son contenu.
 */
export function suspendedPage(name: string): string {
  return errorPage(
    `${name} : site momentanément indisponible`,
    'Ce site est en pause pour le moment. Revenez un peu plus tard.',
  );
}

/** Scripts autorisés dans les pages : données structurées, script du site, Turnstile. */
const ALLOWED_SCRIPT =
  /type="application\/ld\+json"|src="\/site\.js"|src="https:\/\/challenges\.cloudflare\.com\/turnstile\//;

/** Aperçu : données structurées seulement (ni statistiques, ni Turnstile). */
const ALLOWED_PREVIEW_SCRIPT = /type="application\/ld\+json"/;

export const PREVIEW_EXPIRED_PAGE = errorPage(
  'Aperçu expiré',
  'Ce lien d’aperçu n’est plus valable. Rechargez l’éditeur de votre site pour en obtenir un nouveau.',
);

/**
 * Filet de sécurité « aucun JavaScript Angular » : retire du HTML rendu les scripts et
 * préchargements de module du bundle. Restent seulement les scripts autorisés : données
 * structurées (JSON-LD), script du site (1 ko : visite du formulaire, clics d'appel) et
 * Cloudflare Turnstile.
 */
export function stripClientScripts(html: string, options: { preview?: boolean } = {}): string {
  const allowed = options.preview ? ALLOWED_PREVIEW_SCRIPT : ALLOWED_SCRIPT;
  return html
    .replace(/<script\b([^>]*)>[\s\S]*?<\/script>/gi, (tag, attributes: string) =>
      allowed.test(attributes) ? tag : '',
    )
    .replace(/<link\b[^>]*rel="modulepreload"[^>]*>/gi, '');
}

/**
 * Aperçu servi sous `/apercu/<jeton>/` : la base du document y pointe, pour que les ancres
 * (`#contact`) restent dans l'aperçu ; les fichiers du build sont appelés à la racine. `baseHref` ne contient
 * qu'un jeton validé (base64url).
 */
export function withBaseHref(html: string, baseHref: string): string {
  return (
    html
      // Feuilles de style et icône du build : en absolu, servies à la racine (pas sous la base).
      .replace(
        /(<link\b[^>]*\bhref=")(?![a-z]+:|\/|#)([^"]+")/gi,
        (_tag, start: string, href: string) => `${start}/${href}`,
      )
      .replace(/<base href="\/"\s*\/?>/, `<base href="${escapeXml(baseHref)}">`)
  );
}

function escapeXml(value: string): string {
  return value.replace(/[<>&'"]/g, (char) => `&#${char.charCodeAt(0)};`);
}

/**
 * Redirection d'une page d'un site multipage qui n'est plus affichée (formule sans le
 * multipage, sections désactivées ou vides) vers sa première section sur l'accueil ; `null`
 * si l'adresse n'est pas une page masquée (page affichée, ou adresse inconnue : 404).
 */
export function hiddenPageRedirect(site: RenderedSite, slug: string): string | null {
  const page = (site.content.pages ?? []).find((candidate) => candidate.slug === slug);
  if (!page || visiblePages(site.content, site.multiPage === true).includes(page)) return null;
  const first = site.content.sections.find(
    (section) => section.enabled && page.sections.includes(section.id),
  );
  return first ? `/#${first.id}` : '/';
}

/** Chemin de la page qui porte le formulaire de demande (accueil ou page Contact). */
export function formPagePath(site: RenderedSite): string {
  const contact = findSection(site.content, 'contact');
  return `/${contact ? sectionRoute(site.content, contact.id, site.multiPage === true) : ''}`;
}

/**
 * Page par ville qui n'est plus servie (formule sans le droit) : redirection vers l'accueil ;
 * `null` si elle est servie, ou si la ville est inconnue (404).
 */
export function hiddenCityPageRedirect(site: RenderedSite, slug: string): string | null {
  const exists = (site.content.cityPages ?? []).some((page) => page.slug === slug);
  return exists && site.cityPages !== true ? '/' : null;
}
