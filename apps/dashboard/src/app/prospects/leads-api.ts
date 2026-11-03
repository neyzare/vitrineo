import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import type {
  CreateLeadRequest,
  LeadContactChannel,
  LeadDetail,
  UpdateLeadRequest,
} from '@weboria/shared-types';
import type { Observable } from 'rxjs';

/** Écritures sur les prospects d'un site ; les lectures passent par `httpResource`. */
@Injectable({ providedIn: 'root' })
export class LeadsApi {
  private readonly http = inject(HttpClient);

  create(siteId: string, body: CreateLeadRequest): Observable<LeadDetail> {
    return this.http.post<LeadDetail>(`/api/sites/${siteId}/leads`, body);
  }

  update(siteId: string, leadId: string, body: UpdateLeadRequest): Observable<LeadDetail> {
    return this.http.patch<LeadDetail>(`/api/sites/${siteId}/leads/${leadId}`, body);
  }

  logContact(siteId: string, leadId: string, channel: LeadContactChannel): Observable<void> {
    return this.http.post<void>(`/api/sites/${siteId}/leads/${leadId}/contacts`, { channel });
  }

  remove(siteId: string, leadId: string): Observable<void> {
    return this.http.delete<void>(`/api/sites/${siteId}/leads/${leadId}`);
  }
}
