import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import type {
  AdviceItem,
  AdviceListResponse,
  AdviceStatus,
  ReportDetail,
  ReportsResponse,
  ReviewsResponse,
} from '@weboria/shared-types';
import { firstValueFrom } from 'rxjs';

/** Conseils IA, rapports mensuels et avis Google (`/api/sites/:siteId/…`). */
@Injectable({ providedIn: 'root' })
export class AdviceApi {
  private readonly http = inject(HttpClient);

  list(siteId: string): Promise<AdviceListResponse> {
    return firstValueFrom(this.http.get<AdviceListResponse>(`/api/sites/${siteId}/advices`));
  }

  setStatus(siteId: string, adviceId: string, status: AdviceStatus): Promise<AdviceItem> {
    return firstValueFrom(
      this.http.patch<AdviceItem>(`/api/sites/${siteId}/advices/${adviceId}`, { status }),
    );
  }

  reports(siteId: string): Promise<ReportsResponse> {
    return firstValueFrom(this.http.get<ReportsResponse>(`/api/sites/${siteId}/reports`));
  }

  report(siteId: string, reportId: string): Promise<ReportDetail> {
    return firstValueFrom(this.http.get<ReportDetail>(`/api/sites/${siteId}/reports/${reportId}`));
  }

  reviews(siteId: string): Promise<ReviewsResponse> {
    return firstValueFrom(this.http.get<ReviewsResponse>(`/api/sites/${siteId}/reviews`));
  }

  draftReply(siteId: string, reviewId: string): Promise<void> {
    return firstValueFrom(
      this.http.post<void>(`/api/sites/${siteId}/reviews/${reviewId}/draft`, {}),
    );
  }
}
