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

  async purge({ siteId, hostnames = [] }: PurgeSiteCacheJob): Promise<void> {
    const domains = await this.prisma.domain.findMany({
      where: { siteId },
      select: { hostname: true },
    });
    const hosts = [...new Set([...domains.map((domain) => domain.hostname), ...hostnames])];
    await this.redis.del(SITE_CACHE_KEYS.content(siteId), ...hosts.map(SITE_CACHE_KEYS.host));
    await this.cdn.purgeHosts(hosts);
  }

  async onApplicationShutdown(): Promise<void> {
    await this.redis.quit();
  }
}
