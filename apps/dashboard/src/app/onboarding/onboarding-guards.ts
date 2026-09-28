import { inject } from '@angular/core';
import { type CanActivateFn, Router } from '@angular/router';
import { AuthStore } from '../core/auth/auth-store';
import { OnboardingStore, stepPath } from './onboarding-store';

/**
 * Étape `step` de l'assistant : accessible une fois les précédentes remplies. Sans inscription
 * commencée, seule l'étape Métier est ouverte.
 */
export function onboardingStepGuard(step: number): CanActivateFn {
  return async () => {
    const auth = inject(AuthStore);
    const store = inject(OnboardingStore);
    const router = inject(Router);
    if (!auth.onboardingSite()) {
      // Aucune inscription en cours : rien de la précédente (autre site, autre compte).
      store.reset();
      return step === 1 ? true : router.createUrlTree(['/inscription', 'metier']);
    }
    const state = await store.load();
    if (!state) return router.createUrlTree(['/inscription', 'metier']);
    return step <= state.step ? true : router.createUrlTree(['/inscription', stepPath(state.step)]);
  };
}

/** `/inscription` : reprend à la dernière étape atteinte. */
export const resumeOnboardingGuard: CanActivateFn = async () => {
  // Injections avant tout `await` : après, le contexte d'injection est perdu (NG0203).
  const store = inject(OnboardingStore);
  const router = inject(Router);
  const state = await store.load();
  return router.createUrlTree(['/inscription', state ? stepPath(state.step) : 'metier']);
};

/** Écran Succès : seulement pour un site en ligne. */
export const launchedGuard: CanActivateFn = () => {
  const auth = inject(AuthStore);
  const store = inject(OnboardingStore);
  const siteId = store.launchedSiteId() ?? auth.activeSite()?.id ?? null;
  return siteId ? true : inject(Router).createUrlTree(['/inscription']);
};
