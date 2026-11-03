import { InjectQueue, Processor, WorkerHost } from '@nestjs/bullmq';
import { Logger, type OnApplicationBootstrap } from '@nestjs/common';
import {
  type DeleteSiteJob,
  type ExportDataJob,
  PRIVACY_JOBS,
  privacyJobId,
  QUEUES,
} from '@weboria/server-queues';
import type { Job, Queue } from 'bullmq';
import { DataExportService } from './data-export.service';
import { PrivacyMaintenanceService } from './privacy-maintenance.service';
import { SiteDeletionService } from './site-deletion.service';

type PrivacyJob = ExportDataJob | DeleteSiteJob | undefined;

/**
 * File `privacy` (RGPD) : exports et suppressions demandés par l'API, et tâche de nuit à
 * 3 h 30 (Paris) qui purge les données arrivées au bout de leur conservation et reprend les
 * suppressions restées en plan.
 */
@Processor(QUEUES.privacy)
export class PrivacyProcessor extends WorkerHost implements OnApplicationBootstrap {
  private readonly logger = new Logger(PrivacyProcessor.name);

  constructor(
    private readonly exports: DataExportService,
    private readonly deletion: SiteDeletionService,
    private readonly maintenance: PrivacyMaintenanceService,
    @InjectQueue(QUEUES.privacy) private readonly queue: Queue<PrivacyJob>,
  ) {
    super();
  }

  async onApplicationBootstrap(): Promise<void> {
    await this.queue.upsertJobScheduler(
      PRIVACY_JOBS.maintenance,
      { pattern: '30 3 * * *', tz: 'Europe/Paris' },
      {
        name: PRIVACY_JOBS.maintenance,
        opts: { attempts: 3, removeOnComplete: true, removeOnFail: { age: 7 * 86_400 } },
      },
    );
  }

  async process(job: Job<PrivacyJob>): Promise<void> {
    switch (job.name) {
      case PRIVACY_JOBS.exportData: {
        const finalAttempt = job.attemptsMade + 1 >= (job.opts.attempts ?? 1);
        return this.exports.run(job.data as ExportDataJob, finalAttempt);
      }
      case PRIVACY_JOBS.deleteSite:
        return this.deletion.delete(job.data as DeleteSiteJob);
      case PRIVACY_JOBS.maintenance: {
        const { pendingDeletions } = await this.maintenance.run();
        // Un job encore présent (en attente ou en échec gardé) n'est pas recréé : on le relance.
        for (const siteId of pendingDeletions) {
          const existing = await this.queue.getJob(privacyJobId.deleteSite(siteId));
          if (existing && (await existing.isFailed())) await existing.retry();
          else if (!existing) {
            await this.queue.add(
              PRIVACY_JOBS.deleteSite,
              { siteId },
              { jobId: privacyJobId.deleteSite(siteId) },
            );
          }
        }
        return;
      }
      default:
        this.logger.warn(`Job inconnu ignoré : ${job.name}`);
    }
  }
}
