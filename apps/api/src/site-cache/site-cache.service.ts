import { InjectQueue } from '@nestjs/bullmq';
import { Inject, Injectable, Logger } from '@nestjs/common';
import { PrismaService } from '@weboria/server-prisma';
import {
  type PurgeSiteCacheJob,
  purgeSiteCacheOptions,
  QUEUES,
  SITE_CACHE_KEYS,
  SITE_JOBS,
} from '@weboria/server-queues';
import type { SiteRenderResponse } from '@weboria/shared-types';
import type { Queue } from 'bullmq';
import type Redis from 'ioredis';
import { REDIS } from '../common/redis.module';

/** Durée de vie de la correspondance hôte → site (courte : couvre un domaine retiré). */
const HOST_TTL_SECONDS = 10 * 60;
/**
 * Valeur en cache d'un hôte dont le site est en pause : `suspended:<siteId>:<nom>`. Le nom y
 * est gardé : la page d'indisponibilité ne coûte aucune requête en base.
 */
const SUSPENDED_PREFIX = 'suspended:';

/** Site servi pour un hôte ; `suspended` : en pause (page d'indisponibilité, avec son nom). */
export type HostSite =
  { siteId: string; suspended: false } | { siteId: string; suspended: true; name: string };
/** Hôte inconnu : court, pour qu'un domaine tout juste activé réponde vite. */
const UNKNOWN_HOST_TTL_SECONDS = 60;
/** Contenu publié : invalidé à chaque changement, la durée n'est qu'un filet. */
const CONTENT_TTL_SECONDS = 60 * 60;
/** Mise en file de la purge : au-delà, on abandonne (Redis indisponible). */
const ENQUEUE_TIMEOUT_MS = 2_000;

/**
 * Cache Redis du rendu des sites (skill multi-tenant-securite : une entrée par hôte ou par
 * site, jamais partagée). Il ne fait jamais échouer une requête : Redis indisponible, on lit
 * la base (fail-open).
 *
 * À appeler après chaque changement visible sur un site, APRÈS le commit de la transaction :
 * - publication d'une version du contenu (étape 09) ;
 * - nom, style ou couleur principale du site (étape 09 et paramètres) ;
 * - statut du site (suspension pour impayé à l'étape 11, fermeture) et suppression du site
 *   (étape 14, en passant ses hôtes dans `hostnames`, les domaines partant avec lui) ;
 * - ajout, activation, changement de domaine principal ou suppression d'un domaine (étape 12),
 *   en passant les hôtes retirés dans `hostnames`.
 *
 * Ne lève jamais d'erreur liée au cache : l'appelant a déjà enregistré son changement.
 */
@Injectable()
export class SiteCacheService {
  private readonly logger = new Logger(SiteCacheService.name);

  constructor(
    @Inject(REDIS) private readonly redis: Redis,
    private readonly prisma: PrismaService,
    @InjectQueue(QUEUES.sites) private readonly queue: Queue<PurgeSiteCacheJob>,
  ) {}

  /**
   * `undefined` : absent ou Redis indisponible ; `null` : hôte connu comme inconnu. Un site en
   * pause reste résolu (`suspended`) : sa page d'indisponibilité n'est pas une 404.
   */
  async getHostSite(hostname: string): Promise<HostSite | null | undefined> {
    const value = await this.safely(() => this.redis.get(SITE_CACHE_KEYS.host(hostname)));
    if (value === undefined || value === null) return undefined;
    if (value === SITE_CACHE_KEYS.unknownHost) return null;
    if (!value.startsWith(SUSPENDED_PREFIX)) return { siteId: value, suspended: false };
    const rest = value.slice(SUSPENDED_PREFIX.length);
    const separator = rest.indexOf(':');
    return separator === -1
      ? { siteId: rest, suspended: true, name: '' }
      : { siteId: rest.slice(0, separator), suspended: true, name: rest.slice(separator + 1) };
  }

