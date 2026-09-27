import { InjectQueue } from '@nestjs/bullmq';
import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PrismaService } from '@vitrio/server-prisma';
import { leadJobId, type LeadReceivedJob, NOTIFICATION_JOBS, QUEUES } from '@vitrio/server-queues';
import {
  classifyTrafficSource,
  type InternalLeadRequest,
  type InternalSiteEventRequest,
  LEAD_FORM_LIMITS,
} from '@vitrio/shared-types';
import type { Queue } from 'bullmq';
import type { ApiEnv } from '../config/env';
import { InternalSitesService } from './internal-sites.service';
import { SiteRateLimiter } from './rate-limiter';
import { TurnstileService } from './turnstile.service';

/** Fenêtre de la limite par IP du formulaire. */
const FORM_WINDOW_SECONDS = 10 * 60;
/** Demandes acceptées par site et par heure (protège la boîte de l'artisan d'un envoi massif). */
const FORM_LIMIT_PER_SITE = 60;
/** Clics enregistrés par IP et par minute. */
const EVENTS_LIMIT_PER_IP = 30;

/**
 * Demandes et clics venant des sites clients. Le site est résolu depuis le Host (site publié
 * et actif seulement), jamais depuis un champ du formulaire.
 */
@Injectable()
export class SiteLeadsService {
  private readonly logger = new Logger(SiteLeadsService.name);
  private readonly limitPerIp: number;

  constructor(
    private readonly prisma: PrismaService,
    private readonly sites: InternalSitesService,
    private readonly limiter: SiteRateLimiter,
    private readonly turnstile: TurnstileService,
    @InjectQueue(QUEUES.notifications) private readonly notifications: Queue<LeadReceivedJob>,
    config: ConfigService<ApiEnv, true>,
  ) {
    this.limitPerIp = config.get('LEAD_FORM_LIMIT_PER_IP', { infer: true });
  }

  /** Crée le prospect (canal formulaire de devis) et met en file les notifications. */
  async createLead(request: InternalLeadRequest, now = new Date()): Promise<void> {
    const site = await this.sites.byHost(request.host);
    // Par site et par IP : un nœud de CDN partagé ne bloque pas les visiteurs des autres sites.
    await this.limiter.hit(
      'lead-ip',
      `${site.siteId}:${this.limiter.ipKey(request.clientIp)}`,
      this.limitPerIp,
      FORM_WINDOW_SECONDS,
    );
    await this.turnstile.verify(request.turnstileToken, request.clientIp, request.host);
    // Quota du site compté seulement après Turnstile : des envois refusés ne le consomment pas
    // (sinon n'importe qui pourrait couper le formulaire d'un artisan).
    await this.limiter.hit(
      'lead-site',
      site.siteId,
      FORM_LIMIT_PER_SITE,
      60 * 60,
      'Ce site reçoit beaucoup de demandes en ce moment. Réessayez un peu plus tard, ou appelez directement.',
    );

    const lead = await this.prisma.$transaction(async (tx) => {
      const created = await tx.lead.create({
        data: {
          siteId: site.siteId,
          name: request.name,
          phone: request.phone,
          email: request.email || null,
          city: request.city || null,
          subject: request.subject,
          message: request.message,
          isUrgent: request.isUrgent,
          channel: 'QUOTE_FORM',
          trafficSource: classifyTrafficSource(request.referrer, site.canonicalHost),
          landingPath: request.landingPath ?? null,
          pagesViewed: (request.pagesViewed ?? []).slice(-LEAD_FORM_LIMITS.pagesViewed),
          receivedAt: now,
          statusChangedAt: now,
          lastActivityAt: now,
        },
        select: { id: true },
      });
      await tx.leadEvent.create({
        data: { siteId: site.siteId, leadId: created.id, type: 'LEAD_RECEIVED', occurredAt: now },
      });
      return created;
    });

    // Le prospect est enregistré : un échec de mise en file ne doit pas faire échouer la
    // demande du visiteur (la demande reste visible dans le dashboard).
    try {
      await this.notifications.add(
        NOTIFICATION_JOBS.leadReceived,
        { siteId: site.siteId, leadId: lead.id },
        { jobId: leadJobId.received(lead.id) },
      );
    } catch (error) {
      this.logger.error(`Notification de la demande ${lead.id} non planifiée : ${String(error)}`);
    }
  }

  /** Clic sur « Appeler » ou sur l'e-mail d'un site (statistiques anonymes). */
  async recordEvent(request: InternalSiteEventRequest, now = new Date()): Promise<void> {
    const site = await this.sites.byHost(request.host);
    await this.limiter.hit(
      'event-ip',
      `${site.siteId}:${this.limiter.ipKey(request.clientIp)}`,
      EVENTS_LIMIT_PER_IP,
      60,
    );
    await this.prisma.analyticsEvent.create({
      data: {
        siteId: site.siteId,
        type: request.type,
        path: request.path,
        trafficSource: classifyTrafficSource(request.referrer, site.canonicalHost),
        device: deviceOf(request.userAgent),
        createdAt: now,
      },
    });
  }
}

/** Type d'appareil déduit du User-Agent (jamais conservé). */
export function deviceOf(userAgent: string | undefined): 'MOBILE' | 'TABLET' | 'DESKTOP' {
  if (!userAgent) return 'DESKTOP';
  if (/iPad|Tablet|(Android(?!.*Mobile))/i.test(userAgent)) return 'TABLET';
  if (/Mobi|iPhone|Android/i.test(userAgent)) return 'MOBILE';
  return 'DESKTOP';
}
