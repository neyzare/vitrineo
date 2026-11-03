import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { computed, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { DEFAULT_NOTIFICATION_PREFERENCES, type SiteSettingsResponse } from '@weboria/shared-types';
import { SiteContext } from '../core/site/site-context';
import { fileSize, retentionLabel } from './data-tab';
import { followUpLabel } from './notifications-tab';
import { SettingsState } from './settings-state';

const SETTINGS: SiteSettingsResponse = {
  notifications: { ...DEFAULT_NOTIFICATION_PREFERENCES },
  leadRetentionMonths: 36,
  siteName: 'Plomberie Martin',
  lastExport: null,
};

describe('libellés des paramètres', () => {
  it('écrit les durées de conservation, délais de relance et tailles à la française', () => {
    expect(retentionLabel(6)).toBe('6 mois');
    expect(retentionLabel(12)).toBe('1 an');
    expect(retentionLabel(36)).toBe('3 ans');
    expect(followUpLabel(30)).toBe('Après 30 minutes');
    expect(followUpLabel(60)).toBe('Après 1 heure');
    expect(followUpLabel(1440)).toBe('Après 24 heures');
    expect(fileSize(845_000)).toBe('845 Ko');
    expect(fileSize(2_400_000)).toBe('2,4 Mo');
  });
});

describe('SettingsState', () => {
  let state: SettingsState;
  let http: HttpTestingController;

  beforeEach(async () => {
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        SettingsState,
        { provide: SiteContext, useValue: { siteId: computed(() => signal('s1')()) } },
      ],
    });
    state = TestBed.inject(SettingsState);
    http = TestBed.inject(HttpTestingController);
    const loading = state.load();
    http.expectOne('/api/sites/s1/settings').flush(SETTINGS);
    await loading;
  });

  afterEach(() => {
    http.verify();
    vi.useRealTimers();
  });

  it('applique un changement aussitôt et n’envoie que le champ modifié', async () => {
    const saving = state.setPreference('weeklyDigest', false);
    expect(state.settings()?.notifications.weeklyDigest).toBe(false);
    const request = http.expectOne('/api/sites/s1/settings');
    expect(request.request.method).toBe('PATCH');
    expect(request.request.body).toEqual({ notifications: { weeklyDigest: false } });
    request.flush({
      ...SETTINGS,
      notifications: { ...SETTINGS.notifications, weeklyDigest: false },
    });
    await saving;
    expect(state.notice()).toBe('Modification enregistrée.');
  });

  it('rétablit la valeur précédente si l’enregistrement échoue', async () => {
    const saving = state.setRetention(12);
    expect(state.settings()?.leadRetentionMonths).toBe(12);
    http
      .expectOne('/api/sites/s1/settings')
      .flush(
        { message: 'Durée de conservation invalide.' },
        { status: 400, statusText: 'Bad Request' },
      );
    await saving;
    expect(state.settings()?.leadRetentionMonths).toBe(36);
    expect(state.error()).toBe('Durée de conservation invalide.');
  });

  it('relit les réglages tant que l’export est en préparation', async () => {
    vi.useFakeTimers();
    const requesting = state.requestExport();
    http.expectOne('/api/sites/s1/exports').flush({
      id: 'e1',
      status: 'PENDING',
      size: null,
      createdAt: '2026-10-04T10:00:00Z',
      expiresAt: null,
    });
    await requesting;
    expect(state.settings()?.lastExport?.status).toBe('PENDING');

    await vi.advanceTimersByTimeAsync(5_000);
    http.expectOne('/api/sites/s1/settings').flush({
      ...SETTINGS,
      lastExport: {
        id: 'e1',
        status: 'READY',
        size: 2048,
        createdAt: '2026-10-04T10:00:00Z',
        expiresAt: '2026-10-11T10:00:00Z',
      },
    });
    await vi.advanceTimersByTimeAsync(0);
    expect(state.settings()?.lastExport?.status).toBe('READY');
    // Prêt : plus de relecture.
    await vi.advanceTimersByTimeAsync(10_000);
    http.expectNone('/api/sites/s1/settings');
  });
});
