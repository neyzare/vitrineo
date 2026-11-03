import type { ConfigService } from '@nestjs/config';
import type { PrismaService } from '@weboria/server-prisma';
import type { WorkerEnv } from '../config/env';
import { AccessRevokedError, SearchConsoleSyncService } from './search-console-sync.service';

const config = { get: () => undefined } as unknown as ConfigService<WorkerEnv, true>;

describe('SearchConsoleSyncService.fetchRows', () => {
  const service = new SearchConsoleSyncService({} as PrismaService, config);

  it('lit toutes les pages de résultats', async () => {
    const page = (count: number) =>
      new Response(
        JSON.stringify({
          rows: Array.from({ length: count }, (_, i) => ({
            keys: ['2026-09-20', `recherche ${i}`],
            impressions: 10,
            clicks: 1,
            position: 3.4,
          })),
        }),
      );
    const fetcher = vi.fn().mockResolvedValueOnce(page(25_000)).mockResolvedValueOnce(page(3));
    const rows = await service.fetchRows(
      'sc-domain:a.fr',
      'jeton',
      '2026-09-20',
      '2026-09-24',
      fetcher,
    );
    expect(rows).toHaveLength(25_003);
    expect(fetcher).toHaveBeenCalledTimes(2);
    expect(fetcher.mock.calls[0]?.[0]).toContain('sc-domain%3Aa.fr');
    expect(rows[0]).toEqual({
      date: '2026-09-20',
      query: 'recherche 0',
      impressions: 10,
      clicks: 1,
      position: 3.4,
    });
  });

  it('signale un accès retiré', async () => {
    const fetcher = vi.fn().mockResolvedValue(new Response('{}', { status: 403 }));
    await expect(
      service.fetchRows('sc-domain:a.fr', 'jeton', '2026-09-20', '2026-09-24', fetcher),
    ).rejects.toBeInstanceOf(AccessRevokedError);
  });

  it('est désactivée sans identifiants Google', () => {
    expect(service.enabled).toBe(false);
  });
});
