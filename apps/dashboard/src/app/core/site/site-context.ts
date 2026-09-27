import { httpResource } from '@angular/common/http';
import { computed, inject, Injectable } from '@angular/core';
import type { SiteLayoutResponse } from '@vitrio/shared-types';
import { AuthStore } from '../auth/auth-store';

/**
 * Site actif et informations de la coquille (badges, formule, prochain rapport), rechargées
 * à chaque changement de site.
 */
@Injectable({ providedIn: 'root' })
export class SiteContext {
  private readonly store = inject(AuthStore);

  readonly site = this.store.activeSite;
  readonly siteId = computed(() => this.site()?.id ?? null);

  readonly layout = httpResource<SiteLayoutResponse>(() => {
    const id = this.siteId();
    return id ? `/api/sites/${id}/layout` : undefined;
  });
}
