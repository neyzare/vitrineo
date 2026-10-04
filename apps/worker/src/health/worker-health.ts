import type { WorkerHost } from '@nestjs/bullmq';
import type { Job } from 'bullmq';
import { createServer, type Server } from 'node:http';

/** État d'une vérification : `ok` ou la raison de l'échec. */
export interface WorkerHealth {
  healthy: boolean;
  redis: 'ok' | 'down';
  /** Files dont le Worker BullMQ ne tourne pas. */
  stoppedQueues: string[];
}

/**
 * Santé du worker : Redis répond, et chaque Worker BullMQ tourne. Utilisée par le healthcheck
 * Docker (`node -e fetch`) via un petit serveur HTTP interne, jamais exposé.
 */
export async function checkWorkerHealth(
  ping: () => Promise<unknown>,
  hosts: readonly { queue: string; host: WorkerHost }[],
  timeoutMs = 2_000,
): Promise<WorkerHealth> {
  const redis = await Promise.race([
    ping().then(() => 'ok' as const),
    new Promise<'down'>((resolve) => setTimeout(() => resolve('down'), timeoutMs)),
  ]).catch(() => 'down' as const);
  const stoppedQueues = hosts
    .filter(({ host }) => {
      try {
        return !host.worker.isRunning();
      } catch {
        // Worker pas encore initialisé (démarrage) ou fermé.
        return true;
      }
    })
    .map(({ queue }) => queue);
  return { healthy: redis === 'ok' && stoppedQueues.length === 0, redis, stoppedQueues };
}

/** Serveur `GET /health` : 200 si sain, 503 sinon (corps JSON, sans donnée sensible). */
export function startHealthServer(port: number, check: () => Promise<WorkerHealth>): Server {
  const server = createServer((req, res) => {
    if (req.url !== '/health') {
      res.writeHead(404).end();
      return;
    }
    check().then(
      (health) => {
        res
          .writeHead(health.healthy ? 200 : 503, { 'content-type': 'application/json' })
          .end(JSON.stringify(health));
      },
      () => res.writeHead(503).end(),
    );
  });
  // Local seulement : le healthcheck Docker tourne dans le conteneur.
  server.on('error', (error) => {
    console.error(`Sonde de santé du worker indisponible (port ${port}) : ${String(error)}`);
  });
  server.listen(port, '127.0.0.1');
  return server;
}

/** Capture d'une erreur (Sentry.captureException, sans effet si Sentry est désactivé). */
export type CaptureError = (
  error: unknown,
  context: { tags: Record<string, string>; extra: Record<string, unknown> },
) => void;

/**
 * Écouteur `failed` d'un Worker BullMQ : signale à Sentry un job en échec définitif (dernière
 * tentative épuisée), avec la file, le nom et l'identifiant du job, jamais ses données (elles
 * peuvent contenir des informations de prospects).
 */
export function reportFinalFailure(capture: CaptureError, queue: string) {
  return (job: Job | undefined, error: Error): void => {
    const attempts = job?.opts.attempts ?? 1;
    if (job && job.attemptsMade < attempts) return;
    capture(error, {
      tags: { queue, job: job?.name ?? 'inconnu' },
      extra: { jobId: job?.id, attemptsMade: job?.attemptsMade },
    });
  };
}