  async setHostSite(hostname: string, site: HostSite | null): Promise<void> {
    const value = !site
      ? SITE_CACHE_KEYS.unknownHost
      : site.suspended
        ? `${SUSPENDED_PREFIX}${site.siteId}:${site.name}`
        : site.siteId;
    await this.safely(() =>
      this.redis.set(
        SITE_CACHE_KEYS.host(hostname),
        value,
        'EX',
        site ? HOST_TTL_SECONDS : UNKNOWN_HOST_TTL_SECONDS,
      ),
    );
  }

  /**
   * Contenu publié en cache ; `none` : site à ne pas servir (non publié, suspendu) ;
   * `invalid` : contenu illisible. Les deux marqueurs durent une minute.
   */
  async getContent(siteId: string): Promise<SiteRenderResponse | 'none' | 'invalid' | undefined> {
    const value = await this.safely(() => this.redis.get(SITE_CACHE_KEYS.content(siteId)));
    if (!value) return undefined;
    if (value === 'none' || value === 'invalid') return value;
    try {
      const parsed = JSON.parse(value) as SiteRenderResponse;
      // Garde-fou : une entrée ne sert que le site dont elle porte l'identifiant.
      return parsed.siteId === siteId ? parsed : undefined;
    } catch {
      return undefined;
    }
  }

  async setContent(site: SiteRenderResponse): Promise<void> {
    await this.safely(() =>
      this.redis.set(
        SITE_CACHE_KEYS.content(site.siteId),
        JSON.stringify(site),
        'EX',
        CONTENT_TTL_SECONDS,
      ),
    );
  }

  async markContent(siteId: string, marker: 'none' | 'invalid'): Promise<void> {
    await this.safely(() =>
      this.redis.set(SITE_CACHE_KEYS.content(siteId), marker, 'EX', UNKNOWN_HOST_TTL_SECONDS),
    );
  }

  /**
   * Invalide le cache d'un site. Suppression immédiate des clés Redis (au mieux), puis job
   * `purge-cache` qui la refait et purge le CDN : c'est lui qui garantit l'ordre et les
   * nouvelles tentatives.
   */
  async invalidate(siteId: string, hostnames: string[] = []): Promise<void> {
    const domains = await this.prisma.domain.findMany({
      where: { siteId },
      select: { hostname: true },
    });
    const keys = [
      SITE_CACHE_KEYS.content(siteId),
      ...[...domains.map((domain) => domain.hostname), ...hostnames].map(SITE_CACHE_KEYS.host),
    ];
    await this.safely(() => this.redis.del(...keys));
    // Hôtes retirés : dans un ensemble Redis que le worker vide après la purge. Le job étant
    // regroupé (et remplacé) par site, ses données ne peuvent pas les transporter.
    if (hostnames.length) {
      await this.safely(() => this.redis.sadd(SITE_CACHE_KEYS.purgeHosts(siteId), ...hostnames));
    }
    // Ne bloque jamais l'appelant (le changement est déjà enregistré en base) : si Redis est
    // indisponible, la purge est perdue et les caches expirent d'eux-mêmes (1 h côté Redis,
    // 24 h côté CDN). Pour une publication, l'outbox `Site.cachePurgePendingSince` la rattrape.
    try {
      await withTimeout(
        this.queue.add(SITE_JOBS.purgeCache, { siteId }, purgeSiteCacheOptions(siteId)),
        ENQUEUE_TIMEOUT_MS,
      );
    } catch (error) {
      this.logger.error(`Purge du cache du site ${siteId} non planifiée : ${String(error)}`);
    }
  }

  private async safely<T>(operation: () => Promise<T>): Promise<T | undefined> {
    try {
      return await operation();
    } catch (error) {
      this.logger.warn(`Cache Redis indisponible, lecture en base : ${String(error)}`);
      return undefined;
    }
  }
}

function withTimeout<T>(promise: Promise<T>, ms: number): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(`délai de ${ms} ms dépassé`)), ms);
    promise.then(
      (value) => {
        clearTimeout(timer);
        resolve(value);
      },
      (error: unknown) => {
        clearTimeout(timer);
        reject(error);
      },
    );
  });
}
