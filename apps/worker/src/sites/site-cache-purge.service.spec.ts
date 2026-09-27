import { SITE_CACHE_KEYS } from '@vitrio/server-queues';
import { SiteCachePurgeService } from './site-cache-purge.service';

describe('SiteCachePurgeService', () => {
  it('vide Redis avant de purger le CDN, domaines actuels et hôtes retirés compris', async () => {
    const calls: string[] = [];
    const prisma = {
      domain: {
        findMany: vi.fn().mockResolvedValue([{ hostname: 'a.fr' }, { hostname: 'a.vitrio.fr' }]),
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
        SITE_CACHE_KEYS.host('a.vitrio.fr'),
        SITE_CACHE_KEYS.host('ancien.fr'),
      ].join(',')}`,
      'cdn:a.fr,a.vitrio.fr,ancien.fr',
      'srem:ancien.fr,a.fr',
    ]);
    expect(redis.smembers).toHaveBeenCalledWith(SITE_CACHE_KEYS.purgeHosts('site-1'));
  });

  it('garde les hôtes retirés et ne purge pas le CDN si Redis échoue (nouvelle tentative)', async () => {
    const cdn = { purgeHosts: vi.fn() };
    const service = new SiteCachePurgeService(
      { domain: { findMany: vi.fn().mockResolvedValue([]) } } as never,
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
});
