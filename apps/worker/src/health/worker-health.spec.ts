import type { WorkerHost } from '@nestjs/bullmq';
import { checkWorkerHealth } from './worker-health';

const host = (running: boolean | 'absent') =>
  ({
    get worker() {
      if (running === 'absent') throw new Error('Worker not initialized');
      return { isRunning: () => running };
    },
  }) as unknown as WorkerHost;

describe('santé du worker', () => {
  it('est sain quand Redis répond et que toutes les files tournent', async () => {
    const health = await checkWorkerHealth(
      () => Promise.resolve('PONG'),
      [{ queue: 'notifications', host: host(true) }],
    );
    expect(health).toEqual({ healthy: true, redis: 'ok', stoppedQueues: [] });
  });

  it('signale Redis injoignable et les files arrêtées ou absentes', async () => {
    const health = await checkWorkerHealth(
      () => Promise.reject(new Error('ECONNREFUSED')),
      [
        { queue: 'notifications', host: host(true) },
        { queue: 'reports', host: host(false) },
        { queue: 'privacy', host: host('absent') },
      ],
    );
    expect(health).toEqual({
      healthy: false,
      redis: 'down',
      stoppedQueues: ['reports', 'privacy'],
    });
  });

  it('considère Redis en panne au-delà du délai', async () => {
    const health = await checkWorkerHealth(() => new Promise(() => undefined), [], 10);
    expect(health.redis).toBe('down');
  });
});
