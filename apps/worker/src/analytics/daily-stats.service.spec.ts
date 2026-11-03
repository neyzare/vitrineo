import type { PrismaService } from '@weboria/server-prisma';
import { DailyStatsService } from './daily-stats.service';

describe('DailyStatsService.aggregateRecent', () => {
  const service = new DailyStatsService({} as PrismaService);
  const days = async (now: string, withYesterday = false) => {
    const aggregate = vi.spyOn(service, 'aggregateDay').mockResolvedValue(1);
    aggregate.mockClear();
    await service.aggregateRecent(new Date(now), withYesterday);
    return aggregate.mock.calls.map(([day]) => day);
  };

  it('recalcule le jour de Paris en cours', async () => {
    expect(await days('2026-09-27T12:05:00Z')).toEqual(['2026-09-27']);
  });

  it('reprend la veille dans l’heure qui suit minuit (Paris) et en rattrapage', async () => {
    // 22 h 30 UTC = 0 h 30 à Paris le 28.
    expect(await days('2026-09-27T22:30:00Z')).toEqual(['2026-09-27', '2026-09-28']);
    expect(await days('2026-09-27T12:05:00Z', true)).toEqual(['2026-09-26', '2026-09-27']);
  });

  it('consolide J-2 et J-1 la nuit', async () => {
    const aggregate = vi.spyOn(service, 'aggregateDay').mockResolvedValue(1);
    aggregate.mockClear();
    await service.consolidate(new Date('2026-09-27T01:15:00Z'));
    expect(aggregate.mock.calls.map(([day]) => day)).toEqual(['2026-09-25', '2026-09-26']);
  });
});
