import { BreakpointObserver } from '@angular/cdk/layout';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { Component, input, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import type { VisibilityResponse } from '@weboria/shared-types';
import { SiteContext } from '../core/site/site-context';
import { of } from 'rxjs';
import { AudienceChart } from './audience-chart';
import { Visibility } from './visibility';

const response: VisibilityResponse = {
  period: '30d',
  from: '2026-08-29',
  to: '2026-09-27',
  searchConsole: { state: 'NOT_CONNECTED', property: null, accountEmail: null, lastSyncedAt: null },
  google: null,
  engagement: { secondsPerVisit: { value: 102, previous: 108 }, pagesPerVisit: 2.6 },
  visits: { value: 10, previous: 8 },
  daily: [{ date: '2026-09-27', visits: 10, pageViews: 26, leads: 1 }],
  devices: [{ device: 'MOBILE', visits: 10, share: 100 }],
  pages: [{ path: '/', label: 'Accueil', views: 26 }],
  cities: [{ city: 'Orléans', visits: 10, share: 100 }],
  searches: [],
  searchesComparable: false,
  advanced: {
    consentRate: 60,
    consentChoices: 10,
    visitors: { value: 42, previous: 30 },
    returningRate: 25,
    bounceRate: 40,
    funnel: { visits: 120, formStarts: 9, formSubmits: 4 },
    campaigns: [{ campaign: 'soldes-hiver', visits: 12 }],
    exitPages: [],
  },
};

/** Le graphique (echarts, canvas) n'est pas rendu par jsdom : remplacé ici. */
@Component({ selector: 'vt-audience-chart', template: '' })
class FakeAudienceChart {
  readonly points = input<unknown>();
}

describe('Visibility', () => {
  async function render(role: 'OWNER' | 'EDITOR'): Promise<string> {
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        provideRouter([]),
        // Grand écran : chiffres clés complets (avec leur légende).
        {
          provide: BreakpointObserver,
          useValue: {
            isMatched: () => true,
            observe: () => of({ matches: true, breakpoints: {} }),
          },
        },
        {
          provide: SiteContext,
          useValue: {
            site: signal({ id: 'site-1', name: 'Plomberie Martin', role }),
            siteId: signal('site-1'),
          },
        },
      ],
    });
    TestBed.overrideComponent(Visibility, {
      remove: { imports: [AudienceChart] },
      add: { imports: [FakeAudienceChart] },
    });
    const fixture = TestBed.createComponent(Visibility);
    fixture.detectChanges();
    TestBed.inject(HttpTestingController)
      .expectOne((request) => request.url === '/api/sites/site-1/visibility')
      .flush(response);
    await fixture.whenStable();
    fixture.detectChanges();
    return (fixture.nativeElement as HTMLElement).textContent ?? '';
  }

  it('affiche le temps passé, les pages, les communes et l’invitation à relier Search Console', async () => {
    const text = await render('OWNER');
    expect(text).toContain('1 min 42');
    expect(text).toContain('2,6 pages vues par visite');
    expect(text).toContain('Accueil');
    expect(text).toContain('Orléans');
    expect(text).toContain('Connecter Google Search Console');
    expect(text).toContain('Conforme RGPD');
  });

  it('ne propose pas la connexion à un simple membre', async () => {
    const text = await render('EDITOR');
    expect(text).not.toContain('Connecter Google Search Console');
    expect(text).toContain('Seul le propriétaire du site peut relier Search Console.');
  });
});
