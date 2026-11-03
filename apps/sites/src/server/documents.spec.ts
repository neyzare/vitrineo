import { siteContentSchema } from '@weboria/site-schema';
import { siteFixture } from '../testing/site-fixture';
import {
  errorPage,
  formPagePath,
  hiddenCityPageRedirect,
  hiddenPageRedirect,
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

describe('pages d’un site multipage côté serveur', () => {
  const PAGES = [
    { slug: 'services', title: 'Services', description: 'Nos services.', sections: ['services'] },
    { slug: 'contact', title: 'Contact', description: 'Nous joindre.', sections: ['contact'] },
  ];
  function site(multiPage: boolean, disable: string[] = []) {
    const base = siteFixture();
    const content = siteContentSchema.parse({ ...base.content, pages: PAGES });
    for (const section of content.sections) {
      if (disable.includes(section.id)) section.enabled = false;
    }
    return { ...base, multiPage, content };
  }

  it('redirige une page masquée vers sa section sur l’accueil, laisse passer les autres', () => {
    expect(hiddenPageRedirect(site(false), 'services')).toBe('/#services');
    expect(hiddenPageRedirect(site(true), 'services')).toBeNull();
    expect(hiddenPageRedirect(site(true, ['services']), 'services')).toBe('/');
    // Adresse inconnue : 404 d'Angular, pas de redirection.
    expect(hiddenPageRedirect(site(true), 'inconnue')).toBeNull();
  });

  it('réaffiche le formulaire refusé sur la page qui le porte', () => {
    expect(formPagePath(site(true))).toBe('/contact');
    expect(formPagePath(site(false))).toBe('/');
  });
});

describe('robots.txt d’un site d’exemple', () => {
  it('interdit toute indexation quand le site est rendu comme un aperçu', () => {
    expect(robotsTxt({ ...siteFixture(), preview: true })).toBe('User-agent: *\nDisallow: /\n');
    expect(robotsTxt(siteFixture())).toContain('Allow: /');
  });
});

describe('pages par ville côté serveur', () => {
  const PAGE = {
    slug: 'amboise',
    city: 'Amboise',
    title: 'Plombier à Amboise',
    intro: 'Texte.',
    seo: { title: 'Plombier à Amboise', description: 'Dépannage à Amboise.' },
  };
  function site(cityPages: boolean) {
    const base = siteFixture('Plomberie Martin', 'plomberie-martin.fr');
    return { ...base, cityPages, content: { ...base.content, cityPages: [PAGE] } };
  }

  it('les met au sitemap seulement avec le droit de la formule', () => {
    expect(sitemapXml(site(true))).toContain(
      '<loc>https://plomberie-martin.fr/ville/amboise</loc>',
    );
    expect(sitemapXml(site(false))).not.toContain('/ville/');
  });

  it('redirige vers l’accueil une page qui n’est plus servie, jamais une ville inconnue', () => {
    expect(hiddenCityPageRedirect(site(false), 'amboise')).toBe('/');
    expect(hiddenCityPageRedirect(site(true), 'amboise')).toBeNull();
    expect(hiddenCityPageRedirect(site(false), 'inconnue')).toBeNull();
  });
});
