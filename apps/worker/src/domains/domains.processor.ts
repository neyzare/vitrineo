import { InjectQueue, Processor, WorkerHost } from '@nestjs/bullmq';
import { Logger, type OnApplicationBootstrap } from '@nestjs/common';
import { DOMAIN_JOBS, type DomainJob, QUEUES } from '@weboria/server-queues';
import type { Job, Queue } from 'bullmq';
import { DomainSyncService } from './domain-sync.service';

/**
 * File `domains` : commande du domaine inclus, vérification des DNS, et balayage toutes les
 * 15 minutes (vérifications en attente, commandes à reprendre, renouvellement).
 */
@Processor(QUEUES.domains)
export class DomainsProcessor extends WorkerHost implements OnApplicationBootstrap {
  private readonly logger = new Logger(DomainsProcessor.name);

  constructor(
    private readonly sync: DomainSyncService,
    @InjectQueue(QUEUES.domains) private readonly queue: Queue<DomainJob | undefined>,
  ) {
    super();
  }

  async onApplicationBootstrap(): Promise<void> {
    await this.queue.upsertJobScheduler(
      DOMAIN_JOBS.sweep,
      { every: 15 * 60_000 },
      {
        name: DOMAIN_JOBS.sweep,
        opts: { attempts: 1, removeOnComplete: true, removeOnFail: { age: 24 * 60 * 60 } },
      },
    );
  }

  async process(job: Job<DomainJob | undefined>): Promise<void> {
    switch (job.name) {
      case DOMAIN_JOBS.register:
        if (job.data) await this.sync.register(job.data);
        return;
      case DOMAIN_JOBS.check:
        if (job.data) await this.sync.check(job.data);
        return;
      case DOMAIN_JOBS.sweep:
        return this.sync.sweep();
      default:
        this.logger.warn(`Job inconnu ignoré : ${job.name}`);
    }
  }
}
