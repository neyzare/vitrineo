import { DOCUMENT } from '@angular/common';
import type { Type } from '@angular/core';
import { provideRouter } from '@angular/router';
import { provideIcons } from '@ng-icons/core';
import { TestBed } from '@angular/core/testing';
import { siteFixture } from '../../testing/site-fixture';
import { SITE_ICONS } from '../core/icons';
import { FORM_CONFIG, HOSTING, type RenderedSite, SITE } from '../core/site';
import { SiteShell } from '../layout/site-shell';
import { HomePage } from './home-page';
import { LegalNoticePage } from './legal-notice-page';
import { NotFoundPage } from './not-found-page';
import { PrivacyPage } from './privacy-page';

function render<T>(component: Type<T>, site: RenderedSite): HTMLElement {
  TestBed.resetTestingModule();
  TestBed.configureTestingModule({
    providers: [
      provideRouter([]),
      provideIcons(SITE_ICONS),
      { provide: SITE, useValue: site },
      { provide: FORM_CONFIG, useValue: {} },
      {
        provide: HOSTING,
        useValue: {
          name: 'OVH SAS',
          address: '2 rue Kellermann, Roubaix',
          phone: '09 72 10 10 07',
        },
      },
    ],
  });
  const fixture = TestBed.createComponent(component);
  fixture.detectChanges();
  return fixture.nativeElement as HTMLElement;
}

describe('Pages d’un site', () => {
  it('rend les sections activées et non vides, dans l’ordre', () => {
    const page = render(HomePage, siteFixture());
    // Aucune promesse par défaut (7j/7, RGE…) : le titre reste neutre.
    expect(page.querySelector('h1')?.textContent).toContain('Votre plombier à Orléans');
    const ids = [...page.querySelectorAll('[role="region"]')].map((element) => element.id);
    // Urgences désactivées, réalisations et avis vides : absents.
    expect(ids).toEqual(['accueil', 'services', 'atouts', 'deroule', 'zone', 'faq', 'contact']);
  });

  it('propose un formulaire de demande envoyé au domaine du site, sans champ de site', () => {
    const page = render(HomePage, siteFixture());
    const form = page.querySelector<HTMLFormElement>('form[data-lead-form]');
    expect(form?.getAttribute('method')).toBe('post');
    expect(form?.getAttribute('action')).toBe('/demande');
    const names = [...(form?.elements ?? [])].map((field) => field.getAttribute('name'));
    expect(names).toEqual(
      expect.arrayContaining([
        'name',
        'phone',
        'email',
        'city',
        'subject',
        'message',
        'isUrgent',
        'hp_ref',
      ]),
    );
    expect(names).not.toContain('siteId');
    const subjects = [...(form?.querySelectorAll('option') ?? [])].map((option) => option.value);
    // Première option vide : le visiteur doit choisir (champ obligatoire).
    expect(subjects).toEqual([
      '',
      'Dépannage et fuites',
      'Chauffe-eau et ballons',
      'Salle de bain',
      'Autre demande',
    ]);
    // Turnstile n'est pas configuré : pas de widget.
    expect(page.querySelector('.cf-turnstile')).toBeNull();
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
    expect(text).toContain('OVH SAS');
    expect(text).toContain('Téléphone : 09 72 10 10 07');
  });

  it('présente la conservation, les destinataires et tous les droits RGPD', () => {
    const text = (render(PrivacyPage, siteFixture()).textContent ?? '').replace(/\s+/g, ' ');
    expect(text).toContain('conservées 3 ans');
    expect(text).toContain('sous-traitant');
    expect(text).toContain('limitation ou la portabilité');
    expect(text).toContain('écrivant à contact@example.fr. Vous pouvez');
  });

  it('marque une page inconnue en 404, non indexée', () => {
    render(NotFoundPage, siteFixture());
    const document = TestBed.inject(DOCUMENT);
    expect(document.querySelector('meta[name="robots"]')?.getAttribute('content')).toBe('noindex');
    expect(document.querySelector('link[rel="canonical"]')).toBeNull();
  });

  it('rend deux sites sans rien partager entre eux', () => {
    const a = render(HomePage, siteFixture('Plomberie Martin', 'a.fr')).textContent ?? '';
    const b = render(HomePage, siteFixture('Dupont Chauffage', 'b.fr')).textContent ?? '';
    expect(a).not.toContain('Dupont Chauffage');
    expect(b).not.toContain('Plomberie Martin');
  });

  it('refuse une couleur trop claire pour du texte blanc', () => {
    const shell = render(SiteShell, { ...siteFixture(), primaryColor: '#FDE68A' });
    expect(shell.style.getPropertyValue('--site-primary')).toBe('#0b3b33');
  });

  it('refuse une couleur principale qui n’est pas un #RRGGBB', () => {
    const site = { ...siteFixture(), primaryColor: 'red; background: url(x)' };
    const shell = render(SiteShell, site);
    expect(shell.style.getPropertyValue('--site-primary')).toBe('#0b3b33');
  });
});
