import { HttpErrorResponse } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';
import type { MeResponse } from '@weboria/shared-types';
import { of, throwError } from 'rxjs';
import { AuthApi } from './auth-api';
import { AuthStore } from './auth-store';

const ME: MeResponse = {
  user: {
    id: 'u1',
    email: 'julien@example.test',
    firstName: 'Julien',
    lastName: 'Martin',
    phone: null,
    hasPassword: true,
    emailVerified: true,
  },
  sites: [
    {
      id: 's1',
      name: 'Plomberie Martin',
      slug: 'plomberie-martin',
      status: 'ACTIVE',
      role: 'OWNER',
      primaryDomain: null,
    },
    {
      id: 's2',
      name: 'Martin Chauffage',
      slug: 'martin-chauffage',
      status: 'ACTIVE',
      role: 'EDITOR',
      primaryDomain: null,
    },
  ],
};

function setup(me: () => ReturnType<AuthApi['me']>) {
  localStorage.clear();
  const api = { me: vi.fn(me) };
  TestBed.configureTestingModule({ providers: [{ provide: AuthApi, useValue: api }] });
  return { store: TestBed.inject(AuthStore), api };
}

describe('AuthStore', () => {
  it('ne redemande pas la session une fois la réponse connue, même anonyme', async () => {
    const { store, api } = setup(() => throwError(() => new HttpErrorResponse({ status: 401 })));

    await expect(store.ensureLoaded()).resolves.toBe(false);
    await expect(store.ensureLoaded()).resolves.toBe(false);
    expect(api.me).toHaveBeenCalledOnce();
  });

  it('garde la session sur une erreur temporaire et la redemande ensuite', async () => {
    let fail = false;
    const { store, api } = setup(() =>
      fail ? throwError(() => new HttpErrorResponse({ status: 503 })) : of(ME),
    );
    await store.ensureLoaded();
    fail = true;
    await store.refresh();
    expect(store.isAuthenticated()).toBe(true);
    expect(api.me).toHaveBeenCalledTimes(2);
  });

  it('redemande la session après une erreur temporaire au premier chargement', async () => {
    let fail = true;
    const { store, api } = setup(() =>
      fail ? throwError(() => new HttpErrorResponse({ status: 0 })) : of(ME),
    );
    await expect(store.ensureLoaded()).resolves.toBe(false);
    fail = false;
    await expect(store.ensureLoaded()).resolves.toBe(true);
    expect(api.me).toHaveBeenCalledTimes(2);
  });

  it('prend le premier site par défaut et n’accepte qu’un site de la liste', async () => {
    const { store } = setup(() => of(ME));
    await store.ensureLoaded();

    expect(store.activeSite()?.id).toBe('s1');
    store.selectSite('s2');
    expect(store.activeSite()?.id).toBe('s2');
    store.selectSite('site-d-un-autre');
    expect(store.activeSite()?.id).toBe('s2');
  });

  it('tient le site en cours de création à l’écart du tableau de bord', async () => {
    const creating = { ...ME.sites[0], id: 's3', status: 'ONBOARDING' as const };
    const { store } = setup(() => of({ ...ME, sites: [creating, ...ME.sites] }));
    await store.ensureLoaded();

    expect(store.sites().map((site) => site.id)).toEqual(['s1', 's2']);
    expect(store.onboardingSite()?.id).toBe('s3');
    expect(store.activeSite()?.id).toBe('s1');
    store.selectSite('s3');
    expect(store.activeSite()?.id).toBe('s1');
  });
});
