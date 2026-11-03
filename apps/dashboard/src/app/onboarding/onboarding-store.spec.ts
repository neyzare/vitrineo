import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import type { SiteSummary } from '@weboria/shared-types';
import { AuthStore } from '../core/auth/auth-store';
import { type GenerationState, OnboardingApi, type OnboardingState } from './onboarding-api';
import { OnboardingStore, stepPath } from './onboarding-store';

const STATE: OnboardingState = {
  siteId: 's1',
  status: 'ONBOARDING',
  step: 2,
  answers: { trade: { trade: 'plombier' } },
  suggestedSlug: null,
  baseDomain: 'localhost',
  freeLaunch: true,
  billingEnabled: false,
  uploadsEnabled: false,
};

const generation = (status: 'QUEUED' | 'RUNNING' | 'SUCCEEDED'): GenerationState => ({
  generation: { id: 'g1', status, createdAt: '2026-09-28T10:00:00.000Z', stale: false },
  content: null,
  usedFallback: status !== 'SUCCEEDED',
  recommendedStyle: null,
  remaining: 4,
});

function setup(onboardingSite: Partial<SiteSummary> | null = { id: 's1' }) {
  const api = {
    get: vi.fn().mockResolvedValue(STATE),
    start: vi.fn().mockResolvedValue(STATE),
    save: vi.fn().mockResolvedValue({ ...STATE, step: 3 }),
    generation: vi.fn(),
    requestGeneration: vi.fn(),
    launch: vi.fn().mockResolvedValue({ ...STATE, status: 'ACTIVE', step: 6 }),
  };
  const auth = {
    onboardingSite: signal(onboardingSite),
    refresh: vi.fn().mockResolvedValue(undefined),
    selectSite: vi.fn(),
  };
  TestBed.configureTestingModule({
    providers: [
      { provide: OnboardingApi, useValue: api },
      { provide: AuthStore, useValue: auth },
    ],
  });
  return { store: TestBed.inject(OnboardingStore), api, auth };
}

describe('OnboardingStore', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it('reprend l’inscription en cours, une seule fois', async () => {
    const { store, api } = setup();
    expect(await store.load()).toEqual(STATE);
    await store.load();
    expect(api.get).toHaveBeenCalledOnce();
  });

  it('n’a rien à reprendre sans site en création', async () => {
    const { store, api } = setup(null);
    expect(await store.load()).toBeNull();
    expect(api.get).not.toHaveBeenCalled();
  });

  it('crée le site au choix du métier et le signale à la session', async () => {
    const { store, auth } = setup(null);
    await store.start({ trade: 'plombier' });
    expect(store.siteId()).toBe('s1');
    expect(auth.refresh).toHaveBeenCalled();
    expect(store.saveStatus()).toBe('saved');
  });

  it('signale un enregistrement échoué', async () => {
    const { store, api } = setup();
    await store.load();
    api.save.mockRejectedValueOnce(new Error('réseau'));
    await expect(store.save('plan', { plan: 'pro' })).rejects.toThrow();
    expect(store.saveStatus()).toBe('error');
  });

  it('suit la rédaction jusqu’à sa fin, puis s’arrête', async () => {
    const { store, api } = setup();
    await store.load();
    api.requestGeneration.mockResolvedValue(generation('QUEUED'));
    api.generation
      .mockResolvedValueOnce(generation('RUNNING'))
      .mockResolvedValueOnce(generation('SUCCEEDED'));

    await store.requestGeneration();
    expect(store.generating()).toBe(true);
    await vi.advanceTimersByTimeAsync(1_500);
    expect(store.generation()?.generation?.status).toBe('RUNNING');
    await vi.advanceTimersByTimeAsync(1_500);
    expect(store.generating()).toBe(false);
    await vi.advanceTimersByTimeAsync(10_000);
    expect(api.generation).toHaveBeenCalledTimes(2);
  });

  it('met en ligne puis sélectionne le nouveau site', async () => {
    const { store, auth } = setup();
    await store.load();
    await store.launch();
    expect(store.launchedSiteId()).toBe('s1');
    expect(auth.refresh).toHaveBeenCalled();
    expect(auth.selectSite).toHaveBeenCalledWith('s1');
  });
});

describe('stepPath', () => {
  it('donne le chemin de chaque étape, bornée', () => {
    expect(stepPath(1)).toBe('metier');
    expect(stepPath(3)).toBe('style');
    expect(stepPath(6)).toBe('formule');
    expect(stepPath(0)).toBe('metier');
  });
});
