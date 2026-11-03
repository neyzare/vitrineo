import { Injectable } from '@nestjs/common';
import { Prisma, PrismaService } from '@weboria/server-prisma';
import {
  addDays,
  type AdvancedAudience,
  type CampaignVisits,
  type CityShare,
  DASHBOARD_PERIOD_DAYS,
  type DashboardPeriod,
  dateColumn,
  dayOf,
  DEVICE_TYPES,
  type DeviceShare,
  type GoogleKpis,
  INTEGRATION_ERRORS,
  OTHER_KEY,
  type PageViews,
  parisDay,
  type SearchConsoleStatus,
  type SearchQueryRow,
  sitePageLabel,
  startOfParisDay,
  type VisibilityResponse,
} from '@weboria/shared-types';
import { percentShares } from '../common/stats/shares';
import { SearchConsoleService } from '../integrations/search-console.service';

const PAGES_LIMIT = 6;
const CITIES_LIMIT = 4;
/** Recherches du tableau, et base de la « position moyenne » (maquette : 20 principales). */
const SEARCHES_LIMIT = 20;

interface DayRow {
  date: Date;
  visits: number;
  pageViews: number;
  leads: number;
  engagedSeconds: number;
  mobileVisits: number;
  desktopVisits: number;
  tabletVisits: number;
  pageViewsByPath: Prisma.JsonValue;
  visitsByCity: Prisma.JsonValue;
  formSubmits: number;
  formStarts: number;
  consentAccepted: number;
  consentRefused: number;
  trackedVisits: number;
  bouncedVisits: number;
  visitsByCampaign: Prisma.JsonValue;
  exitsByPath: Prisma.JsonValue;
}

interface VisitorTotals {
  visitors: number;
  returning: number;
}

interface PeriodTotals {
  impressions: number;
  clicks: number;
}

interface QueryTotals {
  query: string;
  impressions: number;
  clicks: number;
  position: number | null;
}

/**
 * Écran Visibilité : agrégats quotidiens (DailyStat) et données Search Console
 * (SearchQueryStat). Seule exception, les visiteurs distincts d'une période (mesure avancée) :
 * un compte distinct ne s'additionne pas jour par jour, il est lu dans les événements. Chaque requête est filtrée par `siteId`,
 * qui vient du SiteAccessGuard. Même découpage des périodes que l'Accueil (jours de Paris,
 * jour en cours inclus).
 */
