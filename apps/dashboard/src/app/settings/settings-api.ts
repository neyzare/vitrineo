import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import type {
  AcceptInvitationResponse,
  AuthUser,
  DataExportItem,
  InvitationPreviewResponse,
  InviteMemberRequest,
  SiteInvitationItem,
  SiteMembersResponse,
  SiteSettingsResponse,
  UpdateProfileRequest,
  UpdateSiteSettingsRequest,
} from '@weboria/shared-types';
import { firstValueFrom } from 'rxjs';

/** Écran Paramètres : préférences, profil, accès, export et suppression du compte. */
@Injectable({ providedIn: 'root' })
export class SettingsApi {
  private readonly http = inject(HttpClient);

  get(siteId: string): Promise<SiteSettingsResponse> {
    return firstValueFrom(this.http.get<SiteSettingsResponse>(`/api/sites/${siteId}/settings`));
  }

  update(siteId: string, body: UpdateSiteSettingsRequest): Promise<SiteSettingsResponse> {
    return firstValueFrom(
      this.http.patch<SiteSettingsResponse>(`/api/sites/${siteId}/settings`, body),
    );
  }

  updateProfile(body: UpdateProfileRequest): Promise<AuthUser> {
    return firstValueFrom(this.http.patch<AuthUser>('/api/account/profile', body));
  }

  members(siteId: string): Promise<SiteMembersResponse> {
    return firstValueFrom(this.http.get<SiteMembersResponse>(`/api/sites/${siteId}/members`));
  }

  invite(siteId: string, body: InviteMemberRequest): Promise<SiteInvitationItem> {
    return firstValueFrom(
      this.http.post<SiteInvitationItem>(`/api/sites/${siteId}/invitations`, body),
    );
  }

  revokeInvitation(siteId: string, invitationId: string): Promise<void> {
    return firstValueFrom(
      this.http.delete<void>(`/api/sites/${siteId}/invitations/${invitationId}`),
    );
  }

  removeMember(siteId: string, userId: string): Promise<void> {
    return firstValueFrom(this.http.delete<void>(`/api/sites/${siteId}/members/${userId}`));
  }

  requestExport(siteId: string): Promise<DataExportItem> {
    return firstValueFrom(this.http.post<DataExportItem>(`/api/sites/${siteId}/exports`, {}));
  }

  /** Suppression : nom du site recopié et mot de passe (nouvelle authentification). */
  deleteAccount(siteId: string, confirmation: string, password?: string): Promise<void> {
    return firstValueFrom(
      this.http.post<void>(`/api/sites/${siteId}/deletion`, {
        confirmation,
        ...(password ? { password } : {}),
      }),
    );
  }

  previewInvitation(token: string): Promise<InvitationPreviewResponse> {
    return firstValueFrom(
      this.http.post<InvitationPreviewResponse>('/api/invitations/preview', { token }),
    );
  }

  acceptInvitation(token: string): Promise<AcceptInvitationResponse> {
    return firstValueFrom(
      this.http.post<AcceptInvitationResponse>('/api/invitations/accept', { token }),
    );
  }
}

/** Téléchargement direct (session du navigateur) : le serveur relaie l'archive. */
export function exportDownloadUrl(siteId: string, exportId: string): string {
  return `/api/sites/${siteId}/exports/${exportId}/download`;
}
