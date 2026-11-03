import { getQueueToken } from '@nestjs/bullmq';
import {
  DEV_INTERNAL_API_TOKEN,
  INTERNAL_TOKEN_HEADER,
  type SiteRenderResponse,
} from '@weboria/shared-types';
import { QUEUES, SITE_CACHE_KEYS } from '@weboria/server-queues';
import { plumberModernContent, SITE_CONTENT_VERSION, type SiteContent } from '@weboria/site-schema';
import type { Queue } from 'bullmq';
import type Redis from 'ioredis';
import { REDIS } from '../src/common/redis.module';
import { SiteCacheService } from '../src/site-cache/site-cache.service';
import { createE2eApp, createSite, createUser, type E2eApp, uniqueEmail } from './support';

describe('Rendu des sites : API interne by-host (e2e)', () => {
  let e2e: E2eApp;
  let redis: Redis;
  let cache: SiteCacheService;
  const suffix = `${Date.now()}`;
  const host = (label: string) => `${label}-${suffix}.fr`;
  const ids: Record<string, string> = {};

  function content(name: string): SiteContent {
    return plumberModernContent({
      business: {
        name,
        phone: '02 38 12 34 56',
        address: { street: '1 rue du Test', postalCode: '45000', city: 'Orléans' },
        hours: [],
        legal: { legalName: name, legalForm: 'EI', siret: '12345678900012', director: 'Test' },
      },
      cities: ['Orléans'],
    }) as SiteContent;
  }

  /** Site avec un domaine et, sauf `published: false`, une version en ligne. */
  async function seedSite(
    label: string,
    options: {
      status?: 'ACTIVE' | 'SUSPENDED';
      domainStatus?: 'ACTIVE' | 'PENDING_VERIFICATION';
      published?: boolean;
      data?: unknown;
    } = {},
  ): Promise<string> {
    const owner = await createUser(e2e.prisma, uniqueEmail(label), 'un-mot-de-passe');
    const { id } = await createSite(e2e.prisma, owner.id, `Site ${label}`);
    await e2e.prisma.site.update({
      where: { id },
      data: { status: options.status ?? 'ACTIVE', primaryColor: '#0B3B33' },
    });
    await e2e.prisma.domain.createMany({
      data: [
        {
          siteId: id,
          hostname: host(label),
          type: 'CUSTOM',
          status: options.domainStatus ?? 'ACTIVE',
          isPrimary: true,
        },
        {
          siteId: id,
          hostname: `${label}-${suffix}.weboria.fr`,
          type: 'SUBDOMAIN',
          status: 'ACTIVE',
        },
      ],
    });
    if (options.published !== false) {
      const version = await e2e.prisma.siteContent.create({
        data: {
          siteId: id,
          version: 1,
          status: 'PUBLISHED',
          schemaVersion: SITE_CONTENT_VERSION,
          data: (options.data ?? content(`Entreprise ${label}`)) as object,
          primaryColor: '#0b3b33',
          style: 'MODERN',
          publishedAt: new Date(),
        },
      });
      await e2e.prisma.site.update({ where: { id }, data: { publishedContentId: version.id } });
    }
    return id;
  }

  function byHost(hostname: string, token: string | null = DEV_INTERNAL_API_TOKEN) {
    const request = e2e.http().get('/api/internal/sites/by-host').query({ host: hostname });
    return token === null ? request : request.set(INTERNAL_TOKEN_HEADER, token);
  }

  beforeAll(async () => {
    e2e = await createE2eApp();
    redis = e2e.app.get<Redis>(REDIS);
    cache = e2e.app.get(SiteCacheService);
    ids['a'] = await seedSite('a');
    ids['b'] = await seedSite('b');
    ids['suspendu'] = await seedSite('suspendu', { status: 'SUSPENDED' });
    ids['attente'] = await seedSite('attente', { domainStatus: 'PENDING_VERIFICATION' });
    ids['brouillon'] = await seedSite('brouillon', { published: false });
    ids['casse'] = await seedSite('casse', { data: { version: 1, business: {} } });
  });

  afterAll(async () => {
    await e2e.app.close();
  });

  it('exige le jeton interne', async () => {
    await byHost(host('a'), null).expect(401);
    await byHost(host('a'), 'mauvais-jeton').expect(401);
  });

  it('rend chaque site sur son domaine, avec son propre contenu', async () => {
    const [a, b] = await Promise.all([
      byHost(host('a')).expect(200),
      byHost(host('b')).expect(200),
    ]);
    const siteA = a.body as SiteRenderResponse<SiteContent>;
    const siteB = b.body as SiteRenderResponse<SiteContent>;
    expect(siteA).toMatchObject({
      siteId: ids['a'],
      canonicalHost: host('a'),
      primaryColor: '#0B3B33',
    });
    expect(siteA.content.business.name).toBe('Entreprise a');
    expect(siteB).toMatchObject({ siteId: ids['b'], canonicalHost: host('b') });
    expect(siteB.content.business.name).toBe('Entreprise b');
  });

  it('normalise le Host (casse, port) et sert aussi le sous-domaine', async () => {
    const upper = await byHost(`${host('a').toUpperCase()}:443`).expect(200);
    expect((upper.body as SiteRenderResponse).siteId).toBe(ids['a']);
    const sub = await byHost(`a-${suffix}.weboria.fr`).expect(200);
    // L'URL canonique reste le domaine principal.
    expect((sub.body as SiteRenderResponse).canonicalHost).toBe(host('a'));
  });

  it('répond 404 aux hôtes inconnus, non actifs ou jamais publiés', async () => {
    for (const hostname of [host('inconnu'), 'pas un hote', host('attente'), host('brouillon')]) {
      await byHost(hostname).expect(404);
    }
  });

  it('signale un site en pause (page propre) sans servir son contenu', async () => {
    const response = await byHost(host('suspendu')).expect(200);
    expect(response.body).toEqual({
      suspended: true,
      siteId: ids['suspendu'],
      name: expect.any(String),
    });
    expect(await redis.get(SITE_CACHE_KEYS.host(host('suspendu')))).toMatch(
      new RegExp(`^suspended:${ids['suspendu']}:`),
    );
    // Ni demande ni statistique pour un site en pause.
    await e2e
      .http()
      .post('/api/internal/sites/leads')
      .set(INTERNAL_TOKEN_HEADER, DEV_INTERNAL_API_TOKEN)
      .send({
        host: host('suspendu'),
        clientIp: '198.51.100.200',
        name: 'Sophie Lambert',
        phone: '06 45 78 12 90',
        subject: 'Fuite',
        message: 'Fuite sous l’évier',
        isUrgent: false,
      })
      .expect(404);
  });

  it('répond 503 à un contenu publié illisible, sans le servir', async () => {
    await byHost(host('casse')).expect(503);
    // Marqué une minute (pas de lecture en base à chaque vue), jamais mis en cache comme valide.
    expect(await redis.get(SITE_CACHE_KEYS.content(ids['casse'] ?? ''))).toBe('invalid');
    await byHost(host('casse')).expect(503);
  });

  it('met en cache par hôte puis par site, sans requête en base ensuite', async () => {
    await byHost(host('b')).expect(200);
    expect(await redis.get(SITE_CACHE_KEYS.host(host('b')))).toBe(ids['b']);
    const cached = JSON.parse((await redis.get(SITE_CACHE_KEYS.content(ids['b'] ?? ''))) ?? '{}');
    expect(cached.siteId).toBe(ids['b']);

    // Changement en base sans invalidation : l'ancienne version reste servie.
    await e2e.prisma.site.update({ where: { id: ids['b'] }, data: { name: 'Nouveau nom' } });
    const stale = await byHost(host('b')).expect(200);
    expect((stale.body as SiteRenderResponse).name).toBe('Site b');
  });

  it('invalide le cache d’un site et enfile la purge CDN', async () => {
    await cache.invalidate(ids['b'] ?? '');
    const fresh = await byHost(host('b')).expect(200);
    expect((fresh.body as SiteRenderResponse).name).toBe('Nouveau nom');

    const queue = e2e.app.get<Queue>(getQueueToken(QUEUES.sites));
    const jobs = await queue.getJobs(['delayed', 'waiting']);
    expect(jobs.map((job) => job.data)).toContainEqual({ siteId: ids['b'] });
  });

  it('garde les hôtes retirés pour la purge, même si des purges se regroupent', async () => {
    await cache.invalidate(ids['a'] ?? '', ['ancien-a.fr']);
    await cache.invalidate(ids['a'] ?? '');
    expect(await redis.smembers(SITE_CACHE_KEYS.purgeHosts(ids['a'] ?? ''))).toEqual([
      'ancien-a.fr',
    ]);
  });

  it('marque un court instant un site non publié, sans relire la base à chaque vue', async () => {
    await byHost(host('brouillon')).expect(404);
    expect(await redis.get(SITE_CACHE_KEYS.host(host('brouillon')))).toBe(ids['brouillon']);
    expect(await redis.get(SITE_CACHE_KEYS.content(ids['brouillon'] ?? ''))).toBe('none');
    expect(await redis.ttl(SITE_CACHE_KEYS.content(ids['brouillon'] ?? ''))).toBeLessThanOrEqual(
      60,
    );
  });

  it('oublie un hôte inconnu dès que son domaine est ajouté et le site invalidé', async () => {
    const hostname = host('nouveau-domaine');
    await byHost(hostname).expect(404);
    expect(await redis.get(SITE_CACHE_KEYS.host(hostname))).toBe(SITE_CACHE_KEYS.unknownHost);

    await e2e.prisma.domain.create({
      data: { siteId: ids['a'] ?? '', hostname, type: 'CUSTOM', status: 'ACTIVE' },
    });
    await byHost(hostname).expect(404);
    await cache.invalidate(ids['a'] ?? '');
    const response = await byHost(hostname).expect(200);
    expect((response.body as SiteRenderResponse).siteId).toBe(ids['a']);
  });

  it('lit la base si Redis est indisponible (pas d’erreur 500)', async () => {
    redis.disconnect();
    try {
      const response = await byHost(host('a')).expect(200);
      expect((response.body as SiteRenderResponse).siteId).toBe(ids['a']);
    } finally {
      await redis.connect();
    }
  });

  it('n’échoue ni ne bloque l’appelant quand la purge ne peut pas être planifiée', async () => {
    const queue = e2e.app.get<Queue>(getQueueToken(QUEUES.sites));
    const add = vi.spyOn(queue, 'add').mockReturnValue(new Promise<never>(() => undefined));
    const started = Date.now();
    await expect(cache.invalidate(ids['a'] ?? '')).resolves.toBeUndefined();
    expect(Date.now() - started).toBeLessThan(3_000);
    add.mockRestore();
  });
});
