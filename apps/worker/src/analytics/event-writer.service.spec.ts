import type { PrismaService } from '@weboria/server-prisma';
import { ANALYTICS_KEYS } from '@weboria/server-queues';
import type Redis from 'ioredis';
import { EventWriterService, parseEvent } from './event-writer.service';
import type { PartitionsService } from './partitions.service';

const event = (overrides: Record<string, unknown> = {}) =>
  JSON.stringify({
    id: '01921234-5678-7abc-8def-0123456789ab',
    siteId: '01921234-0000-7abc-8def-0123456789ab',
    type: 'PAGE_VIEW',
    path: '/',
    trafficSource: 'DIRECT',
    device: 'MOBILE',
    isEntry: true,
    city: null,
    engagedSeconds: null,
    createdAt: '2026-09-27T10:00:00.000Z',
    ...overrides,
  });

/** Redis minimal en mémoire : liste, verrou, compteurs. */
function fakeRedis(list: string[]) {
  const values = new Map<string, string>();
  const dead: string[] = [];
  const redis = {
    list,
    dead,
    set: vi.fn(async (key: string, value: string) => {
      if (values.has(key)) return null;
      values.set(key, value);
      return 'OK';
    }),
    eval: vi.fn(async (script: string, _keys: number, ...args: unknown[]) => {
      if (script.includes('LTRIM')) {
        if (values.get(ANALYTICS_KEYS.drainLock) !== args[2]) return 0;
        list.splice(0, Number(args[3]));
        return 1;
      }
      return values.delete(ANALYTICS_KEYS.drainLock) ? 1 : 0;
    }),
    lrange: vi.fn(async (_key: string, start: number, stop: number) => list.slice(start, stop + 1)),
    ltrim: vi.fn(async (_key: string, start: number) => void list.splice(0, start)),
    del: vi.fn(async () => 1),
    incr: vi.fn(async () => 99),
    multi: vi.fn(() => {
      const chain = {
        rpush: (_key: string, ...raw: string[]) => (dead.push(...raw), chain),
        ltrim: () => chain,
        del: () => chain,
        exec: async () => [],
      };
      return chain;
    }),
  };
  return redis;
}

describe('parseEvent', () => {
  it('accepte un événement valide et refuse le reste', () => {
    expect(parseEvent(event())).not.toBeNull();
    expect(parseEvent('pas du json')).toBeNull();
    expect(parseEvent(event({ type: 'DROP TABLE' }))).toBeNull();
    expect(parseEvent(event({ siteId: 'x' }))).toBeNull();
    expect(parseEvent(event({ engagedSeconds: 99_999 }))).toBeNull();
    expect(parseEvent(event({ createdAt: 'hier' }))).toBeNull();
  });
});

describe('EventWriterService.drain', () => {
  const partitions = { ensure: vi.fn() } as unknown as PartitionsService;

  it('écrit la file par lots puis la vide, sans les événements invalides', async () => {
    const redis = fakeRedis([event(), 'invalide', event({ type: 'CALL_CLICK' })]);
    const prisma = { $executeRaw: vi.fn().mockResolvedValue(2) } as unknown as PrismaService;
    const writer = new EventWriterService(prisma, redis as unknown as Redis, partitions);

    expect(await writer.drain()).toBe(2);
    expect(redis.list).toHaveLength(0);
    expect(prisma.$executeRaw).toHaveBeenCalledTimes(1);
  });

  it('garde le lot en tête quand l’écriture échoue, puis le met de côté', async () => {
    const redis = fakeRedis([event()]);
    redis.incr.mockResolvedValueOnce(1);
    const prisma = {
      $executeRaw: vi.fn().mockRejectedValue(new Error('invalid input value for enum')),
    } as unknown as PrismaService;
    const writer = new EventWriterService(prisma, redis as unknown as Redis, partitions);

    await writer.drain();
    expect(redis.list).toHaveLength(1);

    // Échecs répétés : le lot ne bloque plus la file.
    await writer.drain();
    expect(redis.list).toHaveLength(0);
    expect(redis.dead).toHaveLength(1);
  });

  it('ne met jamais de côté pendant une panne de base', async () => {
    const redis = fakeRedis([event()]);
    const prisma = {
      $executeRaw: vi.fn().mockRejectedValue(new Error("Can't reach database server")),
    } as unknown as PrismaService;
    const writer = new EventWriterService(prisma, redis as unknown as Redis, partitions);
    await writer.drain();
    await writer.drain();
    expect(redis.list).toHaveLength(1);
    expect(redis.dead).toHaveLength(0);
    expect(redis.incr).not.toHaveBeenCalled();
  });

  it('ne retire rien si le verrou a expiré entre-temps', async () => {
    const redis = fakeRedis([event()]);
    const prisma = {
      $executeRaw: vi.fn(async () => {
        // Un autre worker a pris le verrou pendant l'écriture.
        await redis.eval('DEL', 1);
        await redis.set(ANALYTICS_KEYS.drainLock, 'autre');
        return 1;
      }),
    } as unknown as PrismaService;
    const writer = new EventWriterService(prisma, redis as unknown as Redis, partitions);
    await writer.drain();
    expect(redis.list).toHaveLength(1);
  });

  it('ne fait rien si un autre worker tient le verrou', async () => {
    const redis = fakeRedis([event()]);
    redis.set.mockResolvedValueOnce(null);
    const prisma = { $executeRaw: vi.fn() } as unknown as PrismaService;
    const writer = new EventWriterService(prisma, redis as unknown as Redis, partitions);
    expect(await writer.drain()).toBe(0);
    expect(prisma.$executeRaw).not.toHaveBeenCalled();
  });
});
