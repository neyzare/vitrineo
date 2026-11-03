import { Inject, Injectable, Logger } from '@nestjs/common';
import { type Prisma, PrismaService } from '@weboria/server-prisma';
import type { DetectAdviceJob } from '@weboria/server-queues';
import { sitePlan, slugify } from '@weboria/site-schema';
import {
  addDays,
  type AdviceAction,
  dateColumn,
  hasFeature,
  parisDay,
  parseAdviceAction,
} from '@weboria/shared-types';
import { safeQuery } from './report-privacy';
import { WORKER_BILLING_ENABLED } from './monthly-report.service';
import { shortQuery, uncoveredQuery } from './report-rules';
import { average, formatDelay } from './report-format';
import type { AdviceDraft } from './report-schema';

const DAY = 86_400_000;
/** Impressions minimales sur 14 jours pour une « recherche fréquente ». */
const FREQUENT_IMPRESSIONS = 15;
/** Avis sans réponse depuis plus de 48 h. */
const REVIEW_GRACE_MS = 2 * DAY;
/** Rappels : 3 demandes récentes au moins, délai 1,5 fois plus long et 2 h au moins. */
const MIN_RECENT_LEADS = 3;
const DELAY_RATIO = 1.5;
const MIN_DELAY_MINUTES = 120;

/**
 * Détection hebdomadaire (conseils hors rapport, `reportId` nul) : recherche fréquente
 * nouvelle sans contenu correspondant, avis Google sans réponse, délai de rappel qui se
 * dégrade. Règles déterministes, sans IA ; jamais deux fois le même conseil (clé), ni un
 * second conseil du même genre tant que le premier est à faire.
 */
@Injectable()
export class AdviceDetectionService {
  private readonly logger = new Logger(AdviceDetectionService.name);

  constructor(
    private readonly prisma: PrismaService,
    @Inject(WORKER_BILLING_ENABLED) private readonly billingEnabled: boolean,
  ) {}

  async detect({ siteId }: DetectAdviceJob, now = new Date()): Promise<number> {
    const site = await this.prisma.site.findUnique({
      where: { id: siteId },
      select: {
        status: true,
        onboarding: true,
        subscription: { select: { plan: true, status: true } },
        publishedContent: { select: { data: true } },
        notificationSettings: { select: { adHocAdvice: true } },
      },
    });
    if (
      !site ||
      site.status !== 'ACTIVE' ||
      site.notificationSettings?.adHocAdvice === false ||
      !hasFeature(sitePlan(site, this.billingEnabled), 'advice')
    ) {
      return 0;
    }
    const existing = await this.prisma.advice.findMany({
      where: { siteId },
      select: { key: true, status: true, action: true },
    });
    const keys = new Set(existing.flatMap((advice) => (advice.key ? [advice.key] : [])));
    const pendingTypes = new Set(
      existing
        .filter((advice) => advice.status === 'TODO')
        .map((advice) => parseAdviceAction(advice.action)?.type),
    );
    const siteText = JSON.stringify(site.publishedContent?.data ?? {});

    const candidates = (
      await Promise.all([
        // Une seule recherche à traiter à la fois.
        existing.some((advice) => advice.status === 'TODO' && advice.key?.startsWith('search-'))
          ? null
          : this.frequentSearch(siteId, siteText, now),
        pendingTypes.has('REPLY_REVIEWS') ? null : this.unansweredReviews(siteId, now),
        pendingTypes.has('ENABLE_SMS_REMINDER') ? null : this.slowerCallbacks(siteId, now),
      ])
    ).filter((advice): advice is AdviceDraft => advice !== null && !keys.has(advice.key));
    if (!candidates.length) return 0;

    const { count } = await this.prisma.advice.createMany({
      data: candidates.map((advice) => ({
        siteId,
        key: advice.key,
        title: advice.title,
        body: advice.body,
        expectedEffect: advice.expectedEffect,
        impact: advice.impact,
        action: (advice.action ?? undefined) as Prisma.InputJsonValue | undefined,
      })),
      skipDuplicates: true,
    });
    this.logger.log(`${count} conseil(s) ponctuel(s) pour le site ${siteId}.`);
    return count;
  }

