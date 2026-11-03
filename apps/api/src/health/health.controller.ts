import { Controller, Get, Inject, ServiceUnavailableException } from '@nestjs/common';
import { SkipThrottle } from '@nestjs/throttler';
import { PrismaService } from '@weboria/server-prisma';
import type Redis from 'ioredis';
import { Public } from '../auth/decorators';
import { REDIS } from '../common/redis.module';

/** Délai maximal d'une vérification de dépendance. */
const CHECK_TIMEOUT_MS = 2_000;

/**
 * Sondes de santé, publiques :
 * - `/api/health` : le processus répond (healthcheck Docker, jamais lié à la base : une panne
 *   de PostgreSQL ne doit pas faire redémarrer toutes les instances en cascade) ;
 * - `/api/health/ready` : base et Redis joignables (sonde externe, alerte).
 */
@Public()
@SkipThrottle()
@Controller('health')
export class HealthController {
  constructor(
    private readonly prisma: PrismaService,
    @Inject(REDIS) private readonly redis: Redis,
  ) {}

  /** `version` : SHA de l'image en service (vérifié après chaque déploiement). */
  @Get()
  check(): { status: 'ok'; version: string } {
    return { status: 'ok', version: process.env['APP_VERSION'] || 'dev' };
  }

  @Get('ready')
  async ready(): Promise<{ status: 'ok'; database: 'ok'; redis: 'ok' }> {
    const [database, redis] = await Promise.allSettled([
      withTimeout(this.prisma.$queryRaw`SELECT 1`),
      withTimeout(this.redis.ping()),
    ]);
    if (database.status === 'rejected' || redis.status === 'rejected') {
      throw new ServiceUnavailableException({
        status: 'unavailable',
        database: database.status === 'fulfilled' ? 'ok' : 'down',
        redis: redis.status === 'fulfilled' ? 'ok' : 'down',
      });
    }
    return { status: 'ok', database: 'ok', redis: 'ok' };
  }
}

function withTimeout<T>(promise: Promise<T>): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('délai dépassé')), CHECK_TIMEOUT_MS);
    promise.then(
      (value) => {
        clearTimeout(timer);
        resolve(value);
      },
      (error: unknown) => {
        clearTimeout(timer);
        reject(error);
      },
    );
  });
}
