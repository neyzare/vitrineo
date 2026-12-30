import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import type {
  AdminInvoice,
  CreateInvoiceRequest,
  AdminOverviewResponse,
  AdminPromoCode,
  AdminSubscriber,
  CreatePromoCodeRequest,
  UpdatePromoCodeRequest,
} from '@vitrio/shared-types';
import { firstValueFrom } from 'rxjs';

/** Espace d'administration (`/api/admin/*`), réservé aux comptes de `ADMIN_EMAILS`. */
@Injectable({ providedIn: 'root' })
export class AdminApi {
  private readonly http = inject(HttpClient);

  unlock(code: string): Promise<void> {
    return firstValueFrom(this.http.post<void>('/api/admin/unlock', { code }));
  }

  overview(): Promise<AdminOverviewResponse> {
    return firstValueFrom(this.http.get<AdminOverviewResponse>('/api/admin/overview'));
  }

  subscribers(): Promise<AdminSubscriber[]> {
    return firstValueFrom(this.http.get<AdminSubscriber[]>('/api/admin/subscribers'));
  }

  invoices(): Promise<AdminInvoice[]> {
    return firstValueFrom(this.http.get<AdminInvoice[]>('/api/admin/invoices'));
  }

  createInvoice(siteId: string, body: CreateInvoiceRequest): Promise<AdminInvoice> {
    return firstValueFrom(
      this.http.post<AdminInvoice>(`/api/admin/sites/${siteId}/invoices`, body),
    );
  }

  promoCodes(): Promise<AdminPromoCode[]> {
    return firstValueFrom(this.http.get<AdminPromoCode[]>('/api/admin/promo-codes'));
  }

  createPromoCode(body: CreatePromoCodeRequest): Promise<AdminPromoCode> {
    return firstValueFrom(this.http.post<AdminPromoCode>('/api/admin/promo-codes', body));
  }

  updatePromoCode(id: string, body: UpdatePromoCodeRequest): Promise<AdminPromoCode> {
    return firstValueFrom(this.http.patch<AdminPromoCode>(`/api/admin/promo-codes/${id}`, body));
  }
}