@Injectable()
export class VisibilityService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly searchConsole: SearchConsoleService,
  ) {}

  async visibility(
    siteId: string,
    period: DashboardPeriod,
    now = new Date(),
  ): Promise<VisibilityResponse> {
    const days = DASHBOARD_PERIOD_DAYS[period];
    const to = parisDay(now);
    const from = addDays(to, -(days - 1));
    const previousFrom = addDays(from, -days);
    const previousTo = addDays(from, -1);

    const [rows, integration, searches, totals, previousTotals] = await Promise.all([
      this.prisma.dailyStat.findMany({
        where: { siteId, date: { gte: dateColumn(previousFrom), lte: dateColumn(to) } },
        select: {
          date: true,
          visits: true,
          pageViews: true,
          leads: true,
          engagedSeconds: true,
          mobileVisits: true,
          desktopVisits: true,
          tabletVisits: true,
          pageViewsByPath: true,
          visitsByCity: true,
          formSubmits: true,
          formStarts: true,
          consentAccepted: true,
          consentRefused: true,
          trackedVisits: true,
          bouncedVisits: true,
          visitsByCampaign: true,
          exitsByPath: true,
        },
      }),
      this.prisma.integration.findUnique({
        where: { siteId_provider: { siteId, provider: 'GOOGLE_SEARCH_CONSOLE' } },
        select: {
          status: true,
          lastError: true,
          externalId: true,
          accountEmail: true,
          lastSyncedAt: true,
        },
      }),
      this.topQueries(siteId, from, to),
      this.periodTotals(siteId, from, to),
      this.periodTotals(siteId, previousFrom, previousTo),
    ]);
    const [visitors, previousVisitors] = await Promise.all([
      this.visitorTotals(siteId, from, to),
      this.visitorTotals(siteId, previousFrom, previousTo),
    ]);
    // Mêmes recherches sur la période précédente (évolution de la position).
    const previousSearches = searches.length
      ? await this.topQueries(
          siteId,
          previousFrom,
          previousTo,
          searches.map((row) => row.query),
        )
      : [];
    const comparable = previousTotals.impressions > 0;

    const byDay = new Map(rows.map((row) => [dayOf(row.date), row]));
    const periodDays = Array.from({ length: days }, (_, i) => addDays(from, i));
    const current = rows.filter((row) => dayOf(row.date) >= from);
    const previous = rows.filter((row) => dayOf(row.date) < from);
    const sum = (list: DayRow[], key: 'visits' | 'pageViews' | 'engagedSeconds') =>
      list.reduce((total, row) => total + row[key], 0);

    const visits = { value: sum(current, 'visits'), previous: sum(previous, 'visits') };
    const perVisit = (list: DayRow[]) => {
      const count = sum(list, 'visits');
      return count > 0 ? Math.round(sum(list, 'engagedSeconds') / count) : 0;
    };

    return {
      period,
      from,
      to,
      searchConsole: this.status(integration),
      google: googleKpis(searches, previousSearches, totals, previousTotals),
      engagement: {
        secondsPerVisit: { value: perVisit(current), previous: perVisit(previous) },
        pagesPerVisit:
          visits.value > 0 ? Math.round((sum(current, 'pageViews') / visits.value) * 10) / 10 : 0,
      },
      visits,
      daily: periodDays.map((day) => {
        const row = byDay.get(day);
        return {
          date: day,
          visits: row?.visits ?? 0,
          pageViews: row?.pageViews ?? 0,
          leads: row?.leads ?? 0,
        };
      }),
      devices: deviceShares(current),
      pages: topPages(current),
      cities: cityShares(current),
      searches: searchRows(searches, previousSearches, comparable),
      searchesComparable: comparable,
      advanced: advancedAudience(current, visitors, previousVisitors),
    };
  }

  /**
   * Visiteurs distincts ayant accepté la mesure avancée, et ceux qui reviennent (déjà venus
   * avant la période, ou plusieurs visites pendant). Filtré par `siteId`, index (siteId,
   * createdAt).
   */
  private async visitorTotals(siteId: string, from: string, to: string): Promise<VisitorTotals> {
    // Colonne `timestamp` sans fuseau, en UTC : bornes en texte UTC (cf. DailyStatsService).
    const utc = (day: string) =>
      startOfParisDay(day).toISOString().replace('T', ' ').replace('Z', '');
    const start = utc(from);
    const end = utc(addDays(to, 1));
    const [row] = await this.prisma.$queryRaw<VisitorTotals[]>(
      Prisma.sql`
        SELECT COUNT(*)::int AS "visitors",
               COUNT(*) FILTER (WHERE NOT "isNew" OR "sessions" > 1)::int AS "returning"
        FROM (
          SELECT "visitorId", bool_or("isNewVisitor") AS "isNew",
                 COUNT(DISTINCT "sessionId") AS "sessions"
          FROM "AnalyticsEvent"
          WHERE "siteId" = ${siteId}::uuid
            AND "createdAt" >= ${start}::timestamp AND "createdAt" < ${end}::timestamp
            AND "type" = 'PAGE_VIEW' AND "visitorId" IS NOT NULL
          GROUP BY "visitorId"
        ) v
      `,
    );
    return row ?? { visitors: 0, returning: 0 };
  }

  private status(
    integration: {
      status: string;
      lastError: string | null;
      externalId: string | null;
      accountEmail: string | null;
      lastSyncedAt: Date | null;
    } | null,
  ): SearchConsoleStatus {
    const connected = integration && integration.status !== 'REVOKED';
    const base = {
      property: connected ? integration.externalId : null,
      accountEmail: connected ? integration.accountEmail : null,
      lastSyncedAt: connected ? (integration.lastSyncedAt?.toISOString() ?? null) : null,
    };
    if (!connected) {
      return { ...base, state: this.searchConsole.enabled ? 'NOT_CONNECTED' : 'UNAVAILABLE' };
    }
    if (integration.status === 'CONNECTED') return { ...base, state: 'CONNECTED' };
    switch (integration.lastError) {
      case INTEGRATION_ERRORS.propertyNotFound:
        return { ...base, state: 'PROPERTY_NOT_FOUND' };
      case INTEGRATION_ERRORS.accessRevoked:
        return { ...base, state: 'ACCESS_REVOKED' };
      default:
        return { ...base, state: 'SYNC_FAILED' };
    }
  }

  /**
   * Recherches les plus cliquées d'une période (20 au plus), ou les recherches données :
   * position moyenne pondérée par les apparitions (comme Search Console). Requête
   * paramétrée, filtrée par `siteId`.
   */
  private topQueries(
    siteId: string,
    from: string,
    to: string,
    queries?: readonly string[],
  ): Promise<QueryTotals[]> {
    return this.prisma.$queryRaw<QueryTotals[]>(
      Prisma.sql`
        SELECT "query",
               SUM("impressions")::int AS "impressions",
               SUM("clicks")::int AS "clicks",
               (SUM("position" * "impressions") / NULLIF(SUM("impressions"), 0))::float8 AS "position"
        FROM "SearchQueryStat"
        WHERE "siteId" = ${siteId}::uuid
          AND "date" BETWEEN ${dateColumn(from)} AND ${dateColumn(to)}
          ${queries ? Prisma.sql`AND "query" IN (${Prisma.join([...queries])})` : Prisma.empty}
        GROUP BY "query"
        ORDER BY "clicks" DESC, "impressions" DESC, "query" ASC
        LIMIT ${SEARCHES_LIMIT}
      `,
    );
  }

  /** Apparitions et clics de toutes les recherches d'une période. */
  private async periodTotals(siteId: string, from: string, to: string): Promise<PeriodTotals> {
    const [row] = await this.prisma.$queryRaw<PeriodTotals[]>(
      Prisma.sql`
        SELECT COALESCE(SUM("impressions"), 0)::int AS "impressions",
               COALESCE(SUM("clicks"), 0)::int AS "clicks"
        FROM "SearchQueryStat"
        WHERE "siteId" = ${siteId}::uuid
          AND "date" BETWEEN ${dateColumn(from)} AND ${dateColumn(to)}
      `,
    );
    return row ?? { impressions: 0, clicks: 0 };
  }
}

