import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  filesWithLocalhost,
  pagePaths,
  robotsTxt,
  siteUrlFrom,
  sitemapXml,
  stripClientScripts,
} from '../../scripts/postbuild.mjs';

describe('post-traitement du build', () => {
  it('garde le script de mesure et du bandeau de consentement', () => {
    const html =
      '<head><script src="/site.js" defer></script><script src="main.js"></script></head>';
    expect(stripClientScripts(html)).toBe('<head><script src="/site.js" defer></script></head>');
  });

  it('retire les scripts et préchargements, garde les données structurées', () => {
    const html =
      '<head><link rel="modulepreload" href="chunk.js"><script type="application/ld+json">{"a":1}</script>' +
      '<script id="ng-state" type="application/json">{}</script><script src="main.js" type="module"></script></head>';
    const result = stripClientScripts(html);
    expect(result).toBe('<head><script type="application/ld+json">{"a":1}</script></head>');
  });

  it('liste les pages pré-rendues avec la barre finale, sans la 404', () => {
    const root = mkdtempSync(join(tmpdir(), 'landing-'));
    for (const folder of ['', 'cgv', 'confidentialite', '404']) {
      mkdirSync(join(root, folder), { recursive: true });
      writeFileSync(join(root, folder, 'index.html'), '<html></html>');
    }
    expect(pagePaths(root)).toEqual(['/', '/cgv/', '/confidentialite/']);
  });

  it('écrit le sitemap et n’autorise l’indexation qu’en production', () => {
    expect(sitemapXml('https://weboria.fr', ['/', '/cgv/'])).toContain(
      '<url><loc>https://weboria.fr/cgv/</loc></url>',
    );
    expect(robotsTxt('https://weboria.fr', true)).toContain(
      'Sitemap: https://weboria.fr/sitemap.xml',
    );
    expect(robotsTxt('https://weboria.fr', false)).toBe('User-agent: *\nDisallow: /\n');
  });

  it('normalise l’adresse publique et repère les adresses locales', () => {
    expect(siteUrlFrom({ LANDING_SITE_URL: 'https://weboria.fr/' })).toBe('https://weboria.fr');
    expect(siteUrlFrom({})).toBe('http://localhost:4400');
    const files = [
      { file: 'index.html', content: '<link rel="canonical" href="https://weboria.fr/">' },
      { file: 'cgv/index.html', content: '<a href="http://localhost:4200/connexion">' },
    ];
    expect(filesWithLocalhost(files).map(({ file }) => file)).toEqual(['cgv/index.html']);
  });
});
