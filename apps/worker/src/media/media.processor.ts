import { OnWorkerEvent, Processor, WorkerHost } from '@nestjs/bullmq';
import { Logger } from '@nestjs/common';
import { MEDIA_JOBS, type ProcessMediaJob, QUEUES } from '@weboria/server-queues';
import type { Job } from 'bullmq';
import { MediaProcessingService } from './media-processing.service';

/** File `media` : redimensionnement des photos. Deux à la fois (sharp occupe le processeur). */
@Processor(QUEUES.media, { concurrency: 2 })
export class MediaProcessor extends WorkerHost {
  private readonly logger = new Logger(MediaProcessor.name);

  constructor(private readonly media: MediaProcessingService) {
    super();
  }

  async process(job: Job<ProcessMediaJob>): Promise<void> {
    switch (job.name) {
      case MEDIA_JOBS.process:
        return this.media.process(job.data);
      default:
        this.logger.warn(`Job inconnu ignoré : ${job.name}`);
    }
  }

  /** Tentatives épuisées (stockage indisponible) : la photo passe en échec, l'éditeur le dit. */
  @OnWorkerEvent('failed')
  async onFailed(job: Job<ProcessMediaJob> | undefined): Promise<void> {
    if (!job || job.name !== MEDIA_JOBS.process) return;
    if (job.attemptsMade < (job.opts.attempts ?? 1)) return;
    await this.media.markFailed(job.data.siteId, job.data.mediaId);
  }
}
