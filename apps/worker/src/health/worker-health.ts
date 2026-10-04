import type { WorkerHost } from '@nestjs/bullmq';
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
  server.listen(port);
  return server;
}
