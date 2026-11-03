import { Inject, Optional } from '@nestjs/common';
import { STRIPE, type StripeContext } from '../billing/stripe.module';
import { billingAlert } from '../billing/billing.service';
import { sitePlan } from '../billing/site-plan';
import { Injectable } from '@nestjs/common';
import { Prisma, PrismaService } from '@weboria/server-prisma';
import {
  addDays,
  type DailyPoint,
  DASHBOARD_PERIOD_DAYS,
  type DashboardPeriod,
  type DashboardResponse,
  dateColumn,
  dayOf,
  type KpiValue,
  parisDay,
  type SiteLayoutResponse,
  type SourceShare,
  startOfParisDay,
  type TopSearch,
  TRAFFIC_SOURCES,
  type TrafficSource,
} from '@weboria/shared-types';
import { percentShares } from '../common/stats/shares';

/** Nombre maximal de mini-barres par chiffre clé. */
const KPI_BUCKETS = 8;
/** Entonnoir calculé sur les 3 derniers mois, quelle que soit la période choisie. */
const FUNNEL_DAYS = 90;
const PENDING_LIMIT = 5;
const SEARCHES_LIMIT = 5;

interface DayStat {
  day: string;
  visits: number;
  leads: number;
  callClicks: number;
  formSubmits: number;
  visitsBySource: Partial<Record<TrafficSource, number>>;
}

type DayMetric = 'visits' | 'leads' | 'callClicks' | 'formSubmits';

/**
 * Écran Accueil : tout en une réponse, à partir des agrégats (DailyStat, SearchQueryStat) et
 * des prospects, jamais des événements bruts. Chaque requête est filtrée par `siteId`, qui
 * vient toujours du SiteAccessGuard.
 *
 * La période se termine aujourd'hui (jour en cours inclus, comme dans la maquette) : le matin,
 * la comparaison avec la période précédente, complète, est donc légèrement défavorable.
 */
@Injectable()
export class DashboardService {
  constructor(
    private readonly prisma: PrismaService,
    @Optional() @Inject(STRIPE) private readonly stripe: StripeContext | null = null,
  ) {}

