import { DOCUMENT } from '@angular/common';
import type { Type } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, provideRouter } from '@angular/router';
import { PLAN_MONTHLY_PRICE_CENTS } from '@vitrio/shared-types';
import { provideVitrioIcons } from '@vitrio/ui';
import { LANDING_ENV, readLandingEnv } from './core/landing-env';
import { serializeJsonLd } from './core/seo';
import { homeJsonLd } from './core/structured-data';
import { SiteHeader } from './layout/site-header';
import { HomePage } from './pages/home-page';
import { LegalPage } from './pages/legal-page';
import { modelSiteUrl } from './pages/models-page';
import { NotFoundPage } from './pages/not-found-page';
import { OTHER_TRADES_COUNT } from './sections/trades';

const ENV = {
  siteUrl: 'https://vitrio.fr',
  appUrl: 'https://app.vitrio.fr',
  sitesUrl: 'https://vitrio.fr',
};

function render<T>(
  component: Type<T>,
  routePath = '',
): { page: HTMLElement; head: HTMLHeadElement } {
  TestBed.resetTestingModule();
  TestBed.configureTestingModule({
    providers: [
      provideRouter([]),
      provideVitrioIcons(),
      { provide: LANDING_ENV, useValue: ENV },
      { provide: ActivatedRoute, useValue: { snapshot: { routeConfig: { path: routePath } } } },
    ],
  });
  const fixture = TestBed.createComponent(component);
  fixture.detectChanges();
  return { page: fixture.nativeElement as HTMLElement, head: TestBed.inject(DOCUMENT).head };
}

describe('readLandingEnv', () => {
  it('prend les adresses locales par défaut hors production', () => {
    expect(readLandingEnv({})).toEqual({
      siteUrl: 'http://localhost:4400',
      appUrl: 'http://localhost:4200',
      sitesUrl: 'http://localhost:4300',
    });
  });

  it('normalise les adresses et les exige publiques en https pour un build de production', () => {
    const strict = { LANDING_STRICT: '1' };
    expect(
      readLandingEnv({
        ...strict,
        LANDING_SITE_URL: 'https://vitrio.fr/',
        LANDING_APP_URL: 'https://app.vitrio.fr',
        LANDING_SITES_URL: 'https://vitrio.fr',
      }),
    ).toEqual(ENV);
    expect(() => readLandingEnv(strict)).toThrow(/LANDING_SITE_URL/);
    expect(() =>
      readLandingEnv({
        ...strict,
        LANDING_SITE_URL: 'https://vitrio.fr',
        LANDING_APP_URL: 'http://app.vitrio.fr',
      }),
    ).toThrow(/LANDING_APP_URL/);
    expect(() =>
      readLandingEnv({
        ...strict,
        LANDING_SITE_URL: 'https://localhost',
        LANDING_APP_URL: 'https://app.vitrio.fr',
        LANDING_SITES_URL: 'https://vitrio.fr',
      }),
    ).toThrow(/publique/);
    expect(() => readLandingEnv({ LANDING_SITE_URL: 'pas une adresse' })).toThrow(
      /LANDING_SITE_URL/,
    );
  });
});

