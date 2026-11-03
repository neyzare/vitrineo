import { InjectQueue, Processor, WorkerHost } from '@nestjs/bullmq';
import { Logger, type OnApplicationBootstrap } from '@nestjs/common';
import {
  type DetectAdviceJob,
  type DraftReviewReplyJob,
  type GenerateReportJob,
  QUEUES,
  REPORT_JOBS,
  reportJobId,
} from '@weboria/server-queues';
import { parisDay } from '@weboria/shared-types';
import type { Job, Queue } from 'bullmq';
import { AdviceDetectionService } from './advice-detection.service';
import { MonthlyReportService } from './monthly-report.service';
import { previousMonth } from './report-data';
import { ReviewReplyService } from './review-reply.service';

type ReportsJob = GenerateReportJob | DetectAdviceJob | DraftReviewReplyJob | undefined;

/**
 * File `reports` : le 1er du mois à 6 h (Paris), un rapport par site éligible ; le lundi à
 * 7 h, la détection ponctuelle ; à la demande, les brouillons de réponse aux avis.
 */
@Processor(QUEUES.reports)
export class ReportsProcessor extends WorkerHost implements OnApplicationBootstrap {
  private readonly logger = new Logger(ReportsProcessor.name);

  constructor(
    private readonly reports: MonthlyReportService,
    private readonly detection: AdviceDetectionService,
    private readonly reviews: ReviewReplyService,
    @InjectQueue(QUEUES.reports) private readonly queue: Queue<ReportsJob>,
  ) {
    super();
  }

  async onApplicationBootstrap(): Promise<void> {
    const opts = { attempts: 1, removeOnComplete: true, removeOnFail: { age: 7 * 86_400 } };
    await this.queue.upsertJobScheduler(
      REPORT_JOBS.scheduleMonthly,
      { pattern: '0 6 1 * *', tz: 'Europe/Paris' },
      { name: REPORT_JOBS.scheduleMonthly, opts },
    );
    await this.queue.upsertJobScheduler(
      REPORT_JOBS.scheduleDetection,
      { pattern: '0 7 * * 1', tz: 'Europe/Paris' },
      { name: REPORT_JOBS.scheduleDetection, opts },
    );
  }

  async process(job: Job<ReportsJob>): Promise<void> {
    switch (job.name) {
      case REPORT_JOBS.scheduleMonthly: {
        const month = previousMonth();
        const siteIds = await this.reports.eligibleSiteIds();
        await this.queue.addBulk(
          siteIds.map((siteId) => ({
            name: REPORT_JOBS.generate,
            data: { siteId, month },
            // 2 tentatives de 3 appels au plus : 6 appels payants par rapport au pire.
            opts: { jobId: reportJobId.generate(siteId, month), attempts: 2 },
          })),
        );
        this.logger.log(`Rapports de ${month} planifiés pour ${siteIds.length} site(s).`);
        return;
      }
      case REPORT_JOBS.generate: {
        const finalAttempt = job.attemptsMade + 1 >= (job.opts.attempts ?? 1);
        return this.reports.generate(job.data as GenerateReportJob, finalAttempt);
      }
      case REPORT_JOBS.scheduleDetection: {
        const week = parisDay(new Date());
        const siteIds = await this.reports.eligibleSiteIds();
        await this.queue.addBulk(
          siteIds.map((siteId) => ({
            name: REPORT_JOBS.detect,
            data: { siteId },
            opts: { jobId: reportJobId.detect(siteId, week) },
          })),
        );
        return;
      }
      case REPORT_JOBS.detect:
        await this.detection.detect(job.data as DetectAdviceJob);
        return;
      case REPORT_JOBS.draftReviewReply:
        return this.reviews.draft(job.data as DraftReviewReplyJob);
      default:
        this.logger.warn(`Job inconnu ignoré : ${job.name}`);
    }
  }
}
