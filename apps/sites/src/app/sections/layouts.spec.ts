import type { Type } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { provideIcons } from '@ng-icons/core';
import type { Section, SectionVariant } from '@weboria/site-schema';
import { siteFixture } from '../../testing/site-fixture';
import { SITE_ICONS } from '../core/icons';
import { FORM_CONFIG, HOSTING, type RenderedSite, SITE } from '../core/site';
import { SiteShell } from '../layout/site-shell';
import { HomePage } from '../pages/home-page';

const PHOTO = {
  url: 'https://cdn.example.fr/sites/s/p.webp',
  alt: 'Chantier',
  width: 1200,
  height: 800,
};

function render<T>(component: Type<T>, site: RenderedSite): HTMLElement {
  TestBed.resetTestingModule();
  TestBed.configureTestingModule({
    providers: [
      provideRouter([]),
      provideIcons(SITE_ICONS),
      { provide: SITE, useValue: site },
      { provide: FORM_CONFIG, useValue: {} },
      { provide: HOSTING, useValue: { name: 'OVH SAS', address: 'Roubaix', phone: '09' } },
    ],
  });
  const fixture = TestBed.createComponent(component);
  fixture.detectChanges();
  return fixture.nativeElement as HTMLElement;
}

/** Site de test dont certaines sections changent (disposition, photos, avis). */
function siteWith(change: (section: Section) => Section): RenderedSite {
  const site = siteFixture();
  return { ...site, content: { ...site.content, sections: site.content.sections.map(change) } };
}

function withVariant(type: Section['type'], variant: SectionVariant, extra: object = {}) {
  return siteWith((section) =>
    section.type === type ? ({ ...section, variant, enabled: true, ...extra } as Section) : section,
  );
}

describe('Dispositions des sections', () => {
  it('rend un site sans disposition comme avant (en-tête et contact en bandeau foncé)', () => {
    const page = render(HomePage, siteFixture());
    for (const selector of ['vs-hero-section', 'vs-contact-section']) {
      const host = page.querySelector(selector);
      expect(host?.classList).toContain('band');
      expect(host?.classList).not.toContain('band-light');
    }
    expect(page.querySelector('.hero-veil')).toBeNull();
    expect(page.querySelectorAll('vs-services-section li.style-card').length).toBeGreaterThan(0);
  });

  it('en-tête : centré en bandeau clair, photo plein fond avec voile, repli sans photo', () => {
    const centered = render(HomePage, withVariant('hero', 'centered'));
    expect(centered.querySelector('vs-hero-section')?.classList).toContain('band-light');

    const photo = render(HomePage, withVariant('hero', 'photo', { image: PHOTO }));
    expect(photo.querySelector('vs-hero-section .hero-veil')).not.toBeNull();
    expect(photo.querySelector('vs-hero-section .on-photo h1')).not.toBeNull();

    const noPhoto = render(HomePage, withVariant('hero', 'photo', { image: undefined }));
    expect(noPhoto.querySelector('.hero-veil')).toBeNull();
  });

  it('services en liste, galerie mise en avant et repli à moins de 5 photos', () => {
    const list = render(HomePage, withVariant('services', 'list'));
    expect(list.querySelector('vs-services-section li.style-card')).toBeNull();
    expect(list.querySelectorAll('vs-services-section li').length).toBe(3);

    const items = (count: number) =>
      Array.from({ length: count }, (_, i) => ({
        image: PHOTO,
        caption: i ? undefined : 'Olivet',
      }));
    const featured = render(HomePage, withVariant('gallery', 'featured', { items: items(5) }));
    expect(featured.querySelector('vs-gallery-section figcaption.absolute')?.textContent).toContain(
      'Olivet',
    );
    const few = render(HomePage, withVariant('gallery', 'featured', { items: items(3) }));
    expect(few.querySelector('vs-gallery-section figcaption.absolute')).toBeNull();
  });

  it('avis mis en avant : le plus long en grand, sur un bandeau', () => {
    const reviews = [
      { author: 'Hugo', text: 'Rapide.', rating: 5 },
      { author: 'Nathalie', text: 'Devis clair, chantier tenu dans les délais.', rating: 5 },
    ];
    const page = render(HomePage, withVariant('reviews', 'highlight', { items: reviews }));
    expect(page.querySelector('vs-reviews-section')?.classList).toContain('band');
    expect(page.querySelector('vs-reviews-section blockquote')?.textContent).toContain(
      'Devis clair',
    );
  });

  it('contact centré : bandeau clair', () => {
    const page = render(HomePage, withVariant('contact', 'centered'));
    expect(page.querySelector('vs-contact-section')?.classList).toContain('band-light');
  });

  it('pose le style du site sur le gabarit', () => {
    expect(render(SiteShell, siteFixture()).getAttribute('data-style')).toBe('MODERN');
    const warm = render(SiteShell, { ...siteFixture(), style: 'WARM' });
    expect(warm.getAttribute('data-style')).toBe('WARM');
  });
});
