import type { PrismaService } from '@weboria/server-prisma';
import { average } from './report-format';
import { safeQuery } from './report-privacy';
import { parseSiteContent, tradeDefinition } from '@weboria/site-schema';
import {
  addDays,
  dateColumn,
  parisDay,
  type ReportMetrics,
  startOfParisDay,
  TRAFFIC_SOURCE_LABELS,
  type TrafficSource,
} from '@weboria/shared-types';

/** Jours de la semaine, lundi d'abord. */
const WEEKDAYS = ['lundi', 'mardi', 'mercredi', 'jeudi', 'vendredi', 'samedi', 'dimanche'];
/** Jour de la semaine en heure de Paris (« vendredi »). */
const WEEKDAY_FORMAT = new Intl.DateTimeFormat('fr-FR', {
  weekday: 'long',
  timeZone: 'Europe/Paris',
});

/**
 * Ce que l'IA voit d'un site pour un mois : des agrégats, jamais une donnée qui désigne une
 * personne (ni nom, ni téléphone, ni e-mail, ni message, ni sujet de demande, ni nom
 * d'auteur d'avis). Les recherches Google sont des requêtes agrégées par Search Console.
 */
export interface ReportData {
  /** « septembre 2026 ». */
  monthLabel: string;
  previousMonthLabel: string;
  trade: string;
  city: string | null;
  /** Types de section présents sur le site publié (`emergency`, `gallery`…). */
  sections: string[];
  services: string[];
  metrics: ReportMetrics;
  /** Visites par origine (libellés lisibles). */
  sources: Record<string, number>;
  /** Part des visites sur mobile, en %. */
  mobileShare: number | null;
  topPages: { path: string; views: number }[];
  topQueries: { query: string; clicks: number; impressions: number; position: number }[];
  /** Recherches du mois avec des impressions, absentes le mois précédent. */
  newQueries: { query: string; impressions: number }[];
  leads: {
    total: number;
    byStatus: Record<string, number>;
    urgent: number;
    wonAmountEuros: number;
  };
  /** Délai moyen avant premier rappel par jour de réception, en minutes. */
  responseByWeekday: Record<string, number | null>;
  reviews: { total: number; averageRating: number | null; unanswered: number };
}

/** Bornes d'un mois en jours de Paris (`2026-09-01` → du 1er au 30, et le mois précédent). */
export function monthRange(month: string): {
  from: string;
  to: string;
  previousFrom: string;
} {
  const [year, monthIndex] = month.split('-').map(Number) as [number, number];
  const next = new Date(Date.UTC(year, monthIndex, 1)).toISOString().slice(0, 10);
  const previous = new Date(Date.UTC(year, monthIndex - 2, 1)).toISOString().slice(0, 10);
  return { from: month, to: addDays(next, -1), previousFrom: previous };
}

/** Mois précédent (heure de Paris), au format `2026-09-01` : celui du rapport du 1er. */
export function previousMonth(now = new Date()): string {
  const firstOfMonth = `${parisDay(now).slice(0, 7)}-01`;
  return `${addDays(firstOfMonth, -1).slice(0, 7)}-01`;
}

