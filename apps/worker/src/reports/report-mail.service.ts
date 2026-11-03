import { Inject, Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PrismaService } from '@weboria/server-prisma';
import type { MonthlyReportMailJob } from '@weboria/server-queues';
import type { ReportMetrics } from '@weboria/shared-types';
import type Redis from 'ioredis';
import type { WorkerEnv } from '../config/env';
import { MailerService } from '../notifications/mailer.service';
import { WORKER_REDIS } from '../sites/site-cache-purge.service';
import { monthLabel } from './report-data';
import { monthlyReportMail } from './report-emails';

/** Marqueurs « déjà envoyé » (40 jours, par destinataire) : un job rejoué n'envoie pas deux fois. */
const SENT_TTL_SECONDS = 40 * 24 * 60 * 60;

/** E-mail du rapport mensuel aux propriétaires du site, puis `sentAt` sur le rapport. */
@Injectable()
export class ReportMailService {
  private readonly logger = new Logger(ReportMailService.name);
  private readonly appUrl: string;

  constructor(
    private readonly prisma: PrismaService,
    private readonly mailer: MailerService,
    @Inject(WORKER_REDIS) private readonly redis: Redis,
    config: ConfigService<WorkerEnv, true>,
  ) {
    this.appUrl = config.get('APP_URL', { infer: true });
  }

  async send({ siteId, reportId }: MonthlyReportMailJob): Promise<void> {
    const report = await this.prisma.monthlyReport.findFirst({
      where: { id: reportId, siteId },
      select: {
        month: true,
        headline: true,
        highlights: true,
        metrics: true,
        sentAt: true,
        advices: {
          // Les conseils encore à faire, impact fort d'abord (UUID v7 : puis ordre de création).
          where: { status: 'TODO' },
          orderBy: [{ impact: 'desc' }, { id: 'asc' }],
          take: 3,
          select: { title: true, body: true },
        },
        site: {
          select: {
            notificationSettings: { select: { monthlyReport: true } },
            members: {
              // Adresses confirmées seulement (le rapport détaille les demandes reçues).
              where: { role: 'OWNER', user: { emailVerifiedAt: { not: null } } },
              select: { user: { select: { email: true, firstName: true } } },
            },
          },
        },
      },
    });
    if (!report || report.sentAt || report.site.notificationSettings?.monthlyReport === false) {
      return;
    }
    const month = report.month.toISOString().slice(0, 10);
    const [year, monthIndex] = month.split('-').map(Number) as [number, number];
    const previous = new Date(Date.UTC(year, monthIndex - 2, 1)).toISOString().slice(0, 10);
    const next = new Date(Date.UTC(year, monthIndex, 1)).toISOString().slice(0, 10);
    // Aucun destinataire confirmé : le rapport n'est pas marqué envoyé (il reste consultable).
    if (!report.site.members.length) return;
    for (const { user } of report.site.members) {
      const sent = `notif:monthly-report:${reportId}:${user.email}`;
      if (await this.redis.exists(sent)) continue;
      await this.mailer.send(
        monthlyReportMail({
          to: user.email,
          appUrl: this.appUrl,
          firstName: user.firstName,
          monthLabel: monthLabel(month),
          previousMonthName: monthLabel(previous).split(' ')[0] ?? '',
          nextMonthName: monthLabel(next).split(' ')[0] ?? '',
          report: {
            headline: report.headline,
            highlights: report.highlights,
            metrics: report.metrics as Partial<ReportMetrics>,
            advices: report.advices,
          },
        }),
      );
      await this.redis.set(sent, '1', 'EX', SENT_TTL_SECONDS);
    }
    await this.prisma.monthlyReport.updateMany({
      where: { id: reportId, siteId },
      data: { sentAt: new Date() },
    });
    this.logger.log(`Rapport ${reportId} envoyé (site ${siteId}).`);
  }
}
