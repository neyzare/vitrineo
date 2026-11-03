import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import type {
  BillingResponse,
  CheckoutRequest,
  CheckoutResponse,
  PortalRequest,
  PortalResponse,
} from '@weboria/shared-types';
import { firstValueFrom } from 'rxjs';

/** Abonnement du site (`/api/sites/:siteId/billing/*`) : lecture, Checkout, portail Stripe. */
@Injectable({ providedIn: 'root' })
export class BillingApi {
  private readonly http = inject(HttpClient);

  get(siteId: string): Promise<BillingResponse> {
    return firstValueFrom(this.http.get<BillingResponse>(`/api/sites/${siteId}/billing`));
  }

  checkout(siteId: string, body: CheckoutRequest): Promise<CheckoutResponse> {
    return firstValueFrom(
      this.http.post<CheckoutResponse>(`/api/sites/${siteId}/billing/checkout`, body),
    );
  }

  portal(siteId: string, body: PortalRequest): Promise<PortalResponse> {
    return firstValueFrom(
      this.http.post<PortalResponse>(`/api/sites/${siteId}/billing/portal`, body),
    );
  }
}

/** Seules les pages de Stripe peuvent recevoir l'utilisateur (défense en profondeur). */
export function isStripeUrl(url: string): boolean {
  try {
    const { protocol, hostname } = new URL(url);
    return protocol === 'https:' && (hostname === 'stripe.com' || hostname.endsWith('.stripe.com'));
  } catch {
    return false;
  }
}