const round1 = (value: number) => Math.round(value * 10) / 10;
const ctr = (clicks: number, impressions: number) =>
  impressions > 0 ? round1((clicks / impressions) * 100) : 0;

/** Position moyenne pondérée par les apparitions sur une liste de recherches. */
function weightedPosition(rows: readonly QueryTotals[]): number {
  const weight = rows.reduce(
    (total, row) => total + (row.position === null ? 0 : row.impressions),
    0,
  );
  if (weight === 0) return 0;
  const sum = rows.reduce((total, row) => total + (row.position ?? 0) * row.impressions, 0);
  return round1(sum / weight);
}

/**
 * Chiffres clés Google : totaux de toutes les recherches ; position sur les 20 recherches
 * principales de la période, comparées aux mêmes recherches sur la période précédente.
 */
export function googleKpis(
  top: readonly QueryTotals[],
  previousTop: readonly QueryTotals[],
  totals: PeriodTotals,
  previousTotals: PeriodTotals,
): GoogleKpis | null {
  if (totals.impressions === 0 && previousTotals.impressions === 0 && top.length === 0) {
    return null;
  }
  const impressions = { value: totals.impressions, previous: previousTotals.impressions };
  const clicks = { value: totals.clicks, previous: previousTotals.clicks };
  return {
    impressions,
    clicks,
    ctr: {
      value: ctr(clicks.value, impressions.value),
      previous: ctr(clicks.previous, impressions.previous),
    },
    position: {
      value: weightedPosition(top),
      previous: weightedPosition(previousTop),
    },
    positionQueries: top.length,
  };
}

/**
 * Tableau des recherches, avec les places gagnées depuis la période précédente. Sans aucune
 * donnée sur la période précédente (`comparable` faux), pas d'évolution.
 */
export function searchRows(
  current: readonly QueryTotals[],
  previous: readonly QueryTotals[],
  comparable = true,
): SearchQueryRow[] {
  const before = new Map(previous.map((row) => [row.query, row.position]));
  return current.slice(0, SEARCHES_LIMIT).map((row) => {
    const position = round1(row.position ?? 0);
    const old = before.get(row.query);
    return {
      query: row.query,
      impressions: row.impressions,
      clicks: row.clicks,
      ctr: ctr(row.clicks, row.impressions),
      position,
      positionChange:
        !comparable || old === undefined || old === null ? null : Math.round(old - position),
    };
  });
}

