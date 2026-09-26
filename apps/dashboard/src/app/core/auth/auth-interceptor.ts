import { HttpErrorResponse, type HttpInterceptorFn } from '@angular/common/http';
import { inject } from '@angular/core';
import { Router } from '@angular/router';
import { catchError, throwError } from 'rxjs';
import { AuthStore } from './auth-store';

/** Requêtes dont le 401 est une réponse normale, gérée par l'appelant (pas de redirection). */
const EXPECTED_401 = ['/api/auth/me', '/api/auth/login'];

/**
 * Envoie le cookie de session avec chaque appel à l'API. Sur un 401 (session expirée ou
 * révoquée), oublie la session et renvoie vers `/connexion` en mémorisant la page.
 */
export const authInterceptor: HttpInterceptorFn = (request, next) => {
  const store = inject(AuthStore);
  const router = inject(Router);

  return next(request.clone({ withCredentials: true })).pipe(
    catchError((error: unknown) => {
      const expected = EXPECTED_401.some((path) => request.url.startsWith(path));
      if (error instanceof HttpErrorResponse && error.status === 401 && !expected) {
        store.clear();
        const redirect = router.url.startsWith('/connexion') ? undefined : router.url;
        void router.navigate(['/connexion'], { queryParams: redirect ? { redirect } : {} });
      }
      return throwError(() => error);
    }),
  );
};
