import { Inject, Injectable, type OnApplicationShutdown } from '@nestjs/common';
import { PrismaService } from '@weboria/server-prisma';
import { type PurgeSiteCacheJob, SITE_CACHE_KEYS } from '@weboria/server-queues';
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
    const [site, domains, removed] = await Promise.all([
      this.prisma.site.findUnique({
        where: { id: siteId },
        select: { cachePurgePendingSince: true },
      }),
      this.prisma.domain.findMany({ where: { siteId }, select: { hostname: true } }),
      this.redis.smembers(SITE_CACHE_KEYS.purgeHosts(siteId)),
    ]);
    const hosts = [...new Set([...domains.map((domain) => domain.hostname), ...removed])];
    await this.redis.del(SITE_CACHE_KEYS.content(siteId), ...hosts.map(SITE_CACHE_KEYS.host));
    await this.cdn.purgeHosts(hosts);
    // Retirés de l'ensemble seulement une fois purgés (un échec les garde pour la tentative
    // suivante) ; un hôte ajouté entre-temps reste pour la purge suivante.
    if (removed.length) await this.redis.srem(SITE_CACHE_KEYS.purgeHosts(siteId), ...removed);
    // Purge demandée (outbox) confirmée, seulement si aucune publication n'a eu lieu depuis la
    // lecture : sinon la demande plus récente reste, et le balayage la reprendra.
    const pending = site?.cachePurgePendingSince;
    if (pending) {
      await this.prisma.site.updateMany({
        where: { id: siteId, cachePurgePendingSince: pending },
        data: { cachePurgePendingSince: null },
      });
    }
  }

  /**
   * Sites dont la purge a été demandée il y a plus de `graceMs` sans être confirmée (job
   * perdu : Redis indisponible au moment de publier, worker arrêté). Tâche système, tous
   * sites confondus.
   */
  async pendingSites(graceMs: number, limit = 100): Promise<string[]> {
    const sites = await this.prisma.site.findMany({
      where: { cachePurgePendingSince: { lt: new Date(Date.now() - graceMs) } },
      orderBy: { cachePurgePendingSince: 'asc' },
      take: limit,
      select: { id: true },
    });
    return sites.map((site) => site.id);
  }

  async onApplicationShutdown(): Promise<void> {
    await this.redis.quit();
  }
}
