import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import {
  type ActivatedRouteSnapshot,
  provideRouter,
  Router,
  type RouterStateSnapshot,
  type UrlTree,
} from '@angular/router';
import { authGuard, guestGuard, hasSiteGuard } from './auth-guards';
import { AuthStore } from './auth-store';

function setup(authenticated: boolean, siteCount = 1, onboarding = false) {
  TestBed.configureTestingModule({
    providers: [
      provideRouter([]),
      {
        provide: AuthStore,
        useValue: {
          ensureLoaded: vi.fn().mockResolvedValue(authenticated),
          sites: signal(Array.from({ length: siteCount }, (_, i) => ({ id: `s${i}` }))),
          onboardingSite: signal(onboarding ? { id: 'nouveau', status: 'ONBOARDING' } : null),
        },
      },
    ],
  });
  const router = TestBed.inject(Router);
  const run = <T>(guard: (...args: never[]) => T, url = '/prospects') =>
    TestBed.runInInjectionContext(() =>
      (guard as unknown as (r: ActivatedRouteSnapshot, s: RouterStateSnapshot) => T)(
        {} as ActivatedRouteSnapshot,
        { url } as RouterStateSnapshot,
      ),
    );
  return { router, run };
}

const serialize = (router: Router, value: unknown) => router.serializeUrl(value as UrlTree);

describe('guards d’authentification', () => {
  it('authGuard laisse passer un utilisateur connecté', async () => {
    const { run } = setup(true);
    await expect(run(authGuard)).resolves.toBe(true);
  });

  it('authGuard renvoie vers la connexion en mémorisant la page demandée', async () => {
    const { router, run } = setup(false);
    expect(serialize(router, await run(authGuard, '/prospects'))).toBe(
      '/connexion?redirect=%2Fprospects',
    );
  });

  it('guestGuard renvoie un utilisateur connecté vers le tableau de bord', async () => {
    const connected = setup(true);
    expect(serialize(connected.router, await connected.run(guestGuard))).toBe('/');
  });

  it('hasSiteGuard envoie un compte sans site vers la création de son site', () => {
    const { router, run } = setup(true, 0);
    expect(serialize(router, run(hasSiteGuard))).toBe('/inscription/metier');
  });

  it('hasSiteGuard fait reprendre une inscription commencée', () => {
    const { router, run } = setup(true, 0, true);
    expect(serialize(router, run(hasSiteGuard))).toBe('/inscription');
  });
});
