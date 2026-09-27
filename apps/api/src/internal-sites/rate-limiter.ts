import { HttpException, HttpStatus, Inject, Injectable, Logger } from '@nestjs/common';
import { sha256 } from '@vitrio/server-queues';
import type Redis from 'ioredis';
import { REDIS } from '../common/redis.module';

/**
 * Compteurs à fenêtre fixe dans Redis pour les routes publiques des sites (formulaire, clics).
 * L'IP n'est jamais écrite en clair : seule son empreinte sert de clé, quelques minutes.
 * Redis indisponible : on laisse passer (Turnstile reste en place pour le formulaire).
 */
@Injectable()
export class SiteRateLimiter {
  private readonly logger = new Logger(SiteRateLimiter.name);

  constructor(@Inject(REDIS) private readonly redis: Redis) {}

  /** Lève 429 au-delà de `limit` appels sur `windowSeconds` pour cette clé. */
  async hit(scope: string, key: string, limit: number, windowSeconds: number): Promise<void> {
    const redisKey = `rate:${scope}:${key}`;
    let count: number;
    try {
      const result = await this.redis
        .multi()
        .incr(redisKey)
        .expire(redisKey, windowSeconds, 'NX')
        .exec();
      count = Number(result?.[0]?.[1] ?? 0);
    } catch (error) {
      this.logger.warn(`Limitation de débit indisponible : ${String(error)}`);
      return;
    }
    if (count > limit) {
      throw new HttpException(
        'Trop de demandes envoyées. Réessayez dans quelques minutes.',
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }
  }

  /** Empreinte d'une IP (clé de compteur, jamais conservée au-delà de la fenêtre). */
  ipKey(ip: string): string {
    return sha256(`ip:${ip}`).slice(0, 32);
  }
}
