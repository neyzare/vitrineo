import { ForbiddenException, Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { ApiEnv } from '../config/env';

const VERIFY_URL = 'https://challenges.cloudflare.com/turnstile/v0/siteverify';

/**
 * Vérification Cloudflare Turnstile côté serveur. Sans clé secrète (hors production, la
 * configuration l'impose en production), la vérification est ignorée.
 */
@Injectable()
export class TurnstileService {
  private readonly logger = new Logger(TurnstileService.name);
  private readonly secret: string | undefined;
  /** Remplaçable dans les tests. */
  fetcher: typeof fetch = (input, init) => fetch(input, init);

  constructor(config: ConfigService<ApiEnv, true>) {
    this.secret = config.get('TURNSTILE_SECRET_KEY', { infer: true });
  }

  async verify(token: string | undefined, remoteIp: string): Promise<void> {
    if (!this.secret) return;
    if (!token) throw new ForbiddenException('Vérification anti-spam manquante.');
    let success = false;
    try {
      const response = await this.fetcher(VERIFY_URL, {
        method: 'POST',
        body: new URLSearchParams({ secret: this.secret, response: token, remoteip: remoteIp }),
        signal: AbortSignal.timeout(5_000),
      });
      success = ((await response.json()) as { success?: boolean }).success === true;
    } catch (error) {
      this.logger.error(`Turnstile injoignable : ${String(error)}`);
    }
    if (!success) throw new ForbiddenException('Vérification anti-spam échouée. Réessayez.');
  }
}
