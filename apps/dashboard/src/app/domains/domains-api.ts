import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import type {
  DomainSearchResponse,
  DomainTransferCodeResponse,
  SiteDomain,
  SiteDomainsResponse,
} from '@weboria/shared-types';
import { firstValueFrom } from 'rxjs';

/** Domaines d'un site (`/api/sites/:siteId/domains/*`). */
@Injectable({ providedIn: 'root' })
export class DomainsApi {
  private readonly http = inject(HttpClient);

  list(siteId: string): Promise<SiteDomainsResponse> {
    return firstValueFrom(this.http.get<SiteDomainsResponse>(`/api/sites/${siteId}/domains`));
  }

  search(siteId: string, q: string): Promise<DomainSearchResponse> {
    return firstValueFrom(
      this.http.get<DomainSearchResponse>(`/api/sites/${siteId}/domains/search`, { params: { q } }),
    );
  }

  purchase(siteId: string, hostname: string): Promise<SiteDomain> {
    return firstValueFrom(
      this.http.post<SiteDomain>(`/api/sites/${siteId}/domains/purchase`, { hostname }),
    );
  }

  connect(siteId: string, hostname: string): Promise<SiteDomain> {
    return firstValueFrom(
      this.http.post<SiteDomain>(`/api/sites/${siteId}/domains/connect`, { hostname }),
    );
  }

  check(siteId: string, domainId: string): Promise<SiteDomain> {
    return firstValueFrom(
      this.http.post<SiteDomain>(`/api/sites/${siteId}/domains/${domainId}/check`, {}),
    );
  }

  remove(siteId: string, domainId: string): Promise<void> {
    return firstValueFrom(this.http.delete<void>(`/api/sites/${siteId}/domains/${domainId}`));
  }

  transferCode(
    siteId: string,
    domainId: string,
    password?: string,
  ): Promise<DomainTransferCodeResponse> {
    return firstValueFrom(
      this.http.post<DomainTransferCodeResponse>(
        `/api/sites/${siteId}/domains/${domainId}/transfer-code`,
        { password },
      ),
    );
  }
}
