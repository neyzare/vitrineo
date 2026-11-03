import { Inject, Injectable, Logger } from '@nestjs/common';
import { ANALYTICS_KEYS, type QueuedAnalyticsEvent } from '@weboria/server-queues';
import type Redis from 'ioredis';
import { REDIS } from '../common/redis.module';

/** Ajoute à droite de la liste tant qu'elle n'a pas atteint la taille maximale. */
const PUSH_BOUNDED = `
if redis.call('LLEN', KEYS[1]) < tonumber(ARGV[1]) then
  return redis.call('RPUSH', KEYS[1], ARGV[2])
end
return -1`;

interface BoundedPush {
  pushBounded(key: string, max: number, value: string): Promise<number>;
}

/**
 * File d'attente des statistiques : une liste Redis que le worker vide par lots vers
 * AnalyticsEvent. Une opération O(1) par événement, rien en mémoire dans l'API (apps sans
 * état) ; si le worker est arrêté longtemps, les événements au-delà de la limite sont perdus
 * plutôt que de saturer Redis.
 */
@Injectable()
export class AnalyticsEventQueue {
  private readonly logger = new Logger(AnalyticsEventQueue.name);
  private warnedFull = false;

  constructor(@Inject(REDIS) private readonly redis: Redis) {
    // Script chargé une fois, appelé ensuite par son empreinte (EVALSHA).
    this.redis.defineCommand('pushBounded', { numberOfKeys: 1, lua: PUSH_BOUNDED });
  }

  async push(event: QueuedAnalyticsEvent): Promise<void> {
    try {
      const length = await (this.redis as Redis & BoundedPush).pushBounded(
        ANALYTICS_KEYS.events,
        ANALYTICS_KEYS.maxBacklog,
        JSON.stringify(event),
      );
      const full = length === -1;
      if (full && !this.warnedFull) {
        this.logger.error('File des statistiques pleine : le worker ne la vide plus.');
      }
      this.warnedFull = full;
    } catch (error) {
      // Statistique perdue : jamais une erreur pour le visiteur.
      this.logger.warn(`Statistique non mise en file : ${String(error)}`);
    }
  }
}
