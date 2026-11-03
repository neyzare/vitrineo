import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { signal } from '@angular/core';
import { type ComponentFixture, TestBed } from '@angular/core/testing';
import type { LeadDetail as LeadDetailData } from '@weboria/shared-types';
import { SiteContext } from '../core/site/site-context';
import { LeadDetail, pageName } from './lead-detail';

const URL = '/api/sites/site-1/leads/lead-1';

const LEAD: LeadDetailData = {
  id: 'lead-1',
  name: 'Camille Moreau',
  customerType: 'INDIVIDUAL',
  email: 'camille@example.com',
  phone: '06 12 34 56 78',
  city: 'Olivet',
  postalCode: null,
  subject: 'Ballon thermodynamique',
  message: null,
  isUrgent: false,
  channel: 'QUOTE_FORM',
  trafficSource: null,
  searchQuery: null,
  landingPath: null,
  pagesViewed: [],
  campaign: null,
  visitCount: null,
  firstVisitAt: null,
  status: 'NEW',
  amountCents: null,
  nextFollowUpAt: null,
  lostReason: null,
  note: null,
  receivedAt: '2026-09-22T16:42:00Z',
  firstContactAt: null,
  statusChangedAt: '2026-09-22T16:42:00Z',
  lastActivityAt: '2026-09-22T16:42:00Z',
  events: [],
  quoteViews: { count: 0, lastAt: null },
  retentionMonths: 36,
};

describe('LeadDetail', () => {
  let fixture: ComponentFixture<LeadDetail>;
  let http: HttpTestingController;
  let element: HTMLElement;

  beforeEach(() => {
    vi.useFakeTimers();
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        {
          provide: SiteContext,
          useValue: { siteId: signal('site-1'), site: signal({ id: 'site-1', role: 'OWNER' }) },
        },
      ],
    });
    http = TestBed.inject(HttpTestingController);
    fixture = TestBed.createComponent(LeadDetail);
    fixture.componentRef.setInput('lead', LEAD);
    fixture.detectChanges();
    element = fixture.nativeElement as HTMLElement;
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  function typeNote(text: string): HTMLTextAreaElement {
    const textarea = element.querySelector<HTMLTextAreaElement>('#lead-note');
    if (!textarea) throw new Error('Champ note absent');
    textarea.value = text;
    textarea.dispatchEvent(new Event('input'));
    return textarea;
  }

  it('enregistre la note après une pause, un envoi à la fois, et garde le dernier texte', async () => {
    typeNote('Rappeler');
    await vi.advanceTimersByTimeAsync(800);
    const first = http.expectOne({ method: 'PATCH', url: URL });
    expect(first.request.body).toEqual({ note: 'Rappeler' });

    // Nouvelle saisie puis sortie du champ pendant l'envoi : rien ne part en parallèle.
    typeNote('Rappeler après 18h').dispatchEvent(new Event('blur'));
    await vi.advanceTimersByTimeAsync(0);
    http.expectNone({ method: 'PATCH', url: URL });

    first.flush({ ...LEAD, note: 'Rappeler' });
    await vi.advanceTimersByTimeAsync(0);
    const second = http.expectOne({ method: 'PATCH', url: URL });
    expect(second.request.body).toEqual({ note: 'Rappeler après 18h' });
    second.flush({ ...LEAD, note: 'Rappeler après 18h' });
    await vi.advanceTimersByTimeAsync(800);
    http.verify();
  });

  it('envoie la note en attente quand la fiche se ferme', async () => {
    typeNote('Portail vert');
    fixture.destroy();
    await vi.advanceTimersByTimeAsync(0);
    http.expectOne({ method: 'PATCH', url: URL }).flush({ ...LEAD, note: 'Portail vert' });
    await vi.advanceTimersByTimeAsync(800);
    http.verify();
  });

  it('remet le statut enregistré dans la liste après un échec', async () => {
    const select = element.querySelector<HTMLSelectElement>('#lead-status');
    if (!select) throw new Error('Liste des statuts absente');
    select.value = 'LOST';
    select.dispatchEvent(new Event('change'));
    http
      .expectOne({ method: 'PATCH', url: URL })
      .flush({ message: 'Erreur' }, { status: 500, statusText: 'Server Error' });
    await vi.advanceTimersByTimeAsync(0);
    fixture.detectChanges();

    expect(select.value).toBe('NEW');
    expect(element.textContent).toContain('La modification n’a pas pu être enregistrée.');
  });
});

describe('pageName', () => {
  it('rend lisibles les chemins des pages vues', () => {
    expect(pageName('/')).toBe('Accueil');
    expect(pageName('/chauffe-eau')).toBe('Chauffe eau');
    expect(pageName('/services/depannage-fuite?utm=x')).toBe('Depannage fuite');
    expect(pageName('/%E0%A4%A')).toBe('%E0%A4%A');
  });
});
