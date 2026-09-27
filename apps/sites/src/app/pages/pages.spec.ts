import { DOCUMENT } from '@angular/common';
import type { Type } from '@angular/core';
import { provideRouter } from '@angular/router';
import { provideIcons } from '@ng-icons/core';
import { TestBed } from '@angular/core/testing';
import { siteFixture } from '../../testing/site-fixture';
import { SITE_ICONS } from '../core/icons';
import { type RenderedSite, SITE } from '../core/site';
import { SiteShell } from '../layout/site-shell';
import { HomePage } from './home-page';
import { LegalNoticePage } from './legal-notice-page';

function render<T>(component: Type<T>, site: RenderedSite): HTMLElement {
  TestBed.resetTestingModule();
  TestBed.configureTestingModule({
    providers: [provideRouter([]), provideIcons(SITE_ICONS), { provide: SITE, useValue: site }],
  });
  const fixture = TestBed.createComponent(component);
  fixture.detectChanges();
  return fixture.nativeElement as HTMLElement;
}

describe('Pages d’un site', () => {
  it('rend les sections activées et non vides, dans l’ordre', () => {
    const page = render(HomePage, siteFixture());
    expect(page.querySelector('h1')?.textContent).toContain('Votre plombier de confiance');
    const ids = [...page.children].map((element) => element.id);
    // Urgences désactivées, réalisations et avis vides : absents.
    expect(ids).toEqual(['accueil', 'services', 'zone', 'contact']);
  });

  it('pose title, description et canonical depuis le domaine du site', () => {
    render(HomePage, siteFixture('Plomberie Martin', 'plomberie-martin.fr'));
    const document = TestBed.inject(DOCUMENT);
    expect(document.title).toBe('Plomberie Martin, plombier à Orléans');
    expect(document.querySelector('link[rel="canonical"]')?.getAttribute('href')).toBe(
      'https://plomberie-martin.fr/',
    );
    expect(document.querySelector('meta[property="og:url"]')?.getAttribute('content')).toBe(
      'https://plomberie-martin.fr/',
    );
  });

  it('génère les mentions légales depuis les informations de l’entreprise', () => {
    const text = render(LegalNoticePage, siteFixture()).textContent ?? '';
    expect(text).toContain('SIRET : 81234567800019');
    expect(text).toContain('Directeur de la publication : Julien Martin');
    expect(text).toContain('MAAF Pro, contrat n° DEC-1');
  });

  it('rend deux sites sans rien partager entre eux', () => {
    const a = render(HomePage, siteFixture('Plomberie Martin', 'a.fr')).textContent ?? '';
    const b = render(HomePage, siteFixture('Dupont Chauffage', 'b.fr')).textContent ?? '';
    expect(a).not.toContain('Dupont Chauffage');
    expect(b).not.toContain('Plomberie Martin');
  });

  it('refuse une couleur principale qui n’est pas un #RRGGBB', () => {
    const site = { ...siteFixture(), primaryColor: 'red; background: url(x)' };
    const shell = render(SiteShell, site);
    expect(shell.style.getPropertyValue('--site-primary')).toBe('#0b3b33');
  });
});