describe('Page d’accueil', () => {
  afterEach(() => {
    TestBed.inject(DOCUMENT)
      .head.querySelectorAll('script[type="application/ld+json"], link[rel="canonical"]')
      .forEach((element) => element.remove());
  });

  it('rend toutes les sections de la maquette, sans chiffre ni témoignage inventé', () => {
    const { page } = render(HomePage);
    const ids = [...page.querySelectorAll('section[id]')].map((section) => section.id);
    expect(ids).toEqual(['metiers', 'fonctionnalites', 'tarifs', 'questions']);
    const text = page.textContent ?? '';
    expect(text).not.toMatch(/\[NOMBRE\]|\[Nom du client\]|Déjà \d+ indépendants/);
    expect(text).not.toContain('jours pour l’essayer gratuitement');
    expect(page.querySelector('figure blockquote')).toBeNull();
    expect(text).toContain(`Et ${OTHER_TRADES_COUNT} autres métiers`);
  });

  it('ne présente le suivi des demandes et l’IA que comme réservés à la formule Pro', () => {
    const { page } = render(HomePage);
    const text = page.textContent ?? '';
    expect(text).not.toMatch(/suivi de vos demandes de clients inclus/);
    const proFeatures = [...page.querySelectorAll('#fonctionnalites h3')]
      .filter((title) => title.textContent?.includes('Formule Pro'))
      .map((title) => title.textContent?.replace('Formule Pro', '').trim());
    expect(proFeatures).toEqual(['Suivi des demandes', 'Rapport mensuel IA']);
  });

  it('annonce « Bientôt » les fonctionnalités qui n’existent pas encore', () => {
    const { page } = render(HomePage);
    const soon = [...page.querySelectorAll('#tarifs li li')]
      .filter((item) => item.textContent?.includes('Bientôt'))
      .map((item) => item.textContent?.replace('Bientôt', '').trim());
    expect(soon).toEqual([
      'Pages par ville (référencement local)',
      'Prise de rendez-vous en ligne',
    ]);
  });

  it('affiche les prix réels des formules et mène à l’inscription', () => {
    const { page } = render(HomePage);
    const prices = [...page.querySelectorAll('#tarifs li > p span:first-child')].map((span) =>
      span.textContent?.trim(),
    );
    expect(prices).toEqual(
      Object.values(PLAN_MONTHLY_PRICE_CENTS).map((cents) => String(cents / 100)),
    );
    expect(page.querySelector('#tarifs a[href^="mailto:"]')?.getAttribute('href')).toBe(
      'mailto:contact@vitrio.fr',
    );
    const signups = [...page.querySelectorAll('a')].filter(
      (link) => link.getAttribute('href') === 'https://app.vitrio.fr/creer-mon-site',
    );
    // Héros, métiers, trois formules, dernier appel.
    expect(signups.length).toBeGreaterThanOrEqual(6);
  });

  it('pose les balises SEO et les données structurées', () => {
    const { head } = render(HomePage);
    expect(head.querySelector('link[rel="canonical"]')?.getAttribute('href')).toBe(
      'https://vitrio.fr/',
    );
    expect(head.querySelector('meta[property="og:image"]')?.getAttribute('content')).toBe(
      'https://vitrio.fr/og-image.png',
    );
    const types = [...head.querySelectorAll('script[type="application/ld+json"]')].map(
      (script) => (JSON.parse(script.textContent ?? '{}') as { '@type': string })['@type'],
    );
    expect(types).toEqual(['Organization', 'SoftwareApplication', 'FAQPage']);
  });
});

describe('En-tête', () => {
  it('mène à la connexion et à l’inscription du tableau de bord', () => {
    const { page } = render(SiteHeader);
    const hrefs = [...page.querySelectorAll('a')].map((link) => link.getAttribute('href'));
    expect(hrefs).toContain('https://app.vitrio.fr/connexion');
    expect(hrefs).toContain('https://app.vitrio.fr/creer-mon-site');
    expect(hrefs).toContain('/#tarifs');
  });
});

describe('Pages légales et 404', () => {
  it.each([
    ['mentions-legales', 'Mentions légales'],
    ['confidentialite', 'Politique de confidentialité'],
    ['cgv', 'Conditions générales de vente'],
  ])('rend %s avec l’avertissement de relecture', (path, title) => {
    const { page, head } = render(LegalPage, path);
    expect(page.querySelector('h1')?.textContent?.trim()).toBe(title);
    expect(page.textContent).toContain('en cours de relecture juridique');
    expect(head.querySelector('link[rel="canonical"]')?.getAttribute('href')).toBe(
      `https://vitrio.fr/${path}/`,
    );
    head.querySelector('link[rel="canonical"]')?.remove();
  });

  it('n’indexe pas la page introuvable', () => {
    const { head } = render(NotFoundPage);
    expect(head.querySelector('meta[name="robots"]')?.getAttribute('content')).toBe('noindex');
  });
});

describe('Données structurées', () => {
  it('décrit les trois formules en euros HT par mois, sans fonctionnalité à venir', () => {
    const offers = (
      homeJsonLd(ENV)[1] as {
        offers: {
          price: string;
          description: string;
          priceSpecification: { valueAddedTaxIncluded: boolean; unitCode: string };
        }[];
      }
    ).offers;
    expect(offers.map((offer) => offer.price)).toEqual(['29.00', '59.00', '99.00']);
    expect(offers[0]?.priceSpecification).toMatchObject({
      valueAddedTaxIncluded: false,
      unitCode: 'MON',
    });
    expect(offers[2]?.description).not.toMatch(/ville|rendez-vous/);
    expect(serializeJsonLd({ text: '</script><b>' })).not.toContain('<');
  });
});

describe('Modèles', () => {
  it('mène au site d’exemple du modèle, port compris en local', () => {
    expect(modelSiteUrl('https://vitrio.fr', 'atelier')).toBe('https://modele-atelier.vitrio.fr');
    expect(modelSiteUrl('http://localhost:4300', 'cocon')).toBe(
      'http://modele-cocon.localhost:4300',
    );
  });
});
