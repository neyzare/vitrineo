import { SITE_CACHE_KEYS } from '@weboria/server-queues';
import { SiteCachePurgeService } from './site-cache-purge.service';

describe('SiteCachePurgeService', () => {
  it('vide Redis avant de purger le CDN, domaines actuels et hôtes retirés compris', async () => {
    const calls: string[] = [];
    const prisma = {
      site: {
        findUnique: vi.fn().mockResolvedValue({ cachePurgePendingSince: null }),
        updateMany: vi.fn(),
      },
      domain: {
        findMany: vi.fn().mockResolvedValue([{ hostname: 'a.fr' }, { hostname: 'a.weboria.fr' }]),
      },
    };
    const redis = {
      smembers: vi.fn().mockResolvedValue(['ancien.fr', 'a.fr']),
      del: vi.fn(async (...keys: string[]) => {
        calls.push(`redis:${keys.join(',')}`);
        return keys.length;
      }),
      srem: vi.fn(async (_key: string, ...members: string[]) => {
        calls.push(`srem:${members.join(',')}`);
        return members.length;
      }),
    };
    const cdn = {
      purgeHosts: vi.fn(async (hosts: readonly string[]) => {
        calls.push(`cdn:${hosts.join(',')}`);
      }),
    };
    const service = new SiteCachePurgeService(prisma as never, redis as never, cdn);

    await service.purge({ siteId: 'site-1' });

    expect(prisma.domain.findMany).toHaveBeenCalledWith({
      where: { siteId: 'site-1' },
      select: { hostname: true },
    });
    expect(calls).toEqual([
      `redis:${[
        SITE_CACHE_KEYS.content('site-1'),
        SITE_CACHE_KEYS.host('a.fr'),
        SITE_CACHE_KEYS.host('a.weboria.fr'),
        SITE_CACHE_KEYS.host('ancien.fr'),
      ].join(',')}`,
      'cdn:a.fr,a.weboria.fr,ancien.fr',
      'srem:ancien.fr,a.fr',
    ]);
    expect(redis.smembers).toHaveBeenCalledWith(SITE_CACHE_KEYS.purgeHosts('site-1'));
  });

  it('garde les hôtes retirés et ne purge pas le CDN si Redis échoue (nouvelle tentative)', async () => {
    const cdn = { purgeHosts: vi.fn() };
    const service = new SiteCachePurgeService(
      {
        site: {
          findUnique: vi.fn().mockResolvedValue({ cachePurgePendingSince: new Date() }),
          updateMany: vi.fn(),
        },
        domain: { findMany: vi.fn().mockResolvedValue([]) },
      } as never,
      {
        smembers: vi.fn().mockResolvedValue(['ancien.fr']),
        del: vi.fn().mockRejectedValue(new Error('Redis coupé')),
        srem: vi.fn(),
      } as never,
      cdn,
    );
    await expect(service.purge({ siteId: 'site-1' })).rejects.toThrow('Redis coupé');
    expect(cdn.purgeHosts).not.toHaveBeenCalled();
  });

  it('confirme la purge demandée (outbox) seulement si aucune publication n’a suivi', async () => {
    const requestedAt = new Date('2026-09-27T10:00:00Z');
    const prisma = {
      site: {
        findUnique: vi.fn().mockResolvedValue({ cachePurgePendingSince: requestedAt }),
        updateMany: vi.fn().mockResolvedValue({ count: 1 }),
      },
      domain: { findMany: vi.fn().mockResolvedValue([{ hostname: 'a.fr' }]) },
    };
    const redis = { smembers: vi.fn().mockResolvedValue([]), del: vi.fn(), srem: vi.fn() };
    const service = new SiteCachePurgeService(prisma as never, redis as never, {
      purgeHosts: vi.fn(),
    });

    await service.purge({ siteId: 'site-1' });

    // Condition sur la date lue : une publication plus récente garde sa demande en attente.
    expect(prisma.site.updateMany).toHaveBeenCalledWith({
      where: { id: 'site-1', cachePurgePendingSince: requestedAt },
      data: { cachePurgePendingSince: null },
    });
  });

  it('liste les purges en attente depuis plus que le délai de grâce', async () => {
    const findMany = vi.fn().mockResolvedValue([{ id: 'site-1' }]);
    const service = new SiteCachePurgeService({ site: { findMany } } as never, {} as never, {
      purgeHosts: vi.fn(),
    });
    const before = Date.now();

    await expect(service.pendingSites(30_000)).resolves.toEqual(['site-1']);
    const where = findMany.mock.calls[0]?.[0].where.cachePurgePendingSince.lt as Date;
    expect(where.getTime()).toBeLessThanOrEqual(before - 30_000 + 50);
  });
});
