import { siteFixture } from '../testing/site-fixture';
import { errorPage, robotsTxt, sitemapXml, stripClientScripts } from './documents';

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
