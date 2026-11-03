import { httpResource } from '@angular/common/http';
import { computed, inject, Injectable } from '@angular/core';
import type { SiteLayoutResponse } from '@weboria/shared-types';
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
  /** Adresse publique du site actif (bouton « Voir mon site »). */
  readonly siteUrl = computed(() => publicSiteUrl(this.site()?.primaryDomain ?? null));

  readonly layout = httpResource<SiteLayoutResponse>(() => {
    const id = this.siteId();
    return id ? `/api/sites/${id}/layout` : undefined;
  });
}

/**
 * Adresse publique d'un domaine : https en production ; en local, les sites sont servis en
 * http sur le port 4300 (`<slug>.localhost:4300`).
 */
export function publicSiteUrl(domain: string | null): string | null {
  if (!domain) return null;
  return domain.endsWith('.localhost') ? `http://${domain}:4300` : `https://${domain}`;
}
