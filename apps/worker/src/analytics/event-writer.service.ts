import { Inject, Injectable, Logger } from '@nestjs/common';
import { Prisma, PrismaService } from '@weboria/server-prisma';
import { ANALYTICS_KEYS, type QueuedAnalyticsEvent } from '@weboria/server-queues';
import {
  ANALYTICS_EVENT_TYPES,
  ANALYTICS_LIMITS,
  DEVICE_TYPES,
  TRACKING_ID,
  TRAFFIC_SOURCES,
} from '@weboria/shared-types';
import { randomUUID } from 'node:crypto';
import type Redis from 'ioredis';
import { WORKER_REDIS } from '../sites/site-cache-purge.service';
import { PartitionsService } from './partitions.service';

const BATCH_SIZE = 500;
/** Lots écrits par passage au plus (le passage suivant a lieu 5 s plus tard). */
const MAX_BATCHES = 40;
const LOCK_TTL_MS = 60_000;
/** Échecs d'écriture d'un même lot avant sa mise à l'écart (il ne bloque plus la file). */
const MAX_FAILURES = 5;
const DEAD_LETTER = 'analytics:events:dead';
const DEAD_LETTER_MAX = 10_000;

/**
 * Retire le lot écrit de la tête de liste seulement si ce worker tient encore le verrou, et
 * le prolonge : un verrou expiré (base lente) ne fait jamais retirer des événements lus par
 * un autre worker. Renvoie 0 si le verrou a été perdu.
 */
const TRIM_IF_LOCKED = `
if redis.call('GET', KEYS[2]) ~= ARGV[1] then return 0 end
redis.call('LTRIM', KEYS[1], tonumber(ARGV[2]), -1)
redis.call('PEXPIRE', KEYS[2], tonumber(ARGV[3]))
return 1`;

