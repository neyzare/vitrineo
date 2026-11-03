import { InjectQueue, Processor, WorkerHost } from '@nestjs/bullmq';
import { Logger, type OnApplicationBootstrap } from '@nestjs/common';
import { BILLING_JOBS, type ProcessStripeEventJob, QUEUES } from '@weboria/server-queues';
import type { Job, Queue } from 'bullmq';
import { StripeSyncService } from './stripe-sync.service';

/**
 * File `billing` : événements Stripe (un par job, 5 tentatives), et balayage toutes les
 * 5 minutes (événements jamais traités, impayés trop anciens, purge du journal).
 */
@Processor(QUEUES.billing)
export class BillingProcessor extends WorkerHost implements OnApplicationBootstrap {
  private readonly logger = new Logger(BillingProcessor.name);

  constructor(
    private readonly sync: StripeSyncService,
    @InjectQueue(QUEUES.billing) private readonly queue: Queue<ProcessStripeEventJob | undefined>,
  ) {
    super();
  }

  async onApplicationBootstrap(): Promise<void> {
    await this.queue.upsertJobScheduler(
      BILLING_JOBS.sweep,
      { every: 5 * 60_000 },
      {
        name: BILLING_JOBS.sweep,
        opts: { attempts: 1, removeOnComplete: true, removeOnFail: { age: 24 * 60 * 60 } },
      },
    );
  }

  async process(job: Job<ProcessStripeEventJob | undefined>): Promise<void> {
    switch (job.name) {
      case BILLING_JOBS.processEvent:
        if (job.data) await this.sync.processEvent(job.data);
        return;
      case BILLING_JOBS.sweep:
        return this.sync.sweep();
      default:
        this.logger.warn(`Job inconnu ignoré : ${job.name}`);
    }
  }
}