  /** Recherche apparue ces 14 derniers jours (absente des 6 semaines d'avant), non traitée. */
  private async frequentSearch(
    siteId: string,
    siteText: string,
    now: Date,
  ): Promise<AdviceDraft | null> {
    // Colonnes `date` : jours de Paris à minuit UTC.
    const today = parisDay(now);
    const since = dateColumn(addDays(today, -14));
    const before = dateColumn(addDays(today, -56));
    const [recent, older] = await Promise.all([
      this.prisma.searchQueryStat.groupBy({
        by: ['query'],
        where: { siteId, date: { gte: since } },
        _sum: { impressions: true },
      }),
      this.prisma.searchQueryStat.groupBy({
        by: ['query'],
        where: { siteId, date: { gte: before, lt: since } },
        _sum: { impressions: true },
      }),
    ]);
    const known = new Set(older.map((row) => row.query));
    const found = recent
      .map((row) => ({ query: row.query, impressions: row._sum.impressions ?? 0 }))
      .filter(
        (row) =>
          row.impressions >= FREQUENT_IMPRESSIONS &&
          !known.has(row.query) &&
          safeQuery(row.query) &&
          slugify(row.query) !== '' &&
          uncoveredQuery(row.query, siteText),
      )
      .sort((a, b) => b.impressions - a.impressions)[0];
    if (!found) return null;
    return {
      key: `search-${slugify(found.query).slice(0, 50)}`,
      title: `Parlez de « ${shortQuery(found.query)} » sur votre site`,
      body: `Nouvelle recherche fréquente : votre site est apparu ${found.impressions} fois sur Google pour « ${found.query} » ces deux dernières semaines, sans section qui en parle.`,
      expectedEffect: 'Plus de visites depuis Google',
      impact: 'MEDIUM',
      action: { type: 'OPEN_SCREEN', screen: 'mon-site' } satisfies AdviceAction,
    };
  }

  private async unansweredReviews(siteId: string, now: Date): Promise<AdviceDraft | null> {
    const reviews = await this.prisma.review.findMany({
      where: {
        siteId,
        reply: null,
        publishedAt: { lt: new Date(now.getTime() - REVIEW_GRACE_MS) },
      },
      orderBy: { publishedAt: 'desc' },
      select: { id: true },
    });
    const [latest] = reviews;
    if (!latest) return null;
    const count = reviews.length;
    return {
      key: `reply-reviews-${latest.id}`,
      title:
        count > 1
          ? `Répondez à vos ${count} derniers avis Google`
          : 'Répondez à votre dernier avis Google',
      body: `${count > 1 ? `${count} avis n’ont` : 'Un avis n’a'} pas de réponse. Répondre montre que vous êtes réactif, et Google en tient compte dans le classement local.`,
      expectedEffect: 'Meilleure image sur Google Maps',
      impact: 'MEDIUM',
      action: { type: 'REPLY_REVIEWS' },
    };
  }

  /** Délai moyen avant premier rappel : 14 derniers jours contre les 6 semaines d'avant. */
  private async slowerCallbacks(siteId: string, now: Date): Promise<AdviceDraft | null> {
    const since = new Date(now.getTime() - 14 * DAY);
    const before = new Date(now.getTime() - 56 * DAY);
    const leads = await this.prisma.lead.findMany({
      where: { siteId, receivedAt: { gte: before }, firstContactAt: { not: null } },
      select: { receivedAt: true, firstContactAt: true },
    });
    const delay = (lead: { receivedAt: Date; firstContactAt: Date | null }) =>
      ((lead.firstContactAt?.getTime() ?? 0) - lead.receivedAt.getTime()) / 60_000;
    const recent = leads
      .filter((lead) => lead.receivedAt >= since)
      .map(delay)
      .filter((d) => d >= 0);
    const older = leads
      .filter((lead) => lead.receivedAt < since)
      .map(delay)
      .filter((d) => d >= 0);
    if (recent.length < MIN_RECENT_LEADS || !older.length) return null;
    const now14 = average(recent);
    const before42 = average(older);
    if (now14 < MIN_DELAY_MINUTES || now14 < before42 * DELAY_RATIO) return null;
    return {
      // Une clé par mois : un conseil ignoré ne revient pas la semaine suivante.
      key: `callback-delay-${parisDay(now).slice(0, 7)}`,
      title: 'Rappelez vos clients plus vite',
      body: `Ces deux dernières semaines, vos demandes ont attendu ${formatDelay(now14)} en moyenne avant rappel, contre ${formatDelay(before42)} avant. Un client rappelé vite signe plus souvent.`,
      expectedEffect: 'Moins de prospects perdus',
      impact: 'HIGH',
      action: { type: 'ENABLE_SMS_REMINDER' },
    };
  }
}
