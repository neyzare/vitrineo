import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PrismaService } from '@weboria/server-prisma';
import type { WorkerEnv } from '../config/env';

/** Nom renvoyé par `expired_analytics_event_partitions` (déjà échappé par `format('%I')`). */
const PARTITION_NAME = /^analytics_partitions\."?AnalyticsEvent_\d{4}_\d{2}"?$/;

/**
 * Partitions mensuelles de AnalyticsEvent (voir docs/architecture/donnees.md) : création
 * d'avance et purge des mois expirés. Idempotent et sûr avec plusieurs workers.
 */
@Injectable()
export class PartitionsService {
  private readonly logger = new Logger(PartitionsService.name);
  private readonly keepMonths: number;

  constructor(
    private readonly prisma: PrismaService,
    config: ConfigService<WorkerEnv, true>,
  ) {
    this.keepMonths = config.get('ANALYTICS_RAW_RETENTION_MONTHS', { infer: true });
  }

  /** Partitions du mois précédent jusqu'à 3 mois à venir. */
  async ensure(): Promise<void> {
    await this.prisma.$executeRaw`SELECT analytics_partitions.ensure_analytics_event_partitions(3)`;
  }

  /**
   * Détache (CONCURRENTLY : l'ingestion n'est pas bloquée) puis supprime les partitions
   * expirées. Un détachement interrompu est terminé avec FINALIZE.
   */
  async dropExpired(): Promise<string[]> {
    const rows = await this.prisma.$queryRaw<{ name: string }[]>`
      SELECT analytics_partitions.expired_analytics_event_partitions(${this.keepMonths}::int) AS "name"
    `;
    const dropped: string[] = [];
    for (const { name } of rows) {
      if (!PARTITION_NAME.test(name)) continue;
      try {
        await this.detach(name);
        await this.prisma.$executeRawUnsafe(`DROP TABLE IF EXISTS ${name}`);
        dropped.push(name);
      } catch (error) {
        this.logger.error(`Purge de la partition ${name} : ${String(error)}`);
      }
    }
    if (dropped.length) this.logger.log(`Partitions supprimées : ${dropped.join(', ')}`);
    return dropped;
  }

  private async detach(name: string): Promise<void> {
    try {
      await this.prisma.$executeRawUnsafe(
        `ALTER TABLE "AnalyticsEvent" DETACH PARTITION ${name} CONCURRENTLY`,
      );
    } catch (error) {
      if (!/FINALIZE/i.test(String(error))) throw error;
      await this.prisma.$executeRawUnsafe(
        `ALTER TABLE "AnalyticsEvent" DETACH PARTITION ${name} FINALIZE`,
      );
    }
  }
}
