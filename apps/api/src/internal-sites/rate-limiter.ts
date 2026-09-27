import { HttpException, HttpStatus, Inject, Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createHmac } from 'node:crypto';
import type Redis from 'ioredis';
import { REDIS } from '../common/redis.module';
import type { ApiEnv } from '../config/env';

/**
 * Compteurs à fenêtre fixe dans Redis pour les routes publiques des sites (formulaire, clics).
 * L'IP n'est jamais écrite en clair : seule son empreinte sert de clé, quelques minutes.
 * Redis indisponible : on laisse passer (Turnstile reste en place pour le formulaire).
 */
@Injectable()
export class SiteRateLimiter {
  private readonly logger = new Logger(SiteRateLimiter.name);
  private readonly secret: string;

  constructor(
    @Inject(REDIS) private readonly redis: Redis,
    config: ConfigService<ApiEnv, true>,
  ) {
    // Clé de l'empreinte : sans secret, une empreinte d'IPv4 se retrouve par force brute.
    this.secret = config.get('IP_HASH_SECRET', { infer: true });
  }

  /** Lève 429 au-delà de `limit` appels sur `windowSeconds` pour cette clé. */
  async hit(
    scope: string,
    key: string,
    limit: number,
    windowSeconds: number,
    message = 'Trop de demandes envoyées. Réessayez dans quelques minutes.',
  ): Promise<void> {
    if (!(await this.allow(scope, key, limit, windowSeconds))) {
      throw new HttpException(message, HttpStatus.TOO_MANY_REQUESTS);
    }
  }

  /**
   * Même compteur, sans exception : `false` au-delà de la limite (l'appel est alors ignoré en
   * silence, ex. statistiques). Redis indisponible : `true`.
   */
  async allow(scope: string, key: string, limit: number, windowSeconds: number): Promise<boolean> {
    const redisKey = `rate:${scope}:${key}`;
    try {
      const result = await this.redis
        .multi()
        .incr(redisKey)
        .expire(redisKey, windowSeconds, 'NX')
        .exec();
      return Number(result?.[0]?.[1] ?? 0) <= limit;
    } catch (error) {
      this.logger.warn(`Limitation de débit indisponible : ${String(error)}`);
      return true;
    }
  }

  /**
   * Empreinte d'une IP (clé de compteur, jamais conservée au-delà de la fenêtre). Une IPv6 est
   * ramenée à son /64 : un même abonné en change librement à l'intérieur.
   */
  ipKey(ip: string): string {
    return createHmac('sha256', this.secret).update(networkOf(ip)).digest('hex').slice(0, 32);
  }
}

/** Réseau d'une IP pour la limitation : IPv4 telle quelle, IPv6 réduite à son préfixe /64. */
export function networkOf(ip: string): string {
  const address = ip.replace(/^::ffff:/i, '').toLowerCase();
  if (!address.includes(':')) return address;
  const [head = '', tail = ''] = address.split('::');
  const left = head ? head.split(':') : [];
  const right = tail ? tail.split(':') : [];
  const groups = address.includes('::')
    ? [...left, ...Array<string>(8 - left.length - right.length).fill('0'), ...right]
    : left;
  return `${groups
    .slice(0, 4)
    .map((group) => group.replace(/^0+(?=.)/, ''))
    .join(':')}::/64`;
}
