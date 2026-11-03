import { sitePlan } from '@weboria/site-schema';
import { hasFeature } from '@weboria/shared-types';
import { InjectQueue } from '@nestjs/bullmq';
import { Inject, Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PrismaService } from '@weboria/server-prisma';
import {
  DEFAULT_JOB_OPTIONS,
  type LeadFollowUpJob,
  leadJobId,
  type LeadReceivedJob,
  NOTIFICATION_JOBS,
  NOTIFICATION_SENT_KEYS,
  QUEUES,
} from '@weboria/server-queues';
import type { Queue } from 'bullmq';
import type Redis from 'ioredis';
import type { WorkerEnv } from '../config/env';
import { MailerService } from '../notifications/mailer.service';
import { WORKER_REDIS } from '../sites/site-cache-purge.service';
import { followUpMail, type LeadMailContext, newLeadMail, urgentLeadSms } from './lead-emails';
import { SmsSender, toInternationalNumber } from './sms-sender';

/** Réglages appliqués quand le site n'a encore rien choisi (valeurs par défaut du schéma). */
const DEFAULT_SETTINGS = {
  emailOnLead: true,
  smsOnUrgentLead: false,
  smsPhone: null as string | null,
  followUpReminder: true,
  followUpDelayMinutes: 120,
};

/**
 * Notifications d'une nouvelle demande, selon les réglages du site (maquette AppParametres) :
 * e-mail aux propriétaires, SMS si la demande est urgente, puis relance si elle reste sans
 * réponse. Jobs rejouables : chaque envoi est marqué dans Redis une fois fait, et n'est pas
 * refait par une nouvelle tentative.
 */
@Injectable()
export class LeadNotificationsService {
  private readonly logger = new Logger(LeadNotificationsService.name);
  private readonly appUrl: string;

  constructor(
    private readonly prisma: PrismaService,
    private readonly mailer: MailerService,
    private readonly sms: SmsSender,
    @Inject(WORKER_REDIS) private readonly redis: Redis,
    @InjectQueue(QUEUES.notifications) private readonly queue: Queue<LeadFollowUpJob>,
    config: ConfigService<WorkerEnv, true>,
  ) {
    this.appUrl = config.get('APP_URL', { infer: true });
    this.billingEnabled = !!config.get('STRIPE_SECRET_KEY', { infer: true });
  }

  /** Paiement configuré : les droits ne viennent que de l'abonnement (`sitePlan`). */
  private readonly billingEnabled: boolean;

  async leadReceived({ siteId, leadId }: LeadReceivedJob): Promise<void> {
    const loaded = await this.load(siteId, leadId);
    if (!loaded) {
      // Site fermé ou demande supprimée entre-temps : plus rien à envoyer, ni à reprendre.
      await this.markNotified(siteId, leadId);
      return;
    }
    const { settings, owners, context, smsPhone } = loaded;
    const failures: unknown[] = [];

    // La relance est programmée d'abord : une panne d'e-mail ou de SMS ne doit pas l'empêcher.
    // Identifiant fixe : une nouvelle tentative du job ne la programme pas deux fois.
    if (settings.followUpReminder) {
      await this.queue.add(
        NOTIFICATION_JOBS.leadFollowUp,
        { siteId, leadId },
        {
          ...DEFAULT_JOB_OPTIONS,
          jobId: leadJobId.followUp(leadId),
          delay: settings.followUpDelayMinutes * 60_000,
        },
      );
    }

    // Chaque canal et chaque destinataire est indépendant et marqué une fois envoyé : un job
    // rejoué ne renvoie que ce qui a échoué.
    if (settings.emailOnLead) {
      for (const owner of owners) {
        await this.attempt(
          failures,
          NOTIFICATION_SENT_KEYS.leadEmail(`${leadId}:${owner.email}`),
          () => this.mailer.send(newLeadMail({ ...context, to: owner.email })),
        );
      }
    }

    if (context.lead.isUrgent && settings.smsOnUrgentLead) {
      if (smsPhone && toInternationalNumber(smsPhone)) {
        await this.attempt(failures, NOTIFICATION_SENT_KEYS.leadSms(leadId), () =>
          this.sms.send(smsPhone, urgentLeadSms(context)),
        );
      } else {
        // Numéro absent ou inexploitable : rien à réessayer (erreur de réglage, pas de panne).
        this.logger.warn(`SMS de la demande ${leadId} non envoyé : aucun numéro exploitable.`);
      }
    }

    if (failures.length) {
      // Le job est rejoué (backoff) : seuls les envois en échec repartent.
      throw new Error(
        `Notification incomplète de la demande ${leadId} : ${failures.map(String).join(' ; ')}`,
      );
    }
    await this.markNotified(siteId, leadId);
    this.logger.log(`Demande ${leadId} notifiée (site ${siteId})`);
  }