  async dashboard(
    siteId: string,
    period: DashboardPeriod,
    now = new Date(),
  ): Promise<DashboardResponse> {
    const days = DASHBOARD_PERIOD_DAYS[period];
    const to = parisDay(now);
    const from = addDays(to, -(days - 1));
    const previousFrom = addDays(from, -days);
    const periodDays = Array.from({ length: days }, (_, i) => addDays(from, i));
    const previousDays = Array.from({ length: days }, (_, i) => addDays(previousFrom, i));

    const [stats, wonDates, pendingItems, pendingTotal, searches, funnel, advice] =
      await Promise.all([
        this.prisma.dailyStat.findMany({
          where: { siteId, date: { gte: dateColumn(previousFrom), lte: dateColumn(to) } },
          select: {
            date: true,
            visits: true,
            leads: true,
            callClicks: true,
            formSubmits: true,
            visitsBySource: true,
          },
        }),
        this.prisma.lead.findMany({
          where: {
            siteId,
            status: 'WON',
            statusChangedAt: {
              gte: startOfParisDay(previousFrom),
              lt: startOfParisDay(addDays(to, 1)),
            },
          },
          select: { statusChangedAt: true },
        }),
        this.prisma.lead.findMany({
          where: { siteId, status: 'NEW' },
          orderBy: { receivedAt: 'asc' },
          take: PENDING_LIMIT,
          select: {
            id: true,
            name: true,
            subject: true,
            phone: true,
            isUrgent: true,
            channel: true,
            trafficSource: true,
            receivedAt: true,
          },
        }),
        this.prisma.lead.count({ where: { siteId, status: 'NEW' } }),
        this.topSearches(siteId, from, to),
        this.funnel(siteId, addDays(to, -(FUNNEL_DAYS - 1))),
        this.prisma.advice.findFirst({
          where: { siteId, status: 'TODO' },
          // L'enum AdviceImpact est déclaré LOW, MEDIUM, HIGH : « desc » met HIGH en premier.
          orderBy: [{ impact: 'desc' }, { createdAt: 'desc' }],
          select: { id: true, title: true, body: true, action: true },
        }),
      ]);

    const byDay = new Map<string, DayStat>(
      stats.map((stat) => [
        dayOf(stat.date),
        {
          day: dayOf(stat.date),
          visits: stat.visits,
          leads: stat.leads,
          callClicks: stat.callClicks,
          formSubmits: stat.formSubmits,
          visitsBySource: (stat.visitsBySource ?? {}) as DayStat['visitsBySource'],
        },
      ]),
    );
    const current = periodDays.map((day) => byDay.get(day) ?? emptyDay(day));
    const previous = previousDays.map((day) => byDay.get(day) ?? emptyDay(day));

    const sum = (list: DayStat[], key: DayMetric) =>
      list.reduce((total, stat) => total + stat[key], 0);
    const kpi = (key: DayMetric): KpiValue => ({
      value: sum(current, key),
      previous: sum(previous, key),
      series: buckets(current).map((bucket) => sum(bucket, key)),
    });

    const leads = kpi('leads');
    const visits = kpi('visits');
    const callClicks = kpi('callClicks');
    // Taux de contact : visiteurs qui ont écrit (formulaire) ou appelé (clic « Appeler »). Les
    // demandes par téléphone sont déjà comptées dans les clics : `leads` ne sert pas ici.
    const contacts = (list: DayStat[]) => sum(list, 'formSubmits') + sum(list, 'callClicks');
    const contactRate: KpiValue = {
      value: rate(contacts(current), visits.value),
      previous: rate(contacts(previous), visits.previous),
      series: buckets(current).map((bucket) => rate(contacts(bucket), sum(bucket, 'visits'))),
    };

    const wonByDay = new Map<string, number>();
    for (const lead of wonDates) {
      const day = parisDay(lead.statusChangedAt);
      wonByDay.set(day, (wonByDay.get(day) ?? 0) + 1);
    }
    const wonIn = (list: string[]) =>
      list.reduce((total, day) => total + (wonByDay.get(day) ?? 0), 0);

    const daily: DailyPoint[] = current.map((stat) => ({
      date: stat.day,
      visits: stat.visits,
      leads: stat.leads,
    }));

    return {
      period,
      from,
      to,
      kpis: {
        leads,
        callClicks,
        visits,
        contactRate,
        wonLeads: {
          value: wonIn(periodDays),
          previous: wonIn(previousDays),
          series: buckets(periodDays).map((bucket) => wonIn(bucket)),
        },
      },
      daily,
      pending: {
        total: pendingTotal,
        oldestReceivedAt: pendingItems[0]?.receivedAt.toISOString() ?? null,
        items: pendingItems.map((lead) => ({ ...lead, receivedAt: lead.receivedAt.toISOString() })),
      },
      sources: sourceShares(current),
      searches,
      funnel,
      advice: advice
        ? { ...advice, action: (advice.action ?? null) as Record<string, unknown> | null }
        : null,
    };
  }

  /** Badges de navigation, formule et date du prochain rapport. */
  async layout(siteId: string, now = new Date()): Promise<SiteLayoutResponse> {
    const [newLeads, adviceTodo, site] = await Promise.all([
      this.prisma.lead.count({ where: { siteId, status: 'NEW' } }),
      this.prisma.advice.count({ where: { siteId, status: 'TODO' } }),
      this.prisma.site.findUniqueOrThrow({
        where: { id: siteId },
        select: {
          status: true,
          onboarding: true,
          subscription: {
            select: {
              plan: true,
              status: true,
              pastDueSince: true,
              cancelAtPeriodEnd: true,
              currentPeriodEnd: true,
            },
          },
        },
      }),
    ]);
    const [year, month] = parisDay(now).split('-').map(Number) as [number, number];
    const nextReportOn = new Date(Date.UTC(year, month, 1)).toISOString().slice(0, 10);
    return {
      newLeads,
      adviceTodo,
      plan: sitePlan(site, this.stripe !== null),
      nextReportOn,
      billingAlert: billingAlert(site.status, site.subscription),
    };
  }

