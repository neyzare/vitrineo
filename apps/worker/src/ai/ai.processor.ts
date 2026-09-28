import { OnWorkerEvent, Processor, WorkerHost } from '@nestjs/bullmq';
import { Logger } from '@nestjs/common';
import { AI_JOBS, type GenerateCopyJob, QUEUES } from '@vitrio/server-queues';
import type { Job } from 'bullmq';
import { AiCopyService } from './ai-copy.service';

/** File `ai` : rédaction des textes à l'onboarding. Deux à la fois (appels longs, payants). */
@Processor(QUEUES.ai, { concurrency: 2 })
export class AiProcessor extends WorkerHost {
  private readonly logger = new Logger(AiProcessor.name);

  constructor(private readonly copy: AiCopyService) {
    super();
  }

  async process(job: Job<GenerateCopyJob>): Promise<void> {
    switch (job.name) {
      case AI_JOBS.generateCopy:
        return this.copy.generate(job.data);
      default:
        this.logger.warn(`Job inconnu ignoré : ${job.name}`);
    }
  }

  /** Tentatives épuisées (modèle indisponible) : l'onboarding passe aux textes par défaut. */
  @OnWorkerEvent('failed')
  async onFailed(job: Job<GenerateCopyJob> | undefined, error: Error): Promise<void> {
    if (!job || job.name !== AI_JOBS.generateCopy) return;
    if (job.attemptsMade < (job.opts.attempts ?? 1)) return;
    await this.copy.markFailed(
      job.data.siteId,
      job.data.generationId,
      `Modèle indisponible : ${error.message}`.slice(0, 1_000),
    );
  }
}
