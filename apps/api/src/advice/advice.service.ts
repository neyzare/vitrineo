import { InjectQueue } from '@nestjs/bullmq';
import {
  HttpException,
  HttpStatus,
  Inject,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { PrismaService } from '@weboria/server-prisma';
import { type DraftReviewReplyJob, QUEUES, REPORT_JOBS, reportJobId } from '@weboria/server-queues';
import {
  ADVICE_STATUSES,
  type AdviceItem,
  type AdviceListResponse,
  type AdviceStatus,
  parseAdviceAction,
  type ReportDetail,
  type ReportMetrics,
  type ReportsResponse,
  type ReportSummary,
  type ReviewItem,
  type ReviewsResponse,
} from '@weboria/shared-types';
import type { Queue } from 'bullmq';
import type Redis from 'ioredis';
import { REDIS } from '../common/redis.module';

const ADVICE_SELECT = {
  id: true,
  title: true,
  body: true,
  expectedEffect: true,
  impact: true,
  status: true,
  action: true,
  reportId: true,
  createdAt: true,
  resolvedAt: true,
} as const;

type AdviceRow = {
  id: string;
  title: string;
  body: string;
  expectedEffect: string;
  impact: AdviceItem['impact'];
  status: AdviceStatus;
  action: unknown;
  reportId: string | null;
  createdAt: Date;
  resolvedAt: Date | null;
};

/** Ordre d'affichage : à faire d'abord, impact fort d'abord, plus récents d'abord. */
const IMPACT_ORDER = { HIGH: 0, MEDIUM: 1, LOW: 2 } as const;
/** Brouillons de réponse par site et par jour (chaque brouillon est un appel payant). */
const DRAFTS_PER_DAY = 20;

function toItem(row: AdviceRow): AdviceItem {
  return {
    ...row,
    action: parseAdviceAction(row.action),
    createdAt: row.createdAt.toISOString(),
    resolvedAt: row.resolvedAt?.toISOString() ?? null,
  };
}

/**
 * Conseils IA, rapports mensuels et avis Google d'un site (écran Conseils IA). Lecture et
 * statut des conseils ici ; la rédaction (rapports, brouillons) est faite par le worker.
 */
@Injectable()
export class AdviceService {
  private readonly logger = new Logger(AdviceService.name);

  constructor(
    private readonly prisma: PrismaService,
    @InjectQueue(QUEUES.reports) private readonly queue: Queue<DraftReviewReplyJob>,
    @Inject(REDIS) private readonly redis: Redis,
  ) {}

  async list(siteId: string): Promise<AdviceListResponse> {
    const [rows, grouped] = await Promise.all([
      // Tous les conseils à faire, et les 100 derniers traités.
      Promise.all([
        this.prisma.advice.findMany({
          where: { siteId, status: 'TODO' },
          orderBy: { createdAt: 'desc' },
          select: ADVICE_SELECT,
        }),
        this.prisma.advice.findMany({
          where: { siteId, status: { not: 'TODO' } },
          orderBy: { createdAt: 'desc' },
          take: 100,
          select: ADVICE_SELECT,
        }),
      ]).then(([todo, done]) => [...todo, ...done]),
      this.prisma.advice.groupBy({ by: ['status'], where: { siteId }, _count: true }),
    ]);
    const counts = Object.fromEntries(ADVICE_STATUSES.map((status) => [status, 0])) as Record<
      AdviceStatus,
      number
    >;
    for (const group of grouped) counts[group.status] = group._count;
    // À faire d'abord, puis impact fort, puis plus récents (tri stable sur `createdAt desc`).
    const advices = rows
      .map(toItem)
      .sort(
        (a, b) =>
          Number(b.status === 'TODO') - Number(a.status === 'TODO') ||
          IMPACT_ORDER[a.impact] - IMPACT_ORDER[b.impact],
      );
    return { advices, counts };
  }

  /** Appliqué, ignoré, ou de nouveau à faire (annulation). */
  async update(siteId: string, adviceId: string, status: AdviceStatus): Promise<AdviceItem> {
    const { count } = await this.prisma.advice.updateMany({
      where: { id: adviceId, siteId },
      data: { status, resolvedAt: status === 'TODO' ? null : new Date() },
    });
    if (!count) throw new NotFoundException('Ce conseil est introuvable.');
    const row = await this.prisma.advice.findFirstOrThrow({
      where: { id: adviceId, siteId },
      select: ADVICE_SELECT,
    });
    return toItem(row);
  }

  async reports(siteId: string): Promise<ReportsResponse> {
    const rows = await this.prisma.monthlyReport.findMany({
      where: { siteId },
      orderBy: { month: 'desc' },
      take: 24,
      select: {
        id: true,
        month: true,
        headline: true,
        summary: true,
        metrics: true,
        sentAt: true,
        _count: { select: { advices: true } },
      },
    });
    return { reports: rows.map((row) => this.summary(row)) };
  }

  async report(siteId: string, reportId: string): Promise<ReportDetail> {
    const row = await this.prisma.monthlyReport.findFirst({
      where: { id: reportId, siteId },
      select: {
        id: true,
        month: true,
        headline: true,
        summary: true,
        highlights: true,
        metrics: true,
        sentAt: true,
        _count: { select: { advices: true } },
        advices: { orderBy: [{ impact: 'desc' }, { id: 'asc' }], select: ADVICE_SELECT },
      },
    });
    if (!row) throw new NotFoundException('Ce rapport est introuvable.');
    return {
      ...this.summary(row),
      highlights: row.highlights,
      metrics: this.metrics(row.metrics),
      // À faire d'abord (tri stable : impact fort d'abord dans chaque groupe).
      advices: row.advices
        .map(toItem)
        .sort((a, b) => Number(b.status === 'TODO') - Number(a.status === 'TODO')),
    };
  }

  /** Avis Google sans réponse, les plus récents d'abord. */
  async reviews(siteId: string): Promise<ReviewsResponse> {
    const rows = await this.prisma.review.findMany({
      where: { siteId, reply: null },
      orderBy: { publishedAt: 'desc' },
      take: 50,
      select: {
        id: true,
        authorName: true,
        rating: true,
        comment: true,
        publishedAt: true,
        reply: true,
        replyDraft: true,
        replyDraftedAt: true,
      },
    });
    return {
      reviews: rows.map((row): ReviewItem => ({
        ...row,
        publishedAt: row.publishedAt.toISOString(),
        replyDraftedAt: row.replyDraftedAt?.toISOString() ?? null,
      })),
    };
  }

  /**
   * Brouillon de réponse rédigé par l'IA (worker) : une demande par avis et par minute au
   * plus (429 pendant une rédaction), et un plafond quotidien par site.
   */
  async draftReviewReply(siteId: string, reviewId: string): Promise<void> {
    const review = await this.prisma.review.findFirst({
      where: { id: reviewId, siteId, reply: null },
      select: { id: true },
    });
    if (!review) throw new NotFoundException('Cet avis est introuvable ou a déjà une réponse.');
    const jobId = reportJobId.draftReviewReply(reviewId);
    if (await this.queue.getJob(jobId)) {
      throw new HttpException(
        'Une réponse est déjà en cours de rédaction. Patientez une minute.',
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }
    // Coût borné : DRAFTS_PER_DAY brouillons par site et par jour.
    const key = `review-drafts:${siteId}:${new Date().toISOString().slice(0, 10)}`;
    const [[, count]] = (await this.redis.multi().incr(key).expire(key, 86_400, 'NX').exec()) as [
      [Error | null, number],
      [Error | null, number],
    ];
    if (count > DRAFTS_PER_DAY) {
      throw new HttpException(
        `${DRAFTS_PER_DAY} propositions par jour au plus. Revenez demain, ou rédigez la réponse vous-même.`,
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }
    await this.queue.add(REPORT_JOBS.draftReviewReply, { siteId, reviewId }, { jobId });
    this.logger.log(`Brouillon demandé pour l'avis ${reviewId} (site ${siteId}).`);
  }

  private summary(row: {
    id: string;
    month: Date;
    headline: string;
    summary: string;
    metrics: unknown;
    sentAt: Date | null;
    _count: { advices: number };
  }): ReportSummary {
    const leads = this.metrics(row.metrics).leads;
    return {
      id: row.id,
      month: row.month.toISOString().slice(0, 10),
      headline: row.headline,
      summary: row.summary,
      leads: typeof leads === 'number' ? leads : null,
      adviceCount: row._count.advices,
      sentAt: row.sentAt?.toISOString() ?? null,
    };
  }

  /** Chiffres figés du rapport (les rapports anciens n'ont pas tous les champs). */
  private metrics(value: unknown): Partial<ReportMetrics> {
    return value && typeof value === 'object' ? (value as Partial<ReportMetrics>) : {};
  }
}
