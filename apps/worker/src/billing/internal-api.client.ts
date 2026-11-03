import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { INTERNAL_TOKEN_HEADER } from '@weboria/shared-types';
import type { WorkerEnv } from '../config/env';

/** Délai d'un appel à l'API interne : au-delà, le job est rejoué par BullMQ. */
const TIMEOUT_MS = 30_000;

/**
 * Appels du worker à l'API interne (`/api/internal/*`, jeton partagé) : la logique métier qui
 * vit dans l'API (mise en ligne d'une inscription) n'est pas dupliquée ici.
 */
@Injectable()
export class InternalApiClient {
  private readonly baseUrl: string;
  private readonly token: string;

  constructor(config: ConfigService<WorkerEnv, true>) {
    this.baseUrl = config.get('INTERNAL_API_URL', { infer: true }).replace(/\/+$/, '');
    this.token = config.get('INTERNAL_API_TOKEN', { infer: true });
  }

  /** Met en ligne une inscription payée (idempotent côté API). Erreur : le job est rejoué. */
  async launchOnboarding(siteId: string): Promise<void> {
    const response = await fetch(`${this.baseUrl}/internal/onboarding/${siteId}/launch`, {
      method: 'POST',
      headers: { [INTERNAL_TOKEN_HEADER]: this.token },
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if (!response.ok) {
      throw new Error(`Mise en ligne du site ${siteId} refusée par l'API : ${response.status}.`);
    }
  }
}