  /**
   * Demandes reçues depuis plus de 5 minutes (moins de 24 h) sans notification : leur mise en
   * file a échoué (Redis indisponible à la réception). Remises en file ; l'identifiant fixe du
   * job évite un doublon si la notification est seulement en attente ou en échec.
   */
  async recoverMissed(now = new Date()): Promise<number> {
    const missed = await this.prisma.lead.findMany({
      where: {
        notifiedAt: null,
        channel: { in: ['QUOTE_FORM', 'APPOINTMENT'] },
        receivedAt: {
          lt: new Date(now.getTime() - 5 * 60_000),
          gt: new Date(now.getTime() - 86_400_000),
        },
      },
      select: { id: true, siteId: true },
      take: 500,
    });
    for (const lead of missed) {
      await this.queue.add(
        NOTIFICATION_JOBS.leadReceived,
        { siteId: lead.siteId, leadId: lead.id },
        { ...DEFAULT_JOB_OPTIONS, jobId: leadJobId.received(lead.id) },
      );
    }
    if (missed.length) this.logger.warn(`${missed.length} notification(s) de demande reprise(s).`);
    return missed.length;
  }

  private async markNotified(siteId: string, leadId: string): Promise<void> {
    await this.prisma.lead.updateMany({
      where: { id: leadId, siteId, notifiedAt: null },
      data: { notifiedAt: new Date() },
    });
  }

  /** Relance : seulement si la demande est toujours « Nouveau » et sans premier contact. */
  async followUp({ siteId, leadId }: LeadFollowUpJob): Promise<void> {
    const loaded = await this.load(siteId, leadId);
    if (!loaded) return;
    const { settings, owners, context, status, contacted } = loaded;
    if (!settings.followUpReminder || status !== 'NEW' || contacted) return;

    const failures: unknown[] = [];
    for (const owner of owners) {
      await this.attempt(
        failures,
        NOTIFICATION_SENT_KEYS.leadFollowUp(`${leadId}:${owner.email}`),
        () =>
          this.mailer.send(
            followUpMail({ ...context, to: owner.email }, settings.followUpDelayMinutes),
          ),
      );
    }
    if (failures.length) throw new Error(`Relance incomplète de la demande ${leadId}.`);
    this.logger.log(`Relance envoyée pour la demande ${leadId}`);
  }

  /** Envoie une fois (marqueur posé après succès) ; une erreur est notée, pas propagée. */
  private async attempt(
    failures: unknown[],
    key: string,
    send: () => Promise<void>,
  ): Promise<void> {
    try {
      if (await this.redis.exists(key)) return;
      await send();
      await this.redis.set(key, '1', 'EX', NOTIFICATION_SENT_KEYS.ttlSeconds);
    } catch (error) {
      failures.push(error);
    }
  }

  /** Demande, site, propriétaires et réglages ; `null` si la demande n'existe plus. */
  private async load(siteId: string, leadId: string) {
    const lead = await this.prisma.lead.findUnique({
      where: { id_siteId: { id: leadId, siteId } },
      select: {
        id: true,
        name: true,
        phone: true,
        email: true,
        city: true,
        subject: true,
        message: true,
        isUrgent: true,
        trafficSource: true,
        searchQuery: true,
        receivedAt: true,
        status: true,
        firstContactAt: true,
        site: {
          select: {
            status: true,
            onboarding: true,
            subscription: { select: { plan: true, status: true } },
            notificationSettings: true,
            domains: { select: { hostname: true, isPrimary: true, type: true } },
            members: {
              // Adresses confirmées seulement : aucune donnée de prospect vers une adresse non vérifiée.
              where: { role: 'OWNER', user: { emailVerifiedAt: { not: null } } },
              select: { user: { select: { email: true, phone: true } } },
            },
          },
        },
      },
    });
    // Demande supprimée (RGPD) ou site fermé entre-temps : plus rien à envoyer.
    if (!lead) return null;
    const { site, status, firstContactAt, ...leadFields } = lead;
    if (site.status === 'CLOSED') return null;

    const settings = { ...DEFAULT_SETTINGS, ...(site.notificationSettings ?? {}) };
    // Alertes SMS : réservées aux formules qui les comprennent (Pro et plus).
    if (!hasFeature(sitePlan(site, this.billingEnabled), 'smsAlerts')) {
      settings.smsOnUrgentLead = false;
    }
    const owners = site.members.map((member) => member.user);
    const domain =
      site.domains.find((item) => item.isPrimary) ??
      site.domains.find((item) => item.type === 'SUBDOMAIN') ??
      site.domains[0];

    const context: Omit<LeadMailContext, 'to'> = {
      appUrl: this.appUrl,
      siteDomain: domain?.hostname ?? 'votre site',
      lead: leadFields,
    };
    return {
      settings,
      owners,
      status,
      contacted: firstContactAt !== null,
      smsPhone: settings.smsPhone || owners.find((owner) => owner.phone)?.phone || null,
      context: context as LeadMailContext,
    };
  }
}
