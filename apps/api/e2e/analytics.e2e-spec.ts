import { ANALYTICS_KEYS, type QueuedAnalyticsEvent } from '@weboria/server-queues';
import {
  DEV_INTERNAL_API_TOKEN,
  INTERNAL_TOKEN_HEADER,
  parisDay,
  dateColumn,
  type VisibilityResponse,
} from '@weboria/shared-types';
import type Redis from 'ioredis';
import { REDIS } from '../src/common/redis.module';
import { SiteAnalyticsService } from '../src/internal-sites/site-analytics.service';
import {
  createE2eApp,
  createSite,
  createUser,
  type E2eApp,
  login,
  ORIGIN,
  uniqueEmail,
} from './support';

const MOBILE_UA = 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) Mobile/15E148';

describe('Statistiques anonymes et écran Visibilité (e2e)', () => {
  let e2e: E2eApp;
  let redis: Redis;
  let siteA: string;
  let siteB: string;
  let ownerA: string;
  let ownerB: string;
  let editorA: string;
  const suffix = `${Date.now()}`;
  const hostA = `stats-a-${suffix}.fr`;
  const hostB = `stats-b-${suffix}.fr`;
  let ipCounter = 0;
  const nextIp = () => `198.51.100.${(ipCounter += 1)}`;

  const collect = (body: Record<string, unknown>) =>
    e2e
      .http()
      .post('/api/internal/sites/collect')
      .set(INTERNAL_TOKEN_HEADER, DEV_INTERNAL_API_TOKEN)
      .send({ host: hostA, clientIp: nextIp(), userAgent: MOBILE_UA, path: '/', ...body });

  const queued = async (): Promise<QueuedAnalyticsEvent[]> =>
    (await redis.lrange(ANALYTICS_KEYS.events, 0, -1)).map(
      (raw) => JSON.parse(raw) as QueuedAnalyticsEvent,
    );

  beforeAll(async () => {
    e2e = await createE2eApp();
    redis = e2e.app.get(REDIS);
    const password = 'un-mot-de-passe';
    const [emailA, emailB, emailEditor] = [
      uniqueEmail('stats-a'),
      uniqueEmail('stats-b'),
      uniqueEmail('stats-editor'),
    ];
    const userA = await createUser(e2e.prisma, emailA, password);
    const userB = await createUser(e2e.prisma, emailB, password);
    const editor = await createUser(e2e.prisma, emailEditor, password);
    siteA = (await createSite(e2e.prisma, userA.id, 'Statistiques A')).id;
    siteB = (await createSite(e2e.prisma, userB.id, 'Statistiques B')).id;
    await e2e.prisma.siteMember.create({
      data: { siteId: siteA, userId: editor.id, role: 'EDITOR' },
    });
    for (const [siteId, hostname] of [
      [siteA, hostA],
      [siteB, hostB],
    ] as const) {
      await e2e.prisma.domain.create({
        data: { siteId, hostname, type: 'CUSTOM', status: 'ACTIVE', isPrimary: true },
      });
    }
    ownerA = await login(e2e, emailA, password);
    ownerB = await login(e2e, emailB, password);
    editorA = await login(e2e, emailEditor, password);
  });

  beforeEach(async () => {
    await redis.del(ANALYTICS_KEYS.events);
  });

  afterAll(async () => {
    await e2e.app.close();
  });

  describe('collecte', () => {
    it('met en file une page vue du site du Host, sans IP ni User-Agent', async () => {
      await collect({
        type: 'PAGE_VIEW',
        entry: true,
        referrer: 'https://www.google.com/maps/place/x',
        city: 'Orléans',
      }).expect(204);

      const [event, ...rest] = await queued();
      expect(rest).toHaveLength(0);
      expect(event).toMatchObject({
        siteId: siteA,
        type: 'PAGE_VIEW',
        path: '/',
        trafficSource: 'GOOGLE_MAPS',
        device: 'MOBILE',
        isEntry: true,
        city: 'Orléans',
        engagedSeconds: null,
      });
      const raw = JSON.stringify(event);
      expect(raw).not.toContain('198.51.100');
      expect(raw).not.toContain('iPhone');
      expect(raw).not.toContain('google.com');
    });

    it('rattache chaque événement au site de son Host, jamais à un autre', async () => {
      await collect({ type: 'CALL_CLICK' }).expect(204);
      await collect({ type: 'CALL_CLICK', host: hostB }).expect(204);
      expect((await queued()).map((event) => event.siteId)).toEqual([siteA, siteB]);
    });

    it('regroupe les chemins inconnus et borne le temps passé', async () => {
      // Pas une adresse de page (sous-dossier) : regroupé. Les adresses au format d'une page
      // (`/<slug>`, sites multipages) sont gardées, bornées par `pathsPerDay`.
      await collect({ type: 'PAGE_VIEW', path: '/dossier/page-inventee' }).expect(204);
      await collect({ type: 'ENGAGEMENT', seconds: 42 }).expect(204);
      const [page, engagement] = await queued();
      expect(page?.path).toBe('*');
      expect(engagement).toMatchObject({ type: 'ENGAGEMENT', engagedSeconds: 42, city: null });
      await collect({ type: 'ENGAGEMENT', seconds: 99_999 }).expect(400);
    });

    it('ignore en silence un Host inconnu, un robot et les envois au-delà de la limite', async () => {
      await collect({ type: 'PAGE_VIEW', host: `inconnu-${suffix}.fr` }).expect(204);
      await collect({ type: 'PAGE_VIEW', userAgent: 'Googlebot/2.1' }).expect(204);
      expect(await queued()).toHaveLength(0);

      const clientIp = nextIp();
      for (let i = 0; i < 125; i++) {
        await collect({ type: 'PAGE_VIEW', clientIp }).expect(204);
      }
      expect(await queued()).toHaveLength(120);
    });

    it('mesure avancée : identifiants et campagne gardés, jamais sur un choix du bandeau', async () => {
      const tracking = { visitorId: 'abcdefghij0123456', sessionId: 'klmnopqrst0123456' };
      await collect({
        type: 'PAGE_VIEW',
        entry: true,
        utmCampaign: 'soldes',
        tracking: { ...tracking, newVisitor: true },
      }).expect(204);
      await collect({ type: 'CONSENT_ACCEPT', tracking }).expect(204);
      await collect({ type: 'PAGE_VIEW', tracking: { visitorId: 'x<y', sessionId: 'z' } }).expect(
        400,
      );
      const [view, choice] = await queued();
      expect(view).toMatchObject({
        ...tracking,
        isNewVisitor: true,
        utmCampaign: 'soldes',
      });
      expect(choice).toMatchObject({ type: 'CONSENT_ACCEPT', visitorId: null, sessionId: null });
    });

    it('refuse un appel sans le jeton interne', async () => {
      await e2e
        .http()
        .post('/api/internal/sites/collect')
        .send({ host: hostA, clientIp: nextIp(), type: 'PAGE_VIEW', path: '/' })
        .expect(401);
    });

    it('enregistre l’envoi du formulaire côté serveur', async () => {
      await e2e.app.get(SiteAnalyticsService).formSubmitted(siteA, {
        host: hostA,
        landingPath: '/',
        referrer: '',
        userAgent: MOBILE_UA,
      });
      expect(await queued()).toEqual([
        expect.objectContaining({ siteId: siteA, type: 'FORM_SUBMIT', device: 'MOBILE' }),
      ]);
    });
  });

  describe('écran Visibilité', () => {
    beforeAll(async () => {
      const today = parisDay(new Date());
      await e2e.prisma.dailyStat.create({
        data: {
          siteId: siteA,
          date: dateColumn(today),
          visits: 10,
          pageViews: 26,
          engagedSeconds: 1020,
          mobileVisits: 7,
          desktopVisits: 3,
          pageViewsByPath: { '/': 20, '/merci': 6 },
          visitsByCity: { Orléans: 6, Olivet: 2, '*': 2 },
          formSubmits: 1,
          formStarts: 3,
          consentAccepted: 3,
          consentRefused: 1,
          trackedVisits: 4,
          bouncedVisits: 1,
          visitsByCampaign: { soldes: 2, '*': 1 },
          exitsByPath: { '/merci': 3, '/': 1 },
        },
      });
      // Visiteurs ayant accepté : l'un revient (deux visites), l'autre est nouveau.
      const at = new Date();
      const view = (visitorId: string, sessionId: string, isNewVisitor: boolean) => ({
        siteId: siteA,
        type: 'PAGE_VIEW' as const,
        path: '/',
        trafficSource: 'DIRECT' as const,
        device: 'MOBILE' as const,
        visitorId: visitorId.padEnd(16, '0'),
        sessionId: sessionId.padEnd(16, '0'),
        isNewVisitor,
        createdAt: at,
      });
      await e2e.prisma.analyticsEvent.createMany({
        data: [view('v1', 's1', true), view('v1', 's2', false), view('v2', 's3', true)],
      });
      await e2e.prisma.searchQueryStat.create({
        data: {
          siteId: siteA,
          date: dateColumn(today),
          query: 'plombier orléans',
          impressions: 100,
          clicks: 7,
          position: 4.2,
        },
      });
    });

    it('rend les agrégats du site au membre', async () => {
      const response = await e2e
        .http()
        .get(`/api/sites/${siteA}/visibility?period=7d`)
        .set('Cookie', editorA)
        .expect(200);
      const body = response.body as VisibilityResponse;
      expect(body.visits.value).toBe(10);
      expect(body.engagement).toEqual({
        secondsPerVisit: { value: 102, previous: 0 },
        pagesPerVisit: 2.6,
      });
      expect(body.devices.map((device) => [device.device, device.share])).toEqual([
        ['MOBILE', 70],
        ['DESKTOP', 30],
      ]);
      expect(body.pages[0]).toEqual({ path: '/', label: 'Accueil', views: 20 });
      expect(body.cities).toEqual([
        { city: 'Orléans', visits: 6, share: 60 },
        { city: 'Olivet', visits: 2, share: 20 },
        { city: null, visits: 2, share: 20 },
      ]);
      expect(body.google?.clicks.value).toBe(7);
      expect(body.searches[0]).toMatchObject({
        query: 'plombier orléans',
        ctr: 7,
        positionChange: null,
      });
      // Google n'est pas configuré en e2e.
      expect(body.searchConsole.state).toBe('UNAVAILABLE');
      expect(body.advanced).toEqual({
        consentRate: 75,
        consentChoices: 4,
        visitors: { value: 2, previous: 0 },
        returningRate: 50,
        bounceRate: 25,
        funnel: { visits: 10, formStarts: 3, formSubmits: 1 },
        campaigns: [{ campaign: 'soldes', visits: 2 }],
        exitPages: [
          { path: '/merci', label: 'Demande envoyée', views: 3 },
          { path: '/', label: 'Accueil', views: 1 },
        ],
      });
    });

    it('ne montre jamais les statistiques d’un autre site', async () => {
      await e2e.http().get(`/api/sites/${siteA}/visibility`).set('Cookie', ownerB).expect(404);
      const own = await e2e
        .http()
        .get(`/api/sites/${siteB}/visibility`)
        .set('Cookie', ownerB)
        .expect(200);
      expect((own.body as VisibilityResponse).visits.value).toBe(0);
      expect((own.body as VisibilityResponse).google).toBeNull();
    });

    it('réserve la connexion Search Console au propriétaire', async () => {
      await e2e
        .http()
        .post(`/api/sites/${siteA}/integrations/search-console`)
        .set('Origin', ORIGIN)
        .set('Cookie', editorA)
        .expect(403);
      // Propriétaire, mais Google non configuré.
      await e2e
        .http()
        .post(`/api/sites/${siteA}/integrations/search-console`)
        .set('Origin', ORIGIN)
        .set('Cookie', ownerA)
        .expect(404);
      await e2e
        .http()
        .post(`/api/sites/${siteA}/integrations/search-console`)
        .set('Origin', ORIGIN)
        .set('Cookie', ownerB)
        .expect(404);
    });

    it('renvoie vers la connexion si la session a expiré au retour de Google', async () => {
      const response = await e2e
        .http()
        .get('/api/integrations/google/callback?code=x&state=y')
        .expect(302);
      expect(response.headers['location']).toBe(
        'http://localhost:4200/connexion?redirect=%2Fvisibilite',
      );
    });

    it('refuse un retour Google au state inconnu', async () => {
      const response = await e2e
        .http()
        .get('/api/integrations/google/callback?code=x&state=inconnu')
        .set('Cookie', ownerA)
        .expect(302);
      expect(response.headers['location']).toBe(
        'http://localhost:4200/visibilite?searchConsole=error',
      );
    });
  });
});
