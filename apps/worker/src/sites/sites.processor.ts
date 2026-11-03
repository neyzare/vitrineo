import { InjectQueue, Processor, WorkerHost } from '@nestjs/bullmq';
import { Logger, type OnApplicationBootstrap } from '@nestjs/common';
import {
  PURGE_SWEEP_GRACE_MS,
  type PurgeSiteCacheJob,
  purgeSiteCacheOptions,
  QUEUES,
  SITE_JOBS,
} from '@weboria/server-queues';
import type { Job, Queue } from 'bullmq';
import { SiteCachePurgeService } from './site-cache-purge.service';

/**
 * File `sites` : purge du cache de rendu (Redis puis CDN) après un changement visible, et
 * reprise chaque minute des purges demandées mais jamais confirmées (outbox).
 */
@Processor(QUEUES.sites)
export class SitesProcessor extends WorkerHost implements OnApplicationBootstrap {
  private readonly logger = new Logger(SitesProcessor.name);

  constructor(
    private readonly purge: SiteCachePurgeService,
    @InjectQueue(QUEUES.sites) private readonly queue: Queue<PurgeSiteCacheJob | undefined>,
  ) {
    super();
  }

  async onApplicationBootstrap(): Promise<void> {
    await this.queue.upsertJobScheduler(
      SITE_JOBS.sweepPurges,
      { every: 60_000 },
      {
        name: SITE_JOBS.sweepPurges,
        opts: { attempts: 1, removeOnComplete: true, removeOnFail: { age: 24 * 60 * 60 } },
      },
    );
  }

  async process(job: Job<PurgeSiteCacheJob | undefined>): Promise<void> {
    switch (job.name) {
      case SITE_JOBS.purgeCache:
        if (job.data) await this.purge.purge(job.data);
        return;
      case SITE_JOBS.sweepPurges:
        return this.sweep();
      default:
        this.logger.warn(`Job inconnu ignoré : ${job.name}`);
    }
  }

  private async sweep(): Promise<void> {
    const siteIds = await this.purge.pendingSites(PURGE_SWEEP_GRACE_MS);
    if (!siteIds.length) return;
    this.logger.warn(`Purges du cache reprises : ${siteIds.length} site(s).`);
    await Promise.all(
      siteIds.map((siteId) =>
        this.queue.add(SITE_JOBS.purgeCache, { siteId }, purgeSiteCacheOptions(siteId)),
      ),
    );
  }
}
