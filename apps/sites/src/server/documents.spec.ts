import { siteFixture } from '../testing/site-fixture';
import {
  errorPage,
  robotsTxt,
  sitemapXml,
  stripClientScripts,
  suspendedPage,
  withBaseHref,
} from './documents';

describe('stripClientScripts', () => {
  it('garde le script du site et Turnstile, pas les autres scripts externes', () => {
    const html =
      '<script src="/site.js" defer></script>' +
      '<script src="https://challenges.cloudflare.com/turnstile/v0/api.js" async></script>' +
      '<script src="https://tiers.example/tracker.js"></script>';
    expect(stripClientScripts(html)).toBe(
      '<script src="/site.js" defer></script><script src="https://challenges.cloudflare.com/turnstile/v0/api.js" async></script>',
    );
  });

  it('retire les scripts du bundle et garde les données structurées', () => {
    const html = [
      '<link rel="modulepreload" href="chunk-AB12CD34.js">',
      '<script type="module" src="main-AB12CD34.js"></script>',
      '<script>window.__ng = 1;</script>',
      '<script type="application/ld+json">{"@type":"Plumber"}</script>',
      '<link rel="stylesheet" href="styles.css">',
    ].join('');
    expect(stripClientScripts(html)).toBe(
      '<script type="application/ld+json">{"@type":"Plumber"}</script><link rel="stylesheet" href="styles.css">',
    );
  });
});

describe('aperçu du brouillon', () => {
  it('ne garde que les données structurées (ni statistiques ni Turnstile)', () => {
    const html =
      '<script src="/site.js" defer></script>' +
      '<script src="https://challenges.cloudflare.com/turnstile/v0/api.js" async></script>' +
      '<script type="application/ld+json">{}</script>';
    expect(stripClientScripts(html, { preview: true })).toBe(
      '<script type="application/ld+json">{}</script>',
    );
  });

  it('fait pointer la base du document vers l’aperçu', () => {
    expect(
      withBaseHref(
        '<head><base href="/"><link rel="stylesheet" href="styles-AB12CD34.css"><link rel="canonical" href="https://a.fr/">',
        '/apercu/abc.def/',
      ),
    ).toBe(
      '<head><base href="/apercu/abc.def/"><link rel="stylesheet" href="/styles-AB12CD34.css"><link rel="canonical" href="https://a.fr/">',
    );
  });
});

describe('robots.txt et sitemap.xml', () => {
  it('utilisent le domaine canonique, jamais le Host de la requête', () => {
    const site = siteFixture('Plomberie Martin', 'plomberie-martin.fr');
    expect(robotsTxt(site)).toContain('Sitemap: https://plomberie-martin.fr/sitemap.xml');
    const sitemap = sitemapXml(site);
    expect(sitemap).toContain('<loc>https://plomberie-martin.fr/mentions-legales</loc>');
    expect(sitemap).toContain('<lastmod>2026-09-24</lastmod>');
  });
});

describe('errorPage', () => {
  it('échappe les textes', () => {
    expect(errorPage('<b>', 'a & b')).toContain('<title>&#60;b&#62;</title>');
  });
});

describe('suspendedPage', () => {
  it('affiche le nom du site, échappé, sans l’indexer', () => {
    const html = suspendedPage('Martin & <Fils>');
    expect(html).toContain('Martin &#38; &#60;Fils&#62; : site momentanément indisponible');
    expect(html).toContain('<meta name="robots" content="noindex">');
  });
});
