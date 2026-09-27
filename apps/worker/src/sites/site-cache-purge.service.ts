import { Inject, Injectable, type OnApplicationShutdown } from '@nestjs/common';
import { PrismaService } from '@vitrio/server-prisma';
import { type PurgeSiteCacheJob, SITE_CACHE_KEYS } from '@vitrio/server-queues';
import type Redis from 'ioredis';
import { CdnPurger } from './cdn-purger';

export const WORKER_REDIS = Symbol('WORKER_REDIS');

/**
 * Purge du cache d'un site : Redis d'abord, CDN ensuite. Dans l'autre ordre, le CDN
 * rechargerait la page depuis l'ancienne entrée Redis et la garderait 24 h. Idempotent :
 * une nouvelle tentative refait les deux étapes.
 */
@Injectable()
export class SiteCachePurgeService implements OnApplicationShutdown {
  constructor(
    private readonly prisma: PrismaService,
    @Inject(WORKER_REDIS) private readonly redis: Redis,
    private readonly cdn: CdnPurger,
  ) {}

  async purge({ siteId }: PurgeSiteCacheJob): Promise<void> {
    const [domains, removed] = await Promise.all([
      this.prisma.domain.findMany({ where: { siteId }, select: { hostname: true } }),
      this.redis.smembers(SITE_CACHE_KEYS.purgeHosts(siteId)),
    ]);
    const hosts = [...new Set([...domains.map((domain) => domain.hostname), ...removed])];
    await this.redis.del(SITE_CACHE_KEYS.content(siteId), ...hosts.map(SITE_CACHE_KEYS.host));
    await this.cdn.purgeHosts(hosts);
    // Retirés de l'ensemble seulement une fois purgés (un échec les garde pour la tentative
    // suivante) ; un hôte ajouté entre-temps reste pour la purge suivante.
    if (removed.length) await this.redis.srem(SITE_CACHE_KEYS.purgeHosts(siteId), ...removed);
  }

  async onApplicationShutdown(): Promise<void> {
    await this.redis.quit();
  }
}
