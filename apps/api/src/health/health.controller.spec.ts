import { ServiceUnavailableException } from '@nestjs/common';
import type { PrismaService } from '@weboria/server-prisma';
import type Redis from 'ioredis';
import { HealthController } from './health.controller';

function controller(database: () => Promise<unknown>, redis: () => Promise<unknown>) {
  return new HealthController(
    { $queryRaw: () => database() } as unknown as PrismaService,
    { ping: () => redis() } as unknown as Redis,
  );
}

describe('HealthController', () => {
  it('répond ok sans toucher à la base (sonde de vie)', () => {
    const fail = () => Promise.reject(new Error('panne'));
    expect(controller(fail, fail).check()).toMatchObject({ status: 'ok' });
  });

  it('est prêt quand la base et Redis répondent', async () => {
    const ok = () => Promise.resolve(1);
    await expect(controller(ok, ok).ready()).resolves.toEqual({
      status: 'ok',
      database: 'ok',
      redis: 'ok',
    });
  });

  it('signale la dépendance en panne (503)', async () => {
    const ready = controller(
      () => Promise.reject(new Error('base injoignable')),
      () => Promise.resolve('PONG'),
    ).ready();
    await expect(ready).rejects.toBeInstanceOf(ServiceUnavailableException);
    await ready.catch((error: ServiceUnavailableException) =>
      expect(error.getResponse()).toEqual({ status: 'unavailable', database: 'down', redis: 'ok' }),
    );
  });
});