function deviceShares(rows: readonly DayRow[]): DeviceShare[] {
  const visits = {
    MOBILE: rows.reduce((total, row) => total + row.mobileVisits, 0),
    DESKTOP: rows.reduce((total, row) => total + row.desktopVisits, 0),
    TABLET: rows.reduce((total, row) => total + row.tabletVisits, 0),
  };
  const shares = percentShares(DEVICE_TYPES.map((device) => visits[device]));
  return DEVICE_TYPES.map((device, index) => ({
    device,
    visits: visits[device],
    share: shares[index] ?? 0,
  })).filter((entry) => entry.visits > 0);
}

/** Additionne les objets `{ clé: nombre }` de DailyStat sur la période. */
function sumCounts(values: readonly Prisma.JsonValue[]): Map<string, number> {
  const totals = new Map<string, number>();
  for (const value of values) {
    if (!value || typeof value !== 'object' || Array.isArray(value)) continue;
    for (const [key, count] of Object.entries(value)) {
      if (typeof count === 'number') totals.set(key, (totals.get(key) ?? 0) + count);
    }
  }
  return totals;
}

function topPages(rows: readonly DayRow[]): PageViews[] {
  return [...sumCounts(rows.map((row) => row.pageViewsByPath))]
    .filter(([path, views]) => path !== OTHER_KEY && views > 0)
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .slice(0, PAGES_LIMIT)
    .map(([path, views]) => ({ path, label: sitePageLabel(path), views }));
}

/** 4 premières communes puis « Autres communes » (communes au-delà et regroupées). */
function cityShares(rows: readonly DayRow[]): CityShare[] {
  const totals = [...sumCounts(rows.map((row) => row.visitsByCity))].filter(
    ([, visits]) => visits > 0,
  );
  const named = totals
    .filter(([city]) => city !== OTHER_KEY)
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], 'fr'));
  const top = named.slice(0, CITIES_LIMIT);
  const all = totals.reduce((total, [, visits]) => total + visits, 0);
  const others = all - top.reduce((total, [, visits]) => total + visits, 0);
  const entries: { city: string | null; visits: number }[] = [
    ...top.map(([city, visits]) => ({ city, visits })),
    ...(others > 0 ? [{ city: null, visits: others }] : []),
  ];
  const shares = percentShares(entries.map((entry) => entry.visits));
  return entries.map((entry, index) => ({ ...entry, share: shares[index] ?? 0 }));
}

const share = (part: number, total: number) =>
  total > 0 ? Math.round((part / total) * 100) : null;

/** Mesure avancée de la période (visiteurs ayant accepté), entonnoir et choix du bandeau. */
export function advancedAudience(
  rows: readonly DayRow[],
  visitors: VisitorTotals,
  previousVisitors: VisitorTotals,
): AdvancedAudience {
  const total = (key: keyof DayRow) =>
    rows.reduce((sum, row) => sum + (typeof row[key] === 'number' ? (row[key] as number) : 0), 0);
  const accepted = total('consentAccepted');
  const choices = accepted + total('consentRefused');
  const campaigns: CampaignVisits[] = [...sumCounts(rows.map((row) => row.visitsByCampaign))]
    .filter(([campaign, count]) => campaign !== OTHER_KEY && count > 0)
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .slice(0, PAGES_LIMIT)
    .map(([campaign, count]) => ({ campaign, visits: count }));
  const exitPages = [...sumCounts(rows.map((row) => row.exitsByPath))]
    .filter(([path, count]) => path !== OTHER_KEY && count > 0)
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .slice(0, PAGES_LIMIT)
    .map(([path, views]) => ({ path, label: sitePageLabel(path), views }));
  return {
    consentRate: share(accepted, choices),
    consentChoices: choices,
    visitors: { value: visitors.visitors, previous: previousVisitors.visitors },
    returningRate: share(visitors.returning, visitors.visitors),
    bounceRate: share(total('bouncedVisits'), total('trackedVisits')),
    funnel: {
      visits: total('visits'),
      formStarts: total('formStarts'),
      formSubmits: total('formSubmits'),
    },
    campaigns,
    exitPages,
  };
}
