import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import type { OnboardingAnswerKey, OnboardingAnswers, SiteContent } from '@weboria/site-schema';
import type {
  AiGenerationResponse,
  CheckoutResponse,
  LaunchChecklistResponse,
  OnboardingResponse,
  SiretLookupResponse,
  SlugAvailabilityResponse,
  StartOnboardingRequest,
} from '@weboria/shared-types';
import { firstValueFrom } from 'rxjs';

export type OnboardingState = OnboardingResponse<OnboardingAnswers>;
export type GenerationState = AiGenerationResponse<SiteContent>;

/** Appels de l'inscription en 6 étapes (`/api/onboarding`, `/api/sites/:siteId/onboarding`). */
@Injectable({ providedIn: 'root' })
export class OnboardingApi {
  private readonly http = inject(HttpClient);

  start(body: StartOnboardingRequest): Promise<OnboardingState> {
    return firstValueFrom(this.http.post<OnboardingState>('/api/onboarding', body));
  }

  get(siteId: string): Promise<OnboardingState> {
    return firstValueFrom(this.http.get<OnboardingState>(`/api/sites/${siteId}/onboarding`));
  }

  save<K extends OnboardingAnswerKey>(
    siteId: string,
    key: K,
    value: NonNullable<OnboardingAnswers[K]>,
  ): Promise<OnboardingState> {
    return firstValueFrom(
      this.http.put<OnboardingState>(`/api/sites/${siteId}/onboarding/${key}`, value),
    );
  }

  generation(siteId: string): Promise<GenerationState> {
    return firstValueFrom(
      this.http.get<GenerationState>(`/api/sites/${siteId}/onboarding/generation`),
    );
  }

  requestGeneration(siteId: string): Promise<GenerationState> {
    return firstValueFrom(
      this.http.post<GenerationState>(`/api/sites/${siteId}/onboarding/generation`, {}),
    );
  }

  checkout(siteId: string): Promise<CheckoutResponse> {
    return firstValueFrom(
      this.http.post<CheckoutResponse>(`/api/sites/${siteId}/onboarding/checkout`, {}),
    );
  }

  launch(siteId: string): Promise<OnboardingState> {
    return firstValueFrom(
      this.http.post<OnboardingState>(`/api/sites/${siteId}/onboarding/launch`, {}),
    );
  }

  checklist(siteId: string): Promise<LaunchChecklistResponse> {
    return firstValueFrom(
      this.http.get<LaunchChecklistResponse>(`/api/sites/${siteId}/onboarding/checklist`),
    );
  }

  slugAvailability(slug: string): Promise<SlugAvailabilityResponse> {
    return firstValueFrom(
      this.http.get<SlugAvailabilityResponse>('/api/onboarding/slug-availability', {
        params: { slug },
      }),
    );
  }

  lookupSiret(siret: string): Promise<SiretLookupResponse> {
    return firstValueFrom(
      this.http.get<SiretLookupResponse>(`/api/onboarding/siret/${encodeURIComponent(siret)}`),
    );
  }
}
