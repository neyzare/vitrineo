import { HttpClient, provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { Router } from '@angular/router';
import { firstValueFrom } from 'rxjs';
import { authInterceptor } from './auth-interceptor';
import { AuthStore } from './auth-store';

function setup(currentUrl = '/prospects') {
  const store = { clear: vi.fn() };
  const router = { url: currentUrl, navigate: vi.fn().mockResolvedValue(true) };
  TestBed.configureTestingModule({
    providers: [
      provideHttpClient(withInterceptors([authInterceptor])),
      provideHttpClientTesting(),
      { provide: AuthStore, useValue: store },
      { provide: Router, useValue: router },
    ],
  });
  return {
    http: TestBed.inject(HttpClient),
    backend: TestBed.inject(HttpTestingController),
    store,
    router,
  };
}

describe('authInterceptor', () => {
  it('envoie le cookie de session avec chaque appel', () => {
    const { http, backend } = setup();

    void firstValueFrom(http.get('/api/sites/1'));

    expect(backend.expectOne('/api/sites/1').request.withCredentials).toBe(true);
  });

  it('sur un 401, oublie la session et renvoie vers la connexion en mémorisant la page', async () => {
    const { http, backend, store, router } = setup('/prospects?page=2');

    const request = firstValueFrom(http.get('/api/sites/1'));
    backend.expectOne('/api/sites/1').flush(null, { status: 401, statusText: 'Unauthorized' });

    await expect(request).rejects.toBeTruthy();
    expect(store.clear).toHaveBeenCalledOnce();
    expect(router.navigate).toHaveBeenCalledWith(['/connexion'], {
      queryParams: { redirect: '/prospects?page=2' },
    });
  });

  it('laisse l’appelant gérer le 401 attendu de /auth/me et /auth/login', async () => {
    const { http, backend, store, router } = setup();

    const me = firstValueFrom(http.get('/api/auth/me'));
    backend.expectOne('/api/auth/me').flush(null, { status: 401, statusText: 'Unauthorized' });
    await expect(me).rejects.toBeTruthy();

    expect(store.clear).not.toHaveBeenCalled();
    expect(router.navigate).not.toHaveBeenCalled();
  });
});
