import { InjectQueue, Processor, WorkerHost } from '@nestjs/bullmq';
import { Logger, type OnApplicationBootstrap } from '@nestjs/common';
import { ANALYTICS_JOBS, QUEUES } from '@weboria/server-queues';
import type { Job, Queue } from 'bullmq';
import { DailyStatsService } from './daily-stats.service';
import { EventWriterService } from './event-writer.service';
import { PartitionsService } from './partitions.service';

const TIME_ZONE = 'Europe/Paris';
/** Pas d'historique des passages réussis ; les échecs sont gardés une journée. */
const SCHEDULED = { removeOnComplete: true, removeOnFail: { age: 24 * 60 * 60 } } as const;

/**
 * File `analytics` : vidage de la file Redis des événements, agrégation horaire, consolidation
 * de nuit. Planifiés par des job schedulers BullMQ (une seule planification dans Redis, quel
 * que soit le nombre de workers) et traités un par un (concurrence 1).
 */
@Processor(QUEUES.analytics, { concurrency: 1 })
export class AnalyticsProcessor extends WorkerHost implements OnApplicationBootstrap {
  private readonly logger = new Logger(AnalyticsProcessor.name);

  constructor(
    @InjectQueue(QUEUES.analytics) private readonly queue: Queue,
    private readonly writer: EventWriterService,
    private readonly stats: DailyStatsService,
    private readonly partitions: PartitionsService,
  ) {
    super();
  }

  async onApplicationBootstrap(): Promise<void> {
    // Au démarrage : partitions à venir (une écriture hors partition échouerait).
    await this.partitions.ensure();
    await Promise.all([
      this.queue.upsertJobScheduler(
        ANALYTICS_JOBS.drain,
        { every: 5_000 },
        { name: ANALYTICS_JOBS.drain, opts: { ...SCHEDULED, attempts: 1 } },
      ),
      this.queue.upsertJobScheduler(
        ANALYTICS_JOBS.aggregate,
        { pattern: '5 * * * *', tz: TIME_ZONE },
        { name: ANALYTICS_JOBS.aggregate, opts: { ...SCHEDULED, attempts: 3 } },
      ),
      this.queue.upsertJobScheduler(
        ANALYTICS_JOBS.consolidate,
        { pattern: '15 3 * * *', tz: TIME_ZONE },
        { name: ANALYTICS_JOBS.consolidate, opts: { ...SCHEDULED, attempts: 3 } },
      ),
    ]);
    // Rattrapage après un arrêt du worker : la veille et le jour même, une fois.
    await this.queue.add(
      ANALYTICS_JOBS.aggregate,
      { catchUp: true },
      { ...SCHEDULED, attempts: 3, deduplication: { id: 'aggregate-catch-up', ttl: 60_000 } },
    );
  }

  async process(job: Job<{ catchUp?: boolean }>): Promise<void> {
    switch (job.name) {
      case ANALYTICS_JOBS.drain:
        await this.writer.drain();
        return;
      case ANALYTICS_JOBS.aggregate:
        // Écrit d'abord ce qui attend encore dans Redis.
        await this.writer.drain();
        await this.stats.aggregateRecent(new Date(), job.data?.catchUp === true);
        return;
      case ANALYTICS_JOBS.consolidate:
        await this.writer.drain();
        await this.stats.consolidate();
        await this.partitions.ensure();
        await this.partitions.dropExpired();
        return;
      default:
        this.logger.warn(`Job inconnu ignoré : ${job.name}`);
    }
  }
}
