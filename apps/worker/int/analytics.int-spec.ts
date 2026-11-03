import type { ConfigService } from '@nestjs/config';
import { PrismaService } from '@weboria/server-prisma';
import { uuidv7 } from '@weboria/server-crypto';
import type { QueuedAnalyticsEvent } from '@weboria/server-queues';
import type Redis from 'ioredis';
import { DailyStatsService } from '../src/analytics/daily-stats.service';
import { EventWriterService } from '../src/analytics/event-writer.service';
import { PartitionsService } from '../src/analytics/partitions.service';
import type { WorkerEnv } from '../src/config/env';
import { INT_ENV } from './int-env';

/**
 * SQL brut des statistiques sur une vraie base : écriture des événements et agrégation
 * quotidienne. Les dates restent dans les partitions créées par la migration (du mois
 * précédent à 3 mois à venir) : un jour d'été (UTC+2) et un jour d'hiver (UTC+1) proches.
 */
describe('Statistiques : écriture et agrégation (intégration)', () => {
  const config = {
    get: (key: string) => (key === 'ANALYTICS_RAW_RETENTION_MONTHS' ? 13 : undefined),
    getOrThrow: () => INT_ENV.DATABASE_URL,
  } as unknown as ConfigService<WorkerEnv, true>;
  const prisma = new PrismaService(config as unknown as ConfigService);
  const partitions = new PartitionsService(prisma, config);
  const writer = new EventWriterService(prisma, {} as Redis, partitions);
  const stats = new DailyStatsService(prisma);

  // Jours de test : le mois en cours (été ou hiver selon la date du lancement) et le suivant.
  const now = new Date();
  const month = (offset: number) => {
    const date = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + offset, 15));
    return date.toISOString().slice(0, 10);
  };
  const dayA = month(0);
  const dayB = month(1);

  let siteA: string;
  let siteB: string;
  let counter = 0;

  async function createSite(name: string): Promise<string> {
    counter += 1;
    const site = await prisma.site.create({
      data: { name, slug: `int-${Date.now()}-${counter}`, trade: 'plombier', status: 'ACTIVE' },
      select: { id: true },
    });
    return site.id;
  }

  /** Minuit de Paris du jour `day`, en millisecondes UTC. */
  function parisMidnight(day: string): number {
    const utc = Date.parse(`${day}T00:00:00Z`);
    const offsetHours = Number(
      new Intl.DateTimeFormat('en-US', {
        timeZone: 'Europe/Paris',
        hour: 'numeric',
        hourCycle: 'h23',
      }).format(new Date(utc)),
    );
    return utc - offsetHours * 3_600_000;
  }

  const event = (
    siteId: string,
    at: number,
    overrides: Partial<QueuedAnalyticsEvent> = {},
  ): QueuedAnalyticsEvent => ({
    id: uuidv7(at),
    siteId,
    type: 'PAGE_VIEW',
    path: '/',
    trafficSource: 'GOOGLE_SEARCH',
    device: 'MOBILE',
    isEntry: true,
    city: 'Orléans',
    engagedSeconds: null,
    createdAt: new Date(at).toISOString(),
    ...overrides,
  });

  const row = (siteId: string, day: string) =>
    prisma.dailyStat.findUnique({
      where: { siteId_date: { siteId, date: new Date(`${day}T00:00:00Z`) } },
    });

  beforeAll(async () => {
    siteA = await createSite('Site A');
    siteB = await createSite('Site B');
  });

  afterAll(async () => {
    await prisma.$disconnect();
  });

  describe('écriture des événements', () => {
    it('réécrit un lot sans doublon et ignore un site supprimé', async () => {
      const gone = await createSite('Site supprimé');
      await prisma.site.delete({ where: { id: gone } });
      const at = parisMidnight(dayB) + 10 * 3_600_000;
      const batch = [event(siteA, at), event(siteB, at + 1), event(gone, at + 2)];

      await writer.write(batch);
      await writer.write(batch);

      const count = (siteId: string) =>
        prisma.analyticsEvent.count({
          where: { siteId, createdAt: { gte: new Date(at), lte: new Date(at + 2) } },
        });
      expect(await count(siteA)).toBe(1);
      expect(await count(siteB)).toBe(1);
      expect(await count(gone)).toBe(0);
    });
  });

  describe('agrégation quotidienne', () => {
    beforeAll(async () => {
      const start = parisMidnight(dayA);
      const events: QueuedAnalyticsEvent[] = [
        // Site A : 2 visites, 3 pages vues, un clic, du temps passé.
        event(siteA, start + 60_000),
        event(siteA, start + 120_000, { isEntry: false, path: '/merci', city: null }),
        event(siteA, start + 180_000, { device: 'DESKTOP', trafficSource: 'GOOGLE_MAPS' }),
        event(siteA, start + 240_000, { type: 'CALL_CLICK', isEntry: false, city: null }),
        event(siteA, start + 300_000, {
          type: 'ENGAGEMENT',
          isEntry: false,
          city: null,
          engagedSeconds: 90,
        }),
        // Juste avant minuit de Paris : la veille. Juste à minuit : ce jour-là.
        event(siteA, start - 1),
        event(siteA, start + 24 * 3_600_000 - 1, { city: 'Olivet' }),
        // Site B, même jour : jamais compté chez A.
        event(siteB, start + 60_000, { device: 'TABLET', city: 'Tours' }),
      ];
      // 55 pages du site et 25 communes : regroupées au-delà de 50 et 20. Seules les pages de
      // la version en ligne comptent (le schéma en limite le nombre ; l'agrégation ne lit
      // que les adresses) ; un chemin inventé est regroupé d'office.
      const pages = Array.from({ length: 55 }, (_, i) => ({
        slug: `page-${String(i).padStart(2, '0')}`,
      }));
      const published = await prisma.siteContent.create({
        data: {
          siteId: siteB,
          version: 1,
          status: 'PUBLISHED',
          data: { pages },
          schemaVersion: 1,
          primaryColor: '#0b3b33',
          style: 'MODERN',
        },
      });
      await prisma.site.update({
        where: { id: siteB },
        data: { publishedContentId: published.id },
      });
      events.push(event(siteB, start + 3_500_000, { path: '/page-inventee', city: null }));
      for (let i = 0; i < 55; i++) {
        events.push(
          event(siteB, start + 3_600_000 + i * 1000, {
            path: `/page-${String(i).padStart(2, '0')}`,
            city: i < 25 ? `Commune ${String(i).padStart(2, '0')}` : null,
          }),
        );
      }
      await writer.write(events);
      await prisma.lead.create({
        data: {
          siteId: siteA,
          name: 'Prospect',
          subject: 'Fuite',
          channel: 'QUOTE_FORM',
          receivedAt: new Date(start + 5_000),
        },
      });
    });

    it('recalcule chaque site séparément, sur le jour de Paris', async () => {
      await stats.aggregateDay(dayA);

      expect(await row(siteA, dayA)).toMatchObject({
        visits: 3,
        pageViews: 4,
        callClicks: 1,
        engagedSeconds: 90,
        leads: 1,
        mobileVisits: 2,
        desktopVisits: 1,
        tabletVisits: 0,
        visitsBySource: { GOOGLE_SEARCH: 2, GOOGLE_MAPS: 1 },
        pageViewsByPath: { '/': 3, '/merci': 1 },
        visitsByCity: { Orléans: 2, Olivet: 1 },
      });
      const b = await row(siteB, dayA);
      expect(b?.visits).toBe(57);
      expect(b?.tabletVisits).toBe(1);
    });

    it('regroupe les chemins et communes au-delà des limites sous « * »', async () => {
      const b = await row(siteB, dayA);
      const paths = b?.pageViewsByPath as Record<string, number>;
      const cities = b?.visitsByCity as Record<string, number>;
      expect(Object.keys(paths)).toHaveLength(51);
      expect(paths['*']).toBe(7);
      expect(paths['/page-inventee']).toBeUndefined();
      expect(Object.values(paths).reduce((a, n) => a + n, 0)).toBe(57);
      expect(Object.keys(cities)).toHaveLength(21);
      expect(Object.values(cities).reduce((a, n) => a + n, 0)).toBe(26);
    });

    it('est idempotent et remet à zéro les demandes d’un prospect supprimé', async () => {
      const before = await row(siteA, dayA);
      await stats.aggregateDay(dayA);
      expect(await row(siteA, dayA)).toMatchObject({
        visits: before?.visits,
        pageViews: before?.pageViews,
        leads: 1,
      });

      // Site qui n'a qu'une demande ce jour-là, sans aucune visite.
      const onlyLead = await createSite('Site sans visite');
      const lead = await prisma.lead.create({
        data: {
          siteId: onlyLead,
          name: 'Appel',
          subject: 'Devis',
          channel: 'PHONE_CALL',
          receivedAt: new Date(parisMidnight(dayA) + 3_600_000),
        },
      });
      await stats.aggregateDay(dayA);
      expect(await row(onlyLead, dayA)).toMatchObject({ visits: 0, leads: 1 });

      await prisma.lead.delete({ where: { id: lead.id } });
      await stats.aggregateDay(dayA);
      expect((await row(onlyLead, dayA))?.leads).toBe(0);
    });
  });

  describe('mesure avancée (consentement)', () => {
    it('compte visites suivies, rebond, pages de sortie, campagnes, entonnoir et choix', async () => {
      const siteC = await createSite('Site C');
      const start = parisMidnight(dayA) + 8 * 3_600_000;
      const ids = (visitor: string, session: string) => ({
        visitorId: visitor.padEnd(16, '0'),
        sessionId: session.padEnd(16, '0'),
      });
      const anonymous = { isEntry: false, city: null };
      await writer.write([
        // Visite suivie de deux pages, arrivée par une campagne.
        event(siteC, start, { ...ids('v1', 's1'), isNewVisitor: true, utmCampaign: 'soldes' }),
        event(siteC, start + 1000, { ...ids('v1', 's1'), path: '/merci', isEntry: false }),
        // Visite suivie d'une seule page (rebond).
        event(siteC, start + 2000, { ...ids('v2', 's2'), utmSource: 'facebook' }),
        // Visiteur anonyme : compté dans les visites, pas dans la mesure avancée.
        event(siteC, start + 3000),
        event(siteC, start + 4000, { ...anonymous, type: 'FORM_START' }),
        event(siteC, start + 5000, { ...anonymous, type: 'CONSENT_ACCEPT' }),
        event(siteC, start + 6000, { ...anonymous, type: 'CONSENT_ACCEPT' }),
        event(siteC, start + 7000, { ...anonymous, type: 'CONSENT_REFUSE' }),
      ]);

      await stats.aggregateDay(dayA);

      expect(await row(siteC, dayA)).toMatchObject({
        visits: 3,
        trackedVisits: 2,
        bouncedVisits: 1,
        formStarts: 1,
        consentAccepted: 2,
        consentRefused: 1,
        visitsByCampaign: { soldes: 1, facebook: 1 },
        exitsByPath: { '/merci': 1, '/': 1 },
      });
    });
  });
});
