import { Processor, WorkerHost } from '@nestjs/bullmq';
import { Logger } from '@nestjs/common';
import { type PurgeSiteCacheJob, QUEUES, SITE_JOBS } from '@vitrio/server-queues';
import type { Job } from 'bullmq';
import { SiteCachePurgeService } from './site-cache-purge.service';

/** File `sites` : purge du cache de rendu (Redis puis CDN) après un changement visible. */
@Processor(QUEUES.sites)
export class SitesProcessor extends WorkerHost {
  private readonly logger = new Logger(SitesProcessor.name);

  constructor(private readonly purge: SiteCachePurgeService) {
    super();
  }

  async process(job: Job<PurgeSiteCacheJob>): Promise<void> {
    switch (job.name) {
      case SITE_JOBS.purgeCache:
        return this.purge.purge(job.data);
      default:
        this.logger.warn(`Job inconnu ignoré : ${job.name}`);
    }
  }
}