  /**
   * Recherches Google les plus cliquées, position moyenne pondérée par les impressions (comme
   * Search Console). Requête paramétrée, filtrée par `siteId`.
   */
  private async topSearches(siteId: string, from: string, to: string): Promise<TopSearch[]> {
    const rows = await this.prisma.$queryRaw<
      { query: string; clicks: number; position: number | null }[]
    >(
      Prisma.sql`
        SELECT "query",
               SUM("clicks")::int AS "clicks",
               (SUM("position" * "impressions") / NULLIF(SUM("impressions"), 0))::float8 AS "position"
        FROM "SearchQueryStat"
        WHERE "siteId" = ${siteId}::uuid
          AND "date" BETWEEN ${dateColumn(from)} AND ${dateColumn(to)}
        GROUP BY "query"
        ORDER BY "clicks" DESC, "query" ASC
        LIMIT ${SEARCHES_LIMIT}
      `,
    );
    return rows.map((row) => ({
      query: row.query,
      clicks: row.clicks,
      position: Math.round((row.position ?? 0) * 10) / 10,
    }));
  }

  /**
   * Entonnoir des demandes reçues depuis `from`. Chaque étape suppose les précédentes : un
   * prospect en devis ou gagné compte aussi comme rappelé, même sans date de premier contact.
   */
  private async funnel(siteId: string, from: string): Promise<DashboardResponse['funnel']> {
    const receivedSince = { siteId, receivedAt: { gte: startOfParisDay(from) } };
    const quotedWhere = {
      OR: [
        { status: { in: ['QUOTE_SENT' as const, 'WON' as const] } },
        { events: { some: { siteId, type: 'QUOTE_SENT' as const } } },
      ],
    };
    const [leads, contacted, quoted, won] = await Promise.all([
      this.prisma.lead.count({ where: receivedSince }),
      this.prisma.lead.count({
        where: { ...receivedSince, OR: [{ firstContactAt: { not: null } }, quotedWhere] },
      }),
      this.prisma.lead.count({ where: { ...receivedSince, ...quotedWhere } }),
      this.prisma.lead.count({ where: { ...receivedSince, status: 'WON' } }),
    ]);
    return { from, leads, contacted, quoted, won };
  }
}

function emptyDay(day: string): DayStat {
  return { day, visits: 0, leads: 0, callClicks: 0, formSubmits: 0, visitsBySource: {} };
}

/** Taux en pourcentage, arrondi au dixième. */
function rate(part: number, total: number): number {
  return total > 0 ? Math.round((part / total) * 1000) / 10 : 0;
}

/**
 * Découpe une liste en paquets consécutifs de tailles voisines (au plus KPI_BUCKETS, jamais
 * de paquet vide : 7 jours donnent 7 barres).
 */
export function buckets<T>(list: readonly T[]): T[][] {
  const count = Math.min(KPI_BUCKETS, list.length);
  return Array.from({ length: count }, (_, i) =>
    list.slice(Math.floor((i * list.length) / count), Math.floor(((i + 1) * list.length) / count)),
  );
}

/**
 * Parts des sources de trafic en pourcentages entiers dont la somme fait 100 (plus grand
 * reste) ; triées par visites décroissantes, « Autres » toujours en dernier.
 */
export function sourceShares(
  days: readonly { visitsBySource: Partial<Record<TrafficSource, number>> }[],
): SourceShare[] {
  const totals = TRAFFIC_SOURCES.map((source) => ({
    source,
    visits: days.reduce((total, day) => total + (day.visitsBySource[source] ?? 0), 0),
  })).filter((entry) => entry.visits > 0);
  if (totals.length === 0) return [];
  const shares = percentShares(totals.map((entry) => entry.visits));

  return totals
    .map((entry, index) => ({ ...entry, share: shares[index] ?? 0 }))
    .sort((a, b) => (a.source === 'OTHER' ? 1 : b.source === 'OTHER' ? -1 : b.visits - a.visits));
}