const RELEASE_LOCK = `
if redis.call('GET', KEYS[1]) == ARGV[1] then return redis.call('DEL', KEYS[1]) end
return 0`;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Vide la file Redis des statistiques vers AnalyticsEvent, par lots. Un seul worker à la fois
 * (verrou Redis). Au moins une fois : un lot n'est retiré de la liste qu'après son écriture,
 * et réécrire un lot ne crée pas de doublon (identifiants fixés par l'API, ON CONFLICT).
 * Les événements d'un site supprimé entre-temps sont simplement ignorés (jointure sur Site).
 */
@Injectable()
export class EventWriterService {
  private readonly logger = new Logger(EventWriterService.name);

  constructor(
    private readonly prisma: PrismaService,
    @Inject(WORKER_REDIS) private readonly redis: Redis,
    private readonly partitions: PartitionsService,
  ) {}

  /** Nombre d'événements écrits pendant ce passage. */
  async drain(): Promise<number> {
    const token = randomUUID();
    const locked = await this.redis.set(ANALYTICS_KEYS.drainLock, token, 'PX', LOCK_TTL_MS, 'NX');
    if (!locked) return 0;
    let written = 0;
    try {
      for (let batch = 0; batch < MAX_BATCHES; batch++) {
        const raw = await this.redis.lrange(ANALYTICS_KEYS.events, 0, BATCH_SIZE - 1);
        if (raw.length === 0) break;
        const events = raw.map(parseEvent).filter((event) => event !== null);
        if (!(await this.writeOrSetAside(raw, events))) break;
        const trimmed = await this.redis.eval(
          TRIM_IF_LOCKED,
          2,
          ANALYTICS_KEYS.events,
          ANALYTICS_KEYS.drainLock,
          token,
          raw.length,
          LOCK_TTL_MS,
        );
        // Verrou perdu : un autre worker a repris la tête de liste (lot réécrit sans doublon).
        if (trimmed !== 1) break;
        written += events.length;
        if (raw.length < BATCH_SIZE) break;
      }
    } finally {
      await this.redis.eval(RELEASE_LOCK, 1, ANALYTICS_KEYS.drainLock, token);
    }
    return written;
  }

  /**
   * Écrit le lot. En cas d'échec, `false` (le lot reste en tête pour le passage suivant) ;
   * après plusieurs échecs, il est mis de côté pour ne pas bloquer les statistiques de tous
   * les sites, et `true`.
   */
  private async writeOrSetAside(raw: string[], events: QueuedAnalyticsEvent[]): Promise<boolean> {
    try {
      await this.write(events);
      await this.redis.del(`${DEAD_LETTER}:failures`);
      return true;
    } catch (error) {
      if (isMissingPartition(error)) await this.partitions.ensure();
      // Base indisponible : le lot attend en tête, sans jamais être mis de côté.
      if (isConnectionError(error)) {
        this.logger.warn(`Base indisponible, statistiques en attente : ${String(error)}`);
        return false;
      }
      const failures = await this.redis.incr(`${DEAD_LETTER}:failures`);
      this.logger.error(`Écriture des statistiques (échec ${failures}) : ${String(error)}`);
      if (failures < MAX_FAILURES) return false;
      await this.redis
        .multi()
        .rpush(DEAD_LETTER, ...raw)
        .ltrim(DEAD_LETTER, -DEAD_LETTER_MAX, -1)
        .del(`${DEAD_LETTER}:failures`)
        .exec();
      this.logger.error(`${raw.length} statistiques mises de côté dans ${DEAD_LETTER}.`);
      return true;
    }
  }

  async write(events: readonly QueuedAnalyticsEvent[]): Promise<void> {
    if (events.length === 0) return;
    await this.prisma.$executeRaw(Prisma.sql`
      INSERT INTO "AnalyticsEvent"
        ("id", "siteId", "type", "path", "trafficSource", "device", "isEntry", "city",
         "engagedSeconds", "visitorId", "sessionId", "isNewVisitor", "utmSource", "utmMedium",
         "utmCampaign", "createdAt")
      SELECT e."id", e."siteId", e."type"::"AnalyticsEventType", e."path",
             e."trafficSource"::"TrafficSource", e."device"::"DeviceType", e."isEntry", e."city",
             e."engagedSeconds", e."visitorId", e."sessionId", e."isNewVisitor", e."utmSource",
             e."utmMedium", e."utmCampaign", e."createdAt"
      FROM jsonb_to_recordset(${JSON.stringify(events)}::jsonb) AS e(
        "id" uuid, "siteId" uuid, "type" text, "path" text, "trafficSource" text,
        "device" text, "isEntry" boolean, "city" text, "engagedSeconds" int,
        "visitorId" text, "sessionId" text, "isNewVisitor" boolean, "utmSource" text,
        "utmMedium" text, "utmCampaign" text, "createdAt" timestamp(3)
      )
      JOIN "Site" s ON s."id" = e."siteId"
      ON CONFLICT DO NOTHING
    `);
  }
}

/** Événement de la file, revalidé (la liste Redis n'est pas une source de confiance). */
export function parseEvent(raw: string): QueuedAnalyticsEvent | null {
  let value: unknown;
  try {
    value = JSON.parse(raw);
  } catch {
    return null;
  }
  if (!value || typeof value !== 'object') return null;
  const event = value as Record<string, unknown>;
  const text = (key: string, max: number) =>
    typeof event[key] === 'string' && (event[key] as string).length <= max;
  const oneOf = (key: string, values: readonly string[]) =>
    typeof event[key] === 'string' && values.includes(event[key] as string);
  const seconds = event['engagedSeconds'];
  // Mesure avancée : champs absents (événement mis en file avant) ou nuls acceptés.
  const optional = (key: string, check: (value: unknown) => boolean) =>
    event[key] === undefined || event[key] === null || check(event[key]);
  const trackingId = (value: unknown) => typeof value === 'string' && TRACKING_ID.test(value);
  const campaign = (value: unknown) =>
    typeof value === 'string' && value.length <= ANALYTICS_LIMITS.campaign;
  const valid =
    text('id', 36) &&
    UUID.test(event['id'] as string) &&
    text('siteId', 36) &&
    UUID.test(event['siteId'] as string) &&
    oneOf('type', ANALYTICS_EVENT_TYPES) &&
    oneOf('trafficSource', TRAFFIC_SOURCES) &&
    oneOf('device', DEVICE_TYPES) &&
    text('path', ANALYTICS_LIMITS.path) &&
    typeof event['isEntry'] === 'boolean' &&
    (event['city'] === null || text('city', ANALYTICS_LIMITS.city)) &&
    (seconds === null ||
      (Number.isInteger(seconds) &&
        (seconds as number) >= 1 &&
        (seconds as number) <= ANALYTICS_LIMITS.engagedSecondsMax)) &&
    optional('visitorId', trackingId) &&
    optional('sessionId', trackingId) &&
    optional('isNewVisitor', (value) => typeof value === 'boolean') &&
    optional('utmSource', campaign) &&
    optional('utmMedium', campaign) &&
    optional('utmCampaign', campaign) &&
    typeof event['createdAt'] === 'string' &&
    !Number.isNaN(Date.parse(event['createdAt']));
  return valid ? (event as unknown as QueuedAnalyticsEvent) : null;
}

/** Panne de connexion (Prisma P1001, P1002, P1008, P1017, réseau), pas une erreur de données. */
export function isConnectionError(error: unknown): boolean {
  const code = (error as { code?: unknown })?.code;
  if (typeof code === 'string' && /^P10(0[128]|17)$/.test(code)) return true;
  return /ECONNREFUSED|ECONNRESET|ETIMEDOUT|Can't reach database|Connection terminated|connection.*closed/i.test(
    String(error),
  );
}

function isMissingPartition(error: unknown): boolean {
  return /no partition of relation/i.test(String(error));
}
