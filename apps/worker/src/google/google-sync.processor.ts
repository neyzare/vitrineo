import { InjectQueue, OnWorkerEvent, Processor, WorkerHost } from '@nestjs/bullmq';
import { Logger, type OnApplicationBootstrap } from '@nestjs/common';
import {
  GOOGLE_SYNC_JOBS,
  QUEUES,
  type SearchConsoleSyncJob,
  searchConsoleSyncOptions,
} from '@weboria/server-queues';
import { parisDay } from '@weboria/shared-types';
import type { Job, Queue } from 'bullmq';
import { SearchConsoleSyncService } from './search-console-sync.service';

/**
 * File `google-sync` : chaque matin, un job par site connecté à Search Console (dédoublonné par
 * site et par jour : une seule synchro quotidienne, quel que soit le nombre de workers).
 * Concurrence limitée pour ménager le quota de l'API Google.
 */
@Processor(QUEUES.googleSync, { concurrency: 2 })
export class GoogleSyncProcessor extends WorkerHost implements OnApplicationBootstrap {
  private readonly logger = new Logger(GoogleSyncProcessor.name);

  constructor(
    @InjectQueue(QUEUES.googleSync) private readonly queue: Queue<SearchConsoleSyncJob>,
    private readonly searchConsole: SearchConsoleSyncService,
  ) {
    super();
  }

  async onApplicationBootstrap(): Promise<void> {
    if (!this.searchConsole.enabled) {
      await this.queue.removeJobScheduler(GOOGLE_SYNC_JOBS.daily);
      return;
    }
    await this.queue.upsertJobScheduler(
      GOOGLE_SYNC_JOBS.daily,
      { pattern: '0 7 * * *', tz: 'Europe/Paris' },
      {
        name: GOOGLE_SYNC_JOBS.daily,
        opts: { removeOnComplete: true, removeOnFail: { age: 24 * 60 * 60 }, attempts: 3 },
      },
    );
  }

  async process(job: Job<SearchConsoleSyncJob>): Promise<void> {
    switch (job.name) {
      case GOOGLE_SYNC_JOBS.daily: {
        const day = parisDay(new Date());
        const siteIds = await this.searchConsole.connectedSiteIds();
        await this.queue.addBulk(
          siteIds.map((siteId) => ({
            name: GOOGLE_SYNC_JOBS.searchConsole,
            data: { siteId },
            opts: searchConsoleSyncOptions(siteId, day),
          })),
        );
        this.logger.log(`Synchro Search Console planifiée pour ${siteIds.length} site(s)`);
        return;
      }
      case GOOGLE_SYNC_JOBS.searchConsole:
        return this.searchConsole.sync(job.data);
      default:
        this.logger.warn(`Job inconnu ignoré : ${job.name}`);
    }
  }

  /** Dernière tentative d'une synchro échouée : signalée sur l'écran Visibilité. */
  @OnWorkerEvent('failed')
  async onFailed(job: Job<SearchConsoleSyncJob> | undefined, error: Error): Promise<void> {
    if (!job || job.name !== GOOGLE_SYNC_JOBS.searchConsole) return;
    this.logger.error(`Synchro Search Console du site ${job.data.siteId} : ${error.message}`);
    const finalAttempt = job.attemptsMade >= (job.opts.attempts ?? 1);
    if (finalAttempt && error.name !== 'UnrecoverableError') {
      try {
        await this.searchConsole.markSyncFailed(job.data.siteId);
      } catch (markError) {
        this.logger.error(`État de synchro non enregistré : ${String(markError)}`);
      }
    }
  }
}
