import { InjectQueue } from '@nestjs/bullmq';
import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PrismaService } from '@weboria/server-prisma';
import { leadJobId, type LeadReceivedJob, NOTIFICATION_JOBS, QUEUES } from '@weboria/server-queues';
import {
  classifyTrafficSource,
  type InternalLeadRequest,
  LEAD_FORM_LIMITS,
} from '@weboria/shared-types';
import type { Queue } from 'bullmq';
import type { ApiEnv } from '../config/env';
import { InternalSitesService } from './internal-sites.service';
import { SiteRateLimiter } from './rate-limiter';
import { SiteAnalyticsService } from './site-analytics.service';
import { TurnstileService } from './turnstile.service';

/** Fenêtre de la limite par IP du formulaire. */
const FORM_WINDOW_SECONDS = 10 * 60;
/** Demandes notifiées par site et par heure (protège la boîte de l'artisan d'un envoi massif). */
const NOTIFY_LIMIT_PER_SITE = 60;
/** Plafond dur par site et par heure : au-delà, refus (protège la base). */
const FORM_LIMIT_PER_SITE = 500;

/**
 * Demandes venant du formulaire des sites clients. Le site est résolu depuis le Host (site publié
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
    private readonly analytics: SiteAnalyticsService,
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
    // Quotas du site comptés seulement après Turnstile : des envois refusés ne les consomment
    // pas. Au-delà du quota de notifications, les demandes sont encore enregistrées (visibles
    // dans le dashboard) sans e-mail : un envoi massif ne coupe pas le formulaire.
    const notify = await this.limiter.allow(
      'lead-notify',
      site.siteId,
      NOTIFY_LIMIT_PER_SITE,
      60 * 60,
    );
    if (!notify)
      this.logger.warn(
        `Site ${site.siteId} : demande enregistrée sans notification (quota horaire).`,
      );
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
          campaign: request.campaign || null,
          visitCount: request.visitCount ?? null,
          firstVisitAt: firstVisitAt(request.firstVisitAt, now),
          receivedAt: now,
          statusChangedAt: now,
          lastActivityAt: now,
          // Hors quota : marquée comme traitée, le rattrapage ne l'enverra pas.
          notifiedAt: notify ? null : now,
        },
        select: { id: true },
      });
      await tx.leadEvent.create({
        data: { siteId: site.siteId, leadId: created.id, type: 'LEAD_RECEIVED', occurredAt: now },
      });
      return created;
    });

    // Statistique « formulaire envoyé » (jamais bloquante).
    await this.analytics.formSubmitted(site.siteId, request, now);

    if (!notify) return;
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
}

/** Première visite déclarée par le navigateur : gardée si elle est plausible (13 mois au plus). */
export function firstVisitAt(value: string | undefined, now: Date): Date | null {
  const date = value ? new Date(value) : null;
  if (!date || Number.isNaN(date.getTime()) || date > now) return null;
  return now.getTime() - date.getTime() <= 400 * 86_400_000 ? date : null;
}
