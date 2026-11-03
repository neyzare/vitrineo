import { DeleteObjectCommand } from '@aws-sdk/client-s3';
import { Inject, Injectable, Logger } from '@nestjs/common';
import { PrismaService } from '@weboria/server-prisma';
import { DATA_EXPORT_STALE_MS } from '@weboria/server-queues';
import { STORAGE_KEYS } from '@weboria/server-storage';
import { WORKER_STORAGE, type WorkerStorage } from '../media/media-processing.service';

/** Sites traités par lot pour la purge des prospects. */
const SITE_BATCH = 500;
/** Suppressions de site restées en plan depuis plus longtemps que ce délai : reprises. */
const DELETION_GRACE_MS = 60 * 60_000;

export interface MaintenanceReport {
  leadsDeleted: number;
  exportsExpired: number;
  invitationsDeleted: number;
  /** Sites dont la suppression est à remettre en file. */
  pendingDeletions: string[];
}

/**
 * Tâche de nuit RGPD. Idempotente : sans danger si deux workers la lancent en même temps.
 */
@Injectable()
export class PrivacyMaintenanceService {
  private readonly logger = new Logger(PrivacyMaintenanceService.name);

  constructor(
    private readonly prisma: PrismaService,
    @Inject(WORKER_STORAGE) private readonly storage: WorkerStorage | null,
  ) {}

  async run(now = new Date()): Promise<MaintenanceReport> {
    const leadsDeleted = await this.purgeLeads(now);
    const exportsExpired = await this.expireExports(now);
    const { count: invitationsDeleted } = await this.prisma.siteInvitation.deleteMany({
      where: { OR: [{ expiresAt: { lt: now } }, { acceptedAt: { not: null } }] },
    });
    const pending = await this.prisma.site.findMany({
      where: {
        status: 'CLOSED',
        deletionRequestedAt: { lt: new Date(now.getTime() - DELETION_GRACE_MS) },
      },
      select: { id: true },
    });
    const report = {
      leadsDeleted,
      exportsExpired,
      invitationsDeleted,
      pendingDeletions: pending.map((site) => site.id),
    };
    this.logger.log(
      `RGPD : ${leadsDeleted} prospect(s), ${exportsExpired} export(s), ` +
        `${invitationsDeleted} invitation(s) effacés ; ${pending.length} suppression(s) reprise(s)`,
    );
    return report;
  }

  /**
   * Prospects sans activité depuis la durée de conservation de leur site (historique en
   * cascade). Un site à la fois : la date limite dépend de son réglage. Sites fermés compris :
   * une suppression bloquée ne prolonge pas la conservation.
   */
  async purgeLeads(now = new Date()): Promise<number> {
    let deleted = 0;
    let cursor: string | undefined;
    for (;;) {
      const sites = await this.prisma.site.findMany({
        orderBy: { id: 'asc' },
        take: SITE_BATCH,
        ...(cursor ? { skip: 1, cursor: { id: cursor } } : {}),
        select: { id: true, leadRetentionMonths: true },
      });
      for (const site of sites) {
        const { count } = await this.prisma.lead.deleteMany({
          where: {
            siteId: site.id,
            lastActivityAt: { lt: retentionCutoff(now, site.leadRetentionMonths) },
          },
        });
        deleted += count;
      }
      if (sites.length < SITE_BATCH) return deleted;
      cursor = sites[sites.length - 1]?.id;
    }
  }

  /** Archives arrivées à expiration : fichier effacé, export marqué expiré. */
  async expireExports(now = new Date()): Promise<number> {
    await this.prisma.dataExport.updateMany({
      where: {
        status: 'PENDING',
        createdAt: { lt: new Date(now.getTime() - DATA_EXPORT_STALE_MS) },
      },
      data: { status: 'FAILED', finishedAt: now, error: 'Abandonné : job introuvable.' },
    });
    const expired = await this.prisma.dataExport.findMany({
      where: { status: 'READY', expiresAt: { lt: now } },
      select: { id: true, siteId: true },
    });
    for (const row of expired) {
      if (this.storage) {
        await this.storage.s3.send(
          new DeleteObjectCommand({
            Bucket: this.storage.config.bucket,
            Key: STORAGE_KEYS.dataExport(row.siteId, row.id),
          }),
        );
      }
      await this.prisma.dataExport.updateMany({
        where: { id: row.id, siteId: row.siteId, status: 'READY' },
        data: { status: 'EXPIRED' },
      });
    }
    return expired.length;
  }
}

/** Même jour, `months` mois plus tôt (fin de mois ramenée au dernier jour du mois visé). */
export function retentionCutoff(now: Date, months: number): Date {
  const cutoff = new Date(now);
  const day = cutoff.getUTCDate();
  cutoff.setUTCDate(1);
  cutoff.setUTCMonth(cutoff.getUTCMonth() - months);
  const lastDay = new Date(
    Date.UTC(cutoff.getUTCFullYear(), cutoff.getUTCMonth() + 1, 0),
  ).getUTCDate();
  cutoff.setUTCDate(Math.min(day, lastDay));
  return cutoff;
}
