import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { uuidv7 } from '@weboria/server-crypto';
import type { QueuedAnalyticsEvent } from '@weboria/server-queues';
import {
  classifyTrafficSource,
  type InternalCollectRequest,
  normalizeHostname,
  statPath,
} from '@weboria/shared-types';
import type { ApiEnv } from '../config/env';
import { AnalyticsEventQueue } from './analytics-event-queue';
import { InternalSitesService } from './internal-sites.service';
import { SiteRateLimiter } from './rate-limiter';
import { deviceOf, isBot } from './user-agent';

/**
 * Envois acceptés par minute. Par IP, tous sites confondus : un script qui invente des Host
 * est arrêté avant toute résolution de site. Par site et par IP : une visite normale envoie
 * deux événements par page. Par site : plafond contre un envoi massif réparti.
 */
const LIMITS = { perIp: 600, perSiteIp: 120, perSite: 20_000 } as const;

/**
 * Statistiques anonymes des sites clients : valide, déduit la source, l'appareil et la
 * commune, puis met en file (le worker écrit AnalyticsEvent par lots). Tout ce qui est refusé
 * est ignoré en silence : une statistique n'échoue jamais pour le visiteur.
 *
 * Données personnelles : l'IP ne sert qu'aux compteurs de limitation (empreinte HMAC gardée
 * une minute), le User-Agent qu'au type d'appareil, le référent qu'à la source. Aucun des
 * trois n'est écrit dans l'événement.
 */
@Injectable()
export class SiteAnalyticsService {
  constructor(
    private readonly sites: InternalSitesService,
    private readonly limiter: SiteRateLimiter,
    private readonly queue: AnalyticsEventQueue,
    config: ConfigService<ApiEnv, true>,
  ) {
    this.landing = {
      host: config.get('SITES_BASE_DOMAIN', { infer: true }),
      siteId: config.get('LANDING_SITE_ID', { infer: true }),
    };
  }

  /** Landing (domaine nu) : mesurée dans le site Weboria désigné, s'il est configuré. */
  private readonly landing: { host: string; siteId: string | undefined };

  private async siteIdFor(host: string): Promise<string | null> {
    const siteId = await this.sites.siteIdForHost(host);
    if (siteId || !this.landing.siteId) return siteId;
    return normalizeHostname(host) === this.landing.host ? this.landing.siteId : null;
  }

  async collect(request: InternalCollectRequest, now = new Date()): Promise<void> {
    if (isBot(request.userAgent)) return;
    const ipKey = this.limiter.ipKey(request.clientIp);
    if (!(await this.limiter.allow('collect-ip', ipKey, LIMITS.perIp, 60))) return;

    const siteId = await this.siteIdFor(request.host);
    if (!siteId) return;
    const [siteIp, site] = await Promise.all([
      this.limiter.allow('collect-site-ip', `${siteId}:${ipKey}`, LIMITS.perSiteIp, 60),
      this.limiter.allow('collect-site', siteId, LIMITS.perSite, 60),
    ]);
    if (!siteIp || !site) return;

    await this.queue.push({
      id: uuidv7(now.getTime()),
      siteId,
      type: request.type,
      path: statPath(request.path),
      trafficSource: classifyTrafficSource(
        request.referrer,
        normalizeHostname(request.host) ?? undefined,
      ),
      device: deviceOf(request.userAgent),
      isEntry: request.type === 'PAGE_VIEW' && request.entry === true,
      city: request.type === 'PAGE_VIEW' ? (request.city ?? null) : null,
      engagedSeconds: request.type === 'ENGAGEMENT' ? (request.seconds ?? null) : null,
      ...trackingColumns(request),
      createdAt: now.toISOString(),
    });
  }

  /**
   * Formulaire envoyé : enregistré côté serveur à la création du prospect (plus fiable qu'un
   * signal du navigateur). Le site est celui du prospect, déjà résolu depuis le Host. L'heure
   * est arrondie à l'heure pleine : l'événement ne peut pas être rapproché du prospect
   * (nominatif) par son horodatage pour lui rattacher un appareil.
   */
  async formSubmitted(
    siteId: string,
    request: { host: string; landingPath?: string; referrer?: string; userAgent?: string },
    now = new Date(),
  ): Promise<void> {
    const hour = new Date(Math.floor(now.getTime() / 3_600_000) * 3_600_000);
    const event: QueuedAnalyticsEvent = {
      id: uuidv7(hour.getTime()),
      siteId,
      type: 'FORM_SUBMIT',
      path: statPath(request.landingPath ?? '/'),
      trafficSource: classifyTrafficSource(
        request.referrer,
        normalizeHostname(request.host) ?? undefined,
      ),
      device: deviceOf(request.userAgent),
      isEntry: false,
      city: null,
      engagedSeconds: null,
      createdAt: hour.toISOString(),
    };
    await this.queue.push(event);
  }
}

/**
 * Mesure avancée (visiteur ayant accepté dans le bandeau) : identifiants, `null` sinon. La
 * campagne (mesure exemptée) n'est gardée que sur la page d'entrée : elle compte des visites.
 */
function trackingColumns({ tracking: sent, type, entry, ...utm }: InternalCollectRequest) {
  const isEntry = type === 'PAGE_VIEW' && entry === true;
  // Un choix du bandeau n'est jamais rattaché à un visiteur (preuve agrégée seulement).
  const tracking = type === 'CONSENT_ACCEPT' || type === 'CONSENT_REFUSE' ? undefined : sent;
  return {
    visitorId: tracking?.visitorId ?? null,
    sessionId: tracking?.sessionId ?? null,
    isNewVisitor: tracking && type === 'PAGE_VIEW' ? tracking.newVisitor === true : null,
    utmSource: (isEntry && utm.utmSource) || null,
    utmMedium: (isEntry && utm.utmMedium) || null,
    utmCampaign: (isEntry && utm.utmCampaign) || null,
  };
}
