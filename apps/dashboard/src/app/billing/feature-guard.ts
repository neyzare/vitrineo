import { HttpClient } from '@angular/common/http';
import { inject } from '@angular/core';
import { type CanActivateFn, Router } from '@angular/router';
import { hasFeature, type PlanFeature, type SiteLayoutResponse } from '@weboria/shared-types';
import { firstValueFrom } from 'rxjs';
import { AuthStore } from '../core/auth/auth-store';

/**
 * Page réservée à une fonctionnalité de formule : sans elle, l'écran Abonnement présente la
 * formule qui la débloque. L'API vérifie de son côté (403), ceci n'est qu'un confort.
 */
export function featureGuard(feature: PlanFeature): CanActivateFn {
  return async () => {
    const auth = inject(AuthStore);
    const router = inject(Router);
    const http = inject(HttpClient);
    const siteId = auth.activeSite()?.id;
    if (!siteId) return true;
    try {
      const layout = await firstValueFrom(
        http.get<SiteLayoutResponse>(`/api/sites/${siteId}/layout`),
      );
      return hasFeature(layout.plan, feature)
        ? true
        : router.createUrlTree(['/abonnement'], { queryParams: { fonction: feature } });
    } catch {
      // Coquille indisponible : la page s'ouvre, l'API tranchera.
      return true;
    }
  };
}
