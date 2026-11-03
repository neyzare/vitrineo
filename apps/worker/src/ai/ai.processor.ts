import { OnWorkerEvent, Processor, WorkerHost } from '@nestjs/bullmq';
import { Logger } from '@nestjs/common';
import {
  AI_JOBS,
  type GenerateCityPagesJob,
  type GenerateCopyJob,
  QUEUES,
} from '@weboria/server-queues';
import type { Job } from 'bullmq';
import { AiCopyService } from './ai-copy.service';
import { CityPagesService } from './city-pages.service';

/** File `ai` : rédaction des textes à l'onboarding et des pages par ville. Deux à la fois (appels longs, payants). */
@Processor(QUEUES.ai, { concurrency: 2 })
export class AiProcessor extends WorkerHost {
  private readonly logger = new Logger(AiProcessor.name);

  constructor(
    private readonly copy: AiCopyService,
    private readonly cityPages: CityPagesService,
  ) {
    super();
  }

  async process(job: Job<GenerateCopyJob | GenerateCityPagesJob>): Promise<void> {
    switch (job.name) {
      case AI_JOBS.generateCopy:
        return this.copy.generate(job.data);
      case AI_JOBS.generateCityPages:
        return this.cityPages.generate(job.data);
      default:
        this.logger.warn(`Job inconnu ignoré : ${job.name}`);
    }
  }

  /** Tentatives épuisées (modèle indisponible) : l'onboarding passe aux textes par défaut. */
  @OnWorkerEvent('failed')
  async onFailed(
    job: Job<GenerateCopyJob | GenerateCityPagesJob> | undefined,
    error: Error,
  ): Promise<void> {
    if (!job || job.attemptsMade < (job.opts.attempts ?? 1)) return;
    const message = `Modèle indisponible : ${error.message}`.slice(0, 1_000);
    if (job.name === AI_JOBS.generateCopy) {
      await this.copy.markFailed(job.data.siteId, job.data.generationId, message);
    } else if (job.name === AI_JOBS.generateCityPages) {
      await this.cityPages.markFailed(job.data.siteId, job.data.generationId, message);
    }
  }
}
