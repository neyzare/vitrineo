import type { Type } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, convertToParamMap, provideRouter } from '@angular/router';
import { provideIcons } from '@ng-icons/core';
import { RESERVED_PAGE_SLUGS, siteContentSchema } from '@vitrio/site-schema';
import { siteFixture } from '../../testing/site-fixture';
import { appRoutes } from '../app.routes';
import { SITE_ICONS } from '../core/icons';
import { FORM_CONFIG, HOSTING, type RenderedSite, SITE } from '../core/site';
import { SiteShell } from '../layout/site-shell';
import { sitemapXml } from '../../server/documents';
import { HomePage } from './home-page';
import { SitePage } from './site-page';

const PAGES = [
  {
    slug: 'services',
    title: 'Nos services',
    description: 'Tous nos services.',
    sections: ['services'],
  },
  {
    slug: 'contact',
    title: 'Contact',
    description: 'Nous joindre.',
    sections: ['zone', 'contact'],
  },
];

function multiPageSite(multiPage: boolean): RenderedSite {
  const site = siteFixture();
  return {
    ...site,
    multiPage,
    content: siteContentSchema.parse({ ...site.content, pages: PAGES }),
  };
}

function render<T>(component: Type<T>, site: RenderedSite, slug?: string): HTMLElement {
  TestBed.resetTestingModule();
  TestBed.configureTestingModule({
    providers: [
      provideRouter([]),
      provideIcons(SITE_ICONS),
      { provide: SITE, useValue: site },
      { provide: FORM_CONFIG, useValue: {} },
      { provide: HOSTING, useValue: { name: 'OVH SAS', address: 'Roubaix', phone: '09' } },
      {
        provide: ActivatedRoute,
        useValue: { snapshot: { paramMap: convertToParamMap({ slug }) } },
      },
    ],
  });
  const fixture = TestBed.createComponent(component);
  fixture.detectChanges();
  return fixture.nativeElement as HTMLElement;
}

const regions = (element: HTMLElement) =>
  [...element.querySelectorAll('[role="region"]')].map((region) => region.id);

describe('Site multipage', () => {
  it('répartit les sections entre l’accueil et les pages', () => {
    expect(regions(render(HomePage, multiPageSite(true)))).toEqual([
      'accueil',
      'atouts',
      'deroule',
      'faq',
    ]);
    const contact = render(SitePage, multiPageSite(true), 'contact');
    expect(contact.querySelector('h1')?.textContent).toContain('Contact');
    expect(contact.querySelector('nav[aria-label="Fil d’Ariane"]')).not.toBeNull();
    expect(regions(contact)).toEqual(['zone', 'contact']);
  });

  it('sans le droit multipage (Essentiel), tout reste sur l’accueil', () => {
    expect(regions(render(HomePage, multiPageSite(false)))).toEqual([
      'accueil',
      'services',
      'atouts',
      'deroule',
      'zone',
      'faq',
      'contact',
    ]);
  });

  it('mène aux pages et au contact par des liens relatifs à la base, jamais par #ancre', () => {
    const shell = render(SiteShell, multiPageSite(true));
    const hrefs = [...shell.querySelectorAll('nav[aria-label="Navigation principale"] a')].map(
      (link) => link.getAttribute('href'),
    );
    expect(hrefs).toEqual(expect.arrayContaining(['/services', '/contact']));
    expect(hrefs.some((href) => href?.startsWith('#'))).toBe(false);
    const cta = render(HomePage, multiPageSite(true)).querySelector('vs-hero-section a');
    expect(cta?.getAttribute('href')).toBe('/contact#contact');
    expect(shell.querySelector('a[href$="#contenu"]')?.getAttribute('href')).not.toBe('#contenu');
  });

  it('liste les pages affichées dans le sitemap', () => {
    expect(sitemapXml(multiPageSite(true))).toContain('/services</loc>');
    expect(sitemapXml(multiPageSite(false))).not.toContain('/services</loc>');
  });

  it('réserve les adresses des pages fixes du site', () => {
    const fixed = (appRoutes[0]?.children ?? [])
      // Premier segment : `ville/:slug` réserve `ville`.
      .map((route) => (route.path ?? '').split('/')[0] ?? '')
      .filter((path) => path && path !== '**' && !path.startsWith(':'));
    for (const path of [...fixed, 'demande', 'collect', 'e', 'healthz', 'apercu']) {
      expect(RESERVED_PAGE_SLUGS).toContain(path);
    }
  });
});