export function monthLabel(month: string): string {
  const [year, monthIndex] = month.split('-').map(Number) as [number, number];
  return new Intl.DateTimeFormat('fr-FR', {
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(new Date(Date.UTC(year, monthIndex - 1, 1)));
}

function sumJson(rows: { value: unknown }[]): Record<string, number> {
  const total: Record<string, number> = {};
  for (const { value } of rows) {
    if (!value || typeof value !== 'object') continue;
    for (const [key, count] of Object.entries(value as Record<string, unknown>)) {
      if (typeof count === 'number') total[key] = (total[key] ?? 0) + count;
    }
  }
  return total;
}

function round1(value: number): number {
  return Math.round(value * 10) / 10;
}

/** Position moyenne pondérée par les impressions (comme Search Console). */
function averagePosition(rows: { impressions: number; position: number }[]): number | null {
  const impressions = rows.reduce((sum, row) => sum + row.impressions, 0);
  if (!impressions) return null;
  return round1(rows.reduce((sum, row) => sum + row.position * row.impressions, 0) / impressions);
}

/**
 * Agrégats d'un site pour un mois (jours de Paris), et chiffres clés figés dans le rapport.
 * Lecture seule ; toutes les requêtes portent sur `siteId`.
 */
export async function collectReportData(
  prisma: PrismaService,
  siteId: string,
  month: string,
): Promise<ReportData> {
  const { from, to, previousFrom } = monthRange(month);
  const start = startOfParisDay(from);
  const end = startOfParisDay(addDays(to, 1));
  const previousStart = startOfParisDay(previousFrom);

  const [site, stats, previousStats, queries, previousQueries, leads, previousLeads, reviews] =
    await Promise.all([
      prisma.site.findUniqueOrThrow({
        where: { id: siteId },
        select: {
          trade: true,
          publishedContent: { select: { data: true, schemaVersion: true } },
        },
      }),
      prisma.dailyStat.findMany({
        where: { siteId, date: { gte: dateColumn(from), lte: dateColumn(to) } },
      }),
      prisma.dailyStat.aggregate({
        where: { siteId, date: { gte: dateColumn(previousFrom), lt: dateColumn(from) } },
        _sum: { visits: true, callClicks: true },
        _count: true,
      }),
      prisma.searchQueryStat.groupBy({
        by: ['query'],
        where: { siteId, date: { gte: dateColumn(from), lte: dateColumn(to) } },
        _sum: { clicks: true, impressions: true },
        _avg: { position: true },
      }),
      prisma.searchQueryStat.groupBy({
        by: ['query'],
        where: { siteId, date: { gte: dateColumn(previousFrom), lt: dateColumn(from) } },
        _sum: { impressions: true },
        _avg: { position: true },
      }),
      prisma.lead.findMany({
        where: { siteId, receivedAt: { gte: start, lt: end } },
        // Jamais de coordonnées ni de texte saisi par le prospect.
        select: {
          status: true,
          isUrgent: true,
          amountCents: true,
          receivedAt: true,
          firstContactAt: true,
        },
      }),
      prisma.lead.count({ where: { siteId, receivedAt: { gte: previousStart, lt: start } } }),
      prisma.review.findMany({
        where: { siteId },
        select: { rating: true, reply: true },
      }),
    ]);

  const content = site.publishedContent
    ? parseSiteContent(site.publishedContent.data, site.publishedContent.schemaVersion)
    : null;
  const enabled = content?.success
    ? content.data.sections.filter((section) => section.enabled)
    : [];
  const sections = enabled.map((section) => section.type);
  const services = enabled.flatMap((section) =>
    section.type === 'services' ? section.items.map((item) => item.title) : [],
  );
  const city = content?.success ? content.data.business.address.city : null;

  const totals = stats.reduce(
    (sum, row) => ({
      visits: sum.visits + row.visits,
      callClicks: sum.callClicks + row.callClicks,
      mobile: sum.mobile + row.mobileVisits,
    }),
    { visits: 0, callClicks: 0, mobile: 0 },
  );
  const sourceCounts = sumJson(stats.map((row) => ({ value: row.visitsBySource })));
  const pageCounts = sumJson(stats.map((row) => ({ value: row.pageViewsByPath })));

  // Recherches tapées par des inconnus : seules les courtes, sans coordonnée, partent vers l'IA.
  const queryRows = queries
    .filter((row) => safeQuery(row.query))
    .map((row) => ({
      query: row.query,
      clicks: row._sum.clicks ?? 0,
      impressions: row._sum.impressions ?? 0,
      position: round1(row._avg.position ?? 0),
    }));
  const previousQueryNames = new Set(previousQueries.map((row) => row.query));
  const previousPosition = averagePosition(
    previousQueries.map((row) => ({
      impressions: row._sum.impressions ?? 0,
      position: row._avg.position ?? 0,
    })),
  );

  const byStatus: Record<string, number> = {};
  const delays: Record<string, number[]> = {};
  for (const lead of leads) {
    byStatus[lead.status] = (byStatus[lead.status] ?? 0) + 1;
    if (!lead.firstContactAt) continue;
    const minutes = (lead.firstContactAt.getTime() - lead.receivedAt.getTime()) / 60_000;
    // Premier contact saisi avant la réception (horloge, saisie manuelle) : ignoré.
    if (minutes < 0) continue;
    (delays[WEEKDAY_FORMAT.format(lead.receivedAt)] ??= []).push(minutes);
  }
  const allDelays = Object.values(delays).flat();
  const responseByWeekday = Object.fromEntries(
    WEEKDAYS.map((day) => {
      const values = delays[day];
      return [day, values?.length ? Math.round(average(values)) : null];
    }),
  );

  const ratings = reviews.map((review) => review.rating);

  return {
    monthLabel: monthLabel(month),
    previousMonthLabel: monthLabel(previousFrom),
    trade: tradeDefinition(site.trade).label,
    city,
    sections,
    services,
    metrics: {
      leads: leads.length,
      leadsPrevious: previousStats._count || previousLeads ? previousLeads : null,
      callClicks: totals.callClicks,
      callClicksPrevious: previousStats._count ? (previousStats._sum.callClicks ?? 0) : null,
      visits: totals.visits,
      visitsPrevious: previousStats._count ? (previousStats._sum.visits ?? 0) : null,
      averagePosition: averagePosition(queryRows),
      averagePositionPrevious: previousPosition,
      wonLeads: byStatus['WON'] ?? 0,
      averageResponseMinutes: allDelays.length ? Math.round(average(allDelays)) : null,
    },
    sources: Object.fromEntries(
      Object.entries(sourceCounts)
        .sort(([, a], [, b]) => b - a)
        .map(([source, count]) => [
          TRAFFIC_SOURCE_LABELS[source as TrafficSource] ?? source,
          count,
        ]),
    ),
    mobileShare: totals.visits ? Math.round((totals.mobile / totals.visits) * 100) : null,
    topPages: Object.entries(pageCounts)
      .filter(([path]) => path !== '*')
      .sort(([, a], [, b]) => b - a)
      .slice(0, 5)
      .map(([path, views]) => ({ path, views })),
    topQueries: [...queryRows].sort((a, b) => b.impressions - a.impressions).slice(0, 10),
    newQueries: queryRows
      .filter((row) => !previousQueryNames.has(row.query) && row.impressions >= 10)
      .sort((a, b) => b.impressions - a.impressions)
      .slice(0, 5)
      .map(({ query, impressions }) => ({ query, impressions })),
    leads: {
      total: leads.length,
      byStatus,
      urgent: leads.filter((lead) => lead.isUrgent).length,
      wonAmountEuros: Math.round(
        leads
          .filter((lead) => lead.status === 'WON')
          .reduce((sum, lead) => sum + (lead.amountCents ?? 0), 0) / 100,
      ),
    },
    responseByWeekday,
    reviews: {
      total: reviews.length,
      averageRating: ratings.length ? round1(average(ratings)) : null,
      unanswered: reviews.filter((review) => !review.reply).length,
    },
  };
}
