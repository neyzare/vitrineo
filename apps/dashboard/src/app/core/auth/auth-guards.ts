import { inject } from '@angular/core';
import { type CanActivateFn, Router } from '@angular/router';
import { AuthStore } from './auth-store';

/** Espace connecté : sinon, vers `/connexion` en mémorisant la page demandée. */
export const authGuard: CanActivateFn = async (_route, state) => {
  const store = inject(AuthStore);
  const router = inject(Router);
  if (await store.ensureLoaded()) return true;
  return router.createUrlTree(['/connexion'], { queryParams: { redirect: state.url } });
};

/** Pages de connexion : un utilisateur déjà connecté va directement au tableau de bord. */
export const guestGuard: CanActivateFn = async () => {
  const store = inject(AuthStore);
  const router = inject(Router);
  return (await store.ensureLoaded()) ? router.createUrlTree(['/']) : true;
};

/** Pages d'un site : un compte sans site (avant l'onboarding) va sur la page d'accueil dédiée. */
export const hasSiteGuard: CanActivateFn = () => {
  const store = inject(AuthStore);
  return store.sites().length > 0 ? true : inject(Router).createUrlTree(['/bienvenue']);
};
