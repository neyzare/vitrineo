import type { WorkerHost } from '@nestjs/bullmq';
import { checkWorkerHealth, reportFinalFailure } from './worker-health';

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

describe('signalement des échecs de jobs', () => {
  it('ne signale que le dernier échec, sans les données du job', () => {
    const captured: { error: unknown; context: unknown }[] = [];
    const report = reportFinalFailure(
      (error, context) => captured.push({ error, context }),
      'privacy',
    );
    const job = (attemptsMade: number) =>
      ({
        id: 'j1',
        name: 'export-data',
        attemptsMade,
        opts: { attempts: 3 },
        data: { email: 'x' },
      }) as never;

    report(job(1), new Error('tentative 1'));
    expect(captured).toHaveLength(0);
    report(job(3), new Error('définitif'));
    expect(captured).toEqual([
      {
        error: new Error('définitif'),
        context: {
          tags: { queue: 'privacy', job: 'export-data' },
          extra: { jobId: 'j1', attemptsMade: 3 },
        },
      },
    ]);
    expect(JSON.stringify(captured)).not.toContain('email');
  });
});
