import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import type { CityPage, Media } from '@weboria/site-schema';
import {
  type CityPagesGenerationRequest,
  type CityPagesGenerationResponse,
  MEDIA_MAX_BYTES,
  MEDIA_UPLOAD_TYPES,
  type MediaResponse,
  type MediaUploadResponse,
  type MediaUploadType,
  type PreviewLinkResponse,
  type PublishResponse,
  type SaveDraftRequest,
  type SaveDraftResponse,
  type SiteVersionsResponse,
} from '@weboria/shared-types';
import { firstValueFrom } from 'rxjs';

/** Attente entre deux interrogations de l'état d'une photo, et durée maximale. */
const POLL_INTERVAL_MS = 1_000;
const POLL_TIMEOUT_MS = 90_000;

/** Erreur d'envoi de photo, avec un message pour l'utilisateur. */
export class PhotoUploadError extends Error {}

/** Écritures de l'éditeur « Mon site » ; l'état initial est lu par `httpResource`. */
@Injectable({ providedIn: 'root' })
export class SiteEditorApi {
  private readonly http = inject(HttpClient);

  saveDraft(siteId: string, body: SaveDraftRequest): Promise<SaveDraftResponse> {
    return firstValueFrom(
      this.http.put<SaveDraftResponse>(`/api/sites/${siteId}/content/draft`, body),
    );
  }

  publish(siteId: string, revision: number): Promise<PublishResponse> {
    return firstValueFrom(
      this.http.post<PublishResponse>(`/api/sites/${siteId}/content/publish`, { revision }),
    );
  }

  versions(siteId: string): Promise<SiteVersionsResponse> {
    return firstValueFrom(
      this.http.get<SiteVersionsResponse>(`/api/sites/${siteId}/content/versions`),
    );
  }

  restore(siteId: string, version: number): Promise<PublishResponse> {
    return firstValueFrom(
      this.http.post<PublishResponse>(
        `/api/sites/${siteId}/content/versions/${version}/restore`,
        {},
      ),
    );
  }

  requestCityPages(
    siteId: string,
    cities: string[],
  ): Promise<CityPagesGenerationResponse<CityPage>> {
    return firstValueFrom(
      this.http.post<CityPagesGenerationResponse<CityPage>>(
        `/api/sites/${siteId}/city-pages/generation`,
        { cities } satisfies CityPagesGenerationRequest,
      ),
    );
  }

  cityPagesGeneration(siteId: string, id: string): Promise<CityPagesGenerationResponse<CityPage>> {
    return firstValueFrom(
      this.http.get<CityPagesGenerationResponse<CityPage>>(
        `/api/sites/${siteId}/city-pages/generation/${id}`,
      ),
    );
  }

  previewLink(siteId: string): Promise<PreviewLinkResponse> {
    return firstValueFrom(
      this.http.post<PreviewLinkResponse>(`/api/sites/${siteId}/content/preview`, {}),
    );
  }

  /**
   * Envoie une photo : formulaire présigné de l'API, envoi direct au stockage, confirmation,
   * puis attente du redimensionnement par le worker. Renvoie l'image prête à mettre dans le
   * contenu (texte alternatif à compléter).
   */
  async uploadPhoto(siteId: string, file: File): Promise<Media> {
    if (!(MEDIA_UPLOAD_TYPES as readonly string[]).includes(file.type)) {
      throw new PhotoUploadError('Format accepté : JPEG, PNG ou WebP.');
    }
    if (file.size > MEDIA_MAX_BYTES) {
      throw new PhotoUploadError('Photo trop lourde : 10 Mo au maximum.');
    }
    const { mediaId, upload } = await firstValueFrom(
      this.http.post<MediaUploadResponse>(`/api/sites/${siteId}/media`, {
        contentType: file.type as MediaUploadType,
        size: file.size,
      }),
    );

    // Envoi direct au stockage (autre origine) : ni cookie ni en-tête de l'API.
    const form = new FormData();
    for (const [name, value] of Object.entries(upload.fields)) form.append(name, value);
    form.append('file', file);
    const sent = await fetch(upload.url, { method: 'POST', body: form, credentials: 'omit' });
    if (!sent.ok) throw new PhotoUploadError('L’envoi de la photo a échoué. Réessayez.');

    let media = await firstValueFrom(
      this.http.post<MediaResponse>(`/api/sites/${siteId}/media/${mediaId}/complete`, {}),
    );
    const deadline = Date.now() + POLL_TIMEOUT_MS;
    while (media.status === 'PROCESSING' || media.status === 'UPLOADING') {
      if (Date.now() > deadline) {
        throw new PhotoUploadError('La photo met du temps à être préparée. Réessayez plus tard.');
      }
      await new Promise((resolve) => setTimeout(resolve, POLL_INTERVAL_MS));
      media = await firstValueFrom(
        this.http.get<MediaResponse>(`/api/sites/${siteId}/media/${mediaId}`),
      );
    }
    if (media.status !== 'READY' || !media.url || !media.width || !media.height) {
      throw new PhotoUploadError('Cette image n’a pas pu être lue. Essayez une autre photo.');
    }
    return { url: media.url, alt: '', width: media.width, height: media.height };
  }
}
